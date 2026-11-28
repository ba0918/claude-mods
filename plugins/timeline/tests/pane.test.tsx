import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { parseReadResult } from '../hooks/model/tools'
import { dictionary } from '../hooks/view/look'
import { cellWidth } from '../hooks/view/cells'
import { childrenOf, expectTableRow, findNode, holderOf, parentOf, partsOf, runsOf, textOf } from './drawing'
import { PROJECT_DIR, installWorld } from './world'
import type { World } from './world'
import { PANE_ID } from '../hooks/model/places'

const SURFACES = ['terminal', 'desktop'] as const
const EN = dictionary('en')
const escape = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))

function paneProps(placement: 'dock' | 'inline' = 'dock') {
  return { title: 'Timeline', isFocused: true, bodyColumns: 60, placement, scroll: { offset: 0, bodyRows: 60 }, view: {} }
}

let calls = 0

async function call($: Engine, tool: string, input: Record<string, unknown> = {}) {
  const ran = await $.tool.run({ tool, tool_use_id: `p-${++calls}`, ...input } as never)
  if (ran.deny !== undefined) throw new Error(ran.deny)
  return ran
}

async function start($: Engine): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
}

/** A tree with a description, an active leaf with a note and three revisions of that leaf. */
async function sampleTree($: Engine, world: World): Promise<void> {
  await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop users being logged out when the token expires.' })
  await call($, 'mcp__timeline__tasks', {
    tasks: [
      { id: 'refresh', title: 'Token refresh' },
      { id: 'retry', title: 'Retry on expiry', parent: 'refresh', done: [0, 3] },
      { id: 'migrate', title: 'Migrate tokens' },
      { id: 'old', title: 'Read old tokens', parent: 'migrate' },
    ],
  })
  await world.clock.advance(60_000)
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', done: [1, 3], note: 'First retry works' }] })
  await world.clock.advance(60_000)
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', done: [2, 3], note: 'Cap at 3 retries' }] })
}

async function mountPane($: Engine, surface: (typeof SURFACES)[number], placement: 'dock' | 'inline' = 'dock') {
  return $.ui.mount({ plugin: 'timeline', surface, component: 'Pane', requestId: PANE_ID, props: paneProps(placement) })
}

async function pressByText(ui: Awaited<ReturnType<typeof mountPane>>, text: RegExp, which: 'first' | 'last' = 'first') {
  const buttons = await ui.findAll({ type: 'Button', text })
  const button = which === 'first' ? buttons[0] : buttons.at(-1)
  if (button?.key === undefined) throw new Error(`no button showing ${text}`)
  await ui.press({ key: button.key })
}

describe('this session, Recent', () => {
  /** Five tasks planned in one batch, then three revisions that changed a status: a started, a done, b started. */
  async function plannedTree($: Engine, world: World) {
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop users being logged out.' })
    await call($, 'mcp__timeline__tasks', { tasks: ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, title: `Task ${id.toUpperCase()}` })) })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', status: 'active', note: 'Begun A' }] })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', status: 'done', note: 'Finished A' }] })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', status: 'active', note: 'Begun B' }] })
  }

  test('three status changes are three rows newest first, with no row for a created task and no notes', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect(await keysOf(ui, /^recent:/)).toEqual(['recent:b:1', 'recent:a:2', 'recent:a:1'])
      const text = textOf(await ui.drawn(), '\n')
      const recent = text.slice(text.indexOf(EN.recent))
      for (const note of ['Begun B', 'Finished A', 'Begun A']) expect(recent).not.toContain(note)
      expect(recent).not.toContain('Task C')
      await ui.unmount()
    }
  })

  test('only the five newest changes are rows, and the new number counts every new change', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop users being logged out.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'Task A', done: [0, 8] }] })
    for (let step = 1; step <= 7; step++) {
      await world.clock.advance(60_000)
      await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', done: [step, 8], note: `Step ${step}` }] })
    }
    const ui = await mountPane($, 'terminal')
    expect(await keysOf(ui, /^recent:/)).toEqual(['recent:a:7', 'recent:a:6', 'recent:a:5', 'recent:a:4', 'recent:a:3'])
    const heading = (await ui.findAll({ type: 'Text', text: new RegExp(`^─+ ${EN.recent} ─`) }))[0]?.text ?? ''
    expect(heading).toContain(`${EN.isNew} 7`)
    expect(cellWidth(heading)).toBe(ROW)
    await ui.unmount()
  })

  test('the right value says started for a pending task that became active, resumed for another, and the label for another status', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', status: 'blocked', note: 'Waiting' }] })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', status: 'active', note: 'Unblocked' }] })
    const ui = await mountPane($, 'terminal')
    expect((await rowAt(ui, 'recent:b:3')).right.trim()).toBe(EN.resumed)
    expect((await rowAt(ui, 'recent:b:2')).right.trim()).toBe(EN.status.blocked)
    expect((await rowAt(ui, 'recent:b:1')).right.trim()).toBe(EN.started)
    expect((await rowAt(ui, 'recent:a:2')).right.trim()).toBe(EN.status.done)
    expect((await rowAt(ui, 'recent:a:1')).right.trim()).toBe(EN.started)
    await ui.unmount()
  })

  test("a row that is not its task's latest is drawn dimmed, icon and right value included", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const drawn = await ui.drawn()
      // The new-change rule keeps its colour: it says the change is new, whatever the task did next.
      const runs = (key: string) => runsOf(parentOf(drawn, key)).filter(run => run.text.trim() !== '' && run.text !== '▌')
      expect(runs('recent:a:1').length).toBeGreaterThan(2)
      for (const run of runs('recent:a:1')) expect(run.props.dimColor).toBe(true)
      for (const key of ['recent:a:2', 'recent:b:1']) expect(runs(key).some(run => run.props.dimColor !== true)).toBe(true)
      await ui.unmount()
    }
  })

  test('new changes carry the rule at their left, and the heading shows new and their number', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', done: [1, 2], note: 'Half of B' }] })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect((await rowAt(ui, 'recent:b:2')).left.startsWith('▌')).toBe(true)
      expect((await rowAt(ui, 'recent:b:1')).left.startsWith('▌')).toBe(false)
      expect((await rowAt(ui, 'recent:b:2')).right.trim()).toBe('0/1 → 1/2')
      expect(textOf(await ui.drawn(), '\n')).toContain(`${EN.isNew} 1`)
      await ui.unmount()
    }
  })

  test('a task whose children are all retired is a leaf: its changes are new changes', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop users being logged out.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'g', title: 'Group G' }, { id: 'c', title: 'Child C', parent: 'g' }] })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'c', status: 'retired', note: 'Not needed' }] })
    await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'g', status: 'active', note: 'Begun G' }] })
    const ui = await mountPane($, 'terminal')
    const key = (await keysOf(ui, /^recent:g:/))[0] ?? ''
    expect((await rowAt(ui, key)).right.trim()).toBe(EN.started)
    expect(textOf(await ui.drawn(), '\n')).toContain(`${EN.isNew} 1`)
    await ui.unmount()
  })

  test('a revision that changed neither status nor done is not a change', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', note: 'Backoff next' }] })
    const ui = await mountPane($, 'terminal')
    expect(await keysOf(ui, /^recent:/)).toHaveLength(2)
    await ui.unmount()
  })

  test('every row ends its change at the right edge, in one column, and a long title is cut with an ellipsis', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await longTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const rows = await Promise.all((await keysOf(ui, /^recent:/)).map(key => rowAt(ui, key)))
      expect(rows.length).toBeGreaterThan(2)
      for (const row of rows) expectTableRow(row, ROW)
      expect(new Set(rows.map(row => cellWidth(row.right))).size).toBe(1)
      expect(rows.map(row => row.right.trim())).toContain('1/3 → 2/3')
      const long = rows.find(row => row.left.includes('トークン'))
      expect(long?.left.endsWith('…')).toBe(true)
      expect(long?.right.trim()).toBe(EN.started)
      await ui.unmount()
    }
  })

  test('pressing a row shows the task details of its task', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    const ui = await mountPane($, 'terminal')
    await ui.press({ key: 'recent:a:1' })
    const text = textOf(await ui.drawn(), '\n')
    expect(text).toContain('Finished A')
    expect(text).not.toContain(EN.recent)
    await ui.unmount()
  })
})

/** The badge: the one run drawn in inverse colours outside the tabs. */
function badgeOf(drawn: unknown): string | undefined {
  return runsOf(drawn).find(run => run.props.inverse === true)?.text.trim()
}

describe('this session, the top', () => {
  test('the state badge, in inverse colours, is above the overview', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const drawn = await ui.drawn()
      expect(badgeOf(drawn)).toBe(`❯ ${EN.sessionState['awaiting-input']}`)
      const text = textOf(drawn, '\n')
      expect(text.indexOf(EN.sessionState['awaiting-input'])).toBeLessThan(text.indexOf('Auth overhaul'))
      expectTableRow(partsOf(holderOf(drawn, findNode(drawn, props => props.inverse === true))), ROW)
      await ui.unmount()
    }
  })

  test('the badge says running while a turn is in progress', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await $.turn.start({ text: 'go', turnId: 't1' })
    const ui = await mountPane($, 'terminal')
    expect(badgeOf(await ui.drawn())).toBe(`▶ ${EN.sessionState.running}`)
    await ui.unmount()
  })
})

/** The overview: the one Box drawn with a border. */
function overviewOf(drawn: unknown) {
  const box = findNode(drawn, props => props.borderStyle !== undefined)
  if (box === undefined) throw new Error('no bordered overview')
  return box
}

/** The overview's rows, as drawn inside its border. */
function overviewRows(drawn: unknown): unknown[] {
  return childrenOf(overviewOf(drawn)).filter(child => typeof child === 'object' && child !== null)
}

describe('this session, the overview', () => {
  test('the overview is one bordered block spanning the row: the title with the tree status at its right, the description, the bar, and the done count with the time', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const drawn = await ui.drawn()
      const box = overviewOf(drawn)
      expect(box.props?.width).toBe(ROW)
      expect(box.props?.paddingX).toBe(1)
      const rows = overviewRows(drawn)
      const title = partsOf(rows[0])
      expectTableRow(title, INNER)
      expect(title.left).toBe('Auth overhaul')
      expect(title.right).toBe(EN.status.active)
      expect(runsOf(rows[0]).find(run => run.text === EN.status.active)?.props.color).toBe('suggestion')
      expect(textOf(rows[1])).toContain('Stop users being logged out')
      expect(findNode(rows[1], props => props.maxLines === 2)).toBeDefined()
      const bar = partsOf(rows[2])
      expectTableRow(bar, INNER)
      expect(bar.left).toMatch(/^[━─]+$/)
      expect(bar.right.trim()).toBe('33%')
      expect(textOf(rows[3])).toBe(`0/2 ${EN.tasksDone}  ${EN.elapsed(2 * 60_000)}`)
      expect(cellWidth(textOf(rows[3]))).toBeLessThanOrEqual(INNER)
      await ui.unmount()
    }
  })

  test('with a blocked leaf, the done row ends with the number of blocked leaves in the blocked colour', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'old', status: 'blocked', note: 'Waiting for infra' }] })
    const ui = await mountPane($, 'terminal')
    const row = overviewRows(await ui.drawn())[3]
    expect(textOf(row)).toBe(`0/2 ${EN.tasksDone}  ${EN.elapsed(2 * 60_000)}  ${EN.status.blocked} 1`)
    expect(runsOf(row).find(run => run.text.includes(EN.status.blocked))?.props.color).toBe('warning')
    await ui.unmount()
  })

  test('a long title in the overview is cut before the status label, inside the border', async ($, on) => {
    installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: LONG, description: 'Stop logouts.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'A' }] })
    const ui = await mountPane($, 'terminal')
    const title = partsOf(overviewRows(await ui.drawn())[0])
    expectTableRow(title, INNER)
    expect(title.left.endsWith('…')).toBe(true)
    expect(title.right).toBe(EN.status.pending)
    await ui.unmount()
  })

  test('inline, the overview has no description, and its bar and percentage are one table row inside the border', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface, 'inline')
      const drawn = await ui.drawn()
      const rows = overviewRows(drawn)
      expect(textOf(drawn)).not.toContain('Stop users being logged out')
      const bar = partsOf(rows[1])
      expectTableRow(bar, INNER)
      expect(bar.right.trim()).toBe('33%')
      await ui.unmount()
    }
  })
})

describe('this session, trees', () => {
  /** Three trees started a minute apart, each with a task; the first one's task changes last, and the third stays selected. */
  async function threeTrees($: Engine, world: World) {
    const ids: string[] = []
    for (const title of ['First goal', 'Second goal', 'Third goal']) {
      const ran = await call($, 'mcp__timeline__tree', { action: 'start', title, description: `Purpose of ${title}.` })
      ids.push(String(parseReadResult(String(ran.result))?.selectedTree))
      await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'only', title: `Work on ${title}` }] })
      await world.clock.advance(60_000)
    }
    await call($, 'mcp__timeline__tasks', { tree: ids[0], tasks: [{ id: 'only', status: 'done', note: 'Finished' }] })
    await call($, 'mcp__timeline__tree', { action: 'select', id: ids[2] })
    return ids
  }

  /** The state row: the row holding the badge. */
  async function stateRow(ui: Awaited<ReturnType<typeof mountPane>>) {
    const drawn = await ui.drawn()
    return partsOf(holderOf(drawn, findNode(drawn, props => props.inverse === true)))
  }

  /** The right part of the state row: the count of trees, or empty when none is drawn. */
  async function stateRight(ui: Awaited<ReturnType<typeof mountPane>>): Promise<string> {
    return (await stateRow(ui)).right
  }

  const selectedOf = async ($: Engine) => parseReadResult(String((await call($, 'mcp__timeline__read')).result))?.selectedTree

  test('with one tree, the state row shows nothing at the right of the badge', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect(await stateRight(ui)).toBe('')
      expect(await ui.find({ type: 'Button', text: /^1\/1$/ })).toBeUndefined()
      await ui.unmount()
    }
  })

  test('with three trees, the state row shows which is drawn and how many, counted in creation order, and no time', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const ids = await threeTrees($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expectTableRow(await stateRow(ui), ROW)
      expect(await stateRight(ui)).toBe('3/3')
      await ui.unmount()
    }
    await call($, 'mcp__timeline__tree', { action: 'select', id: ids[0] })
    const ui = await mountPane($, 'terminal')
    expect(await stateRight(ui)).toBe('1/3')
    await ui.unmount()
  })

  test('pressing the count shows the tree list: a heading with the label and the number, then one row per tree, most recently changed first', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await threeTrees($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      await pressByText(ui, /^3\/3$/)
      const text = textOf(await ui.drawn(), '\n')
      expect(text).not.toContain(EN.recent)
      const heading = (await ui.findAll({ type: 'Text', text: new RegExp(`^─+ ${EN.trees} ─`) }))[0]?.text ?? ''
      expect(cellWidth(heading)).toBe(ROW)
      expect(heading.indexOf(' 3 ')).toBeGreaterThan(heading.indexOf(EN.trees))
      const rows = await Promise.all((await keysOf(ui, /^tree:/)).map(key => rowAt(ui, key)))
      const titles = ['First goal', 'Third goal', 'Second goal']
      expect(rows).toHaveLength(3)
      rows.forEach((row, index) => expect(row.left).toContain(titles[index]))
      for (const row of rows) expectTableRow(row, ROW)
      expect(rows[0]?.left.startsWith('✓')).toBe(true)
      expect(rows[1]?.left.startsWith('·')).toBe(true)
      expect(rows[0]?.right).toMatch(new RegExp(`^ *100% +${escape(EN.ago(0)).source}$`))
      expect(rows[1]?.right).toMatch(new RegExp(`^ *0% +${escape(EN.ago(60_000)).source}$`))
      expect(rows[2]?.right).toMatch(new RegExp(`^ *0% +${escape(EN.ago(2 * 60_000)).source}$`))
      await pressByText(ui, escape(EN.back))
      await ui.unmount()
    }
  })

  test('with the language ja the tree list is headed ツリー', { options: { language: 'ja' } }, async ($, on) => {
    const world = installWorld(on)
    await start($)
    await threeTrees($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /^3\/3$/)
    expect(await ui.findAll({ type: 'Text', text: /^─+ ツリー ─/ })).toHaveLength(1)
    await ui.unmount()
  })

  test("pressing a row shows that tree and leaves the list, and the model's selected tree is unchanged", async ($, on) => {
    const world = installWorld(on)
    await start($)
    const ids = await threeTrees($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /^3\/3$/)
    await pressByText(ui, /Second goal/)
    const text = textOf(await ui.drawn(), '\n')
    expect(text).toContain('Purpose of Second goal.')
    expect(await keysOf(ui, /^tree:/)).toEqual([])
    expect(await stateRight(ui)).toBe('2/3')
    expect(await selectedOf($)).toBe(ids[2])
    await ui.unmount()
  })

  test('the back control, the only one drawn, leaves the list without changing the tree shown', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await threeTrees($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /^3\/3$/)
    expect(await ui.findAll({ type: 'Button', text: EN.back })).toHaveLength(1)
    await pressByText(ui, escape(EN.back))
    expect(await keysOf(ui, /^tree:/)).toEqual([])
    expect(textOf(await ui.drawn(), '\n')).toContain('Purpose of Third goal.')
    await ui.unmount()
  })

  for (const action of ['select', 'start'] as const) {
    test(`when the model ${action === 'select' ? 'selects' : 'starts'} a tree, the pane shows that tree again`, async ($, on) => {
      const world = installWorld(on)
      await start($)
      const ids = await threeTrees($, world)
      const ui = await mountPane($, 'terminal')
      await pressByText(ui, /^3\/3$/)
      await pressByText(ui, /Second goal/)
      expect(textOf(await ui.drawn(), '\n')).toContain('Purpose of Second goal.')
      if (action === 'select') await call($, 'mcp__timeline__tree', { action: 'select', id: ids[2] })
      else await call($, 'mcp__timeline__tree', { action: 'start', title: 'Fourth goal', description: 'Purpose of Fourth goal.' })
      const text = textOf(await ui.drawn(), '\n')
      expect(text).toContain(action === 'select' ? 'Purpose of Third goal.' : 'Purpose of Fourth goal.')
      expect(text).not.toContain('Purpose of Second goal.')
      await ui.unmount()
    })
  }

  for (const action of ['select', 'start'] as const) {
    test(`when the model ${action === 'select' ? 'selects' : 'starts'} a tree while a task's details are shown, the details close and that tree is drawn`, async ($, on) => {
      const world = installWorld(on)
      await start($)
      const ids = await threeTrees($, world)
      await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'only', status: 'active', note: 'Begun' }] })
      const ui = await mountPane($, 'terminal')
      await pressByText(ui, /Work on Third goal/)
      expect(textOf(await ui.drawn(), '\n')).not.toContain(EN.recent)
      if (action === 'select') await call($, 'mcp__timeline__tree', { action: 'select', id: ids[0] })
      else await call($, 'mcp__timeline__tree', { action: 'start', title: 'Fourth goal', description: 'Purpose of Fourth goal.' })
      expect(textOf(await ui.drawn(), '\n')).toContain(action === 'select' ? 'Purpose of First goal.' : 'Purpose of Fourth goal.')
      await ui.unmount()
    })
  }

  test("when the model starts a tree while this session's task details are shown from All sessions, the details close and that tree is drawn", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await threeTrees($, world)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'only', status: 'active', note: 'Begun' }] })
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, escape(EN.allSessions))
    await pressByText(ui, /project/)
    await pressByText(ui, /Work on Third goal/)
    expect(textOf(await ui.drawn(), '\n')).not.toContain(EN.recent)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Fourth goal', description: 'Purpose of Fourth goal.' })
    expect(textOf(await ui.drawn(), '\n')).toContain('Purpose of Fourth goal.')
    await ui.unmount()
  })

  test('when the model selects a tree while the tree list is open, the list closes and that tree is drawn', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const ids = await threeTrees($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /^3\/3$/)
    await call($, 'mcp__timeline__tree', { action: 'select', id: ids[1] })
    expect(await keysOf(ui, /^tree:/)).toEqual([])
    expect(textOf(await ui.drawn(), '\n')).toContain('Purpose of Second goal.')
    await ui.unmount()
  })

  test('when a tasks call selects the tree it writes to, the pane shows that tree again', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const ids = await threeTrees($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /^3\/3$/)
    await pressByText(ui, /Second goal/)
    await call($, 'mcp__timeline__tasks', { tree: ids[0], tasks: [{ id: 'more', title: 'More work' }] })
    const text = textOf(await ui.drawn(), '\n')
    expect(text).toContain('Purpose of First goal.')
    expect(text).not.toContain('Purpose of Second goal.')
    await ui.unmount()
  })
})

/** Every row laid out as a table row (a Box spreading its parts) whose parts satisfy `test`, in document order. */
function rowsWhere(node: unknown, test: (row: ReturnType<typeof partsOf>) => boolean): ReturnType<typeof partsOf>[] {
  const own = typeof node === 'object' && node !== null && (node as { props?: Record<string, unknown> }).props?.justifyContent === 'space-between' ? [partsOf(node)] : []
  return [...own.filter(test), ...childrenOf(node).flatMap(child => rowsWhere(child, test))]
}

/** The cells a row of the pane spans: the body's 60 columns less the pane's padding of one cell each side. */
const ROW = 58
/** The cells a row inside the overview spans: the row less the border and its padding, one cell each side. */
const INNER = ROW - 4
const LONG = 'トークンの有効期限が切れたときに利用者がログアウトされないように再試行と移行を行う'

/** The row the Button keyed `key` sits in: its props, its left part's text and its right part's text. */
async function rowAt(ui: Awaited<ReturnType<typeof mountPane>>, key: string) {
  return partsOf(parentOf(await ui.drawn(), key))
}

/** The text of the line under the row keyed `key`: its note, or empty when it has none. */
async function noteOf(ui: Awaited<ReturnType<typeof mountPane>>, key: string): Promise<string> {
  const drawn = await ui.drawn()
  const lines = childrenOf(holderOf(drawn, parentOf(drawn, key))).filter(child => typeof child === 'object' && child !== null)
  return lines.length > 1 ? textOf(lines[1]) : ''
}

async function keysOf(ui: Awaited<ReturnType<typeof mountPane>>, pattern: RegExp): Promise<string[]> {
  return (await ui.findAll({ type: 'Button' })).map(button => button.key ?? '').filter(key => pattern.test(key))
}

/** The sample tree, with a long active leaf under migrate and a group of one more leaf. */
async function longTree($: Engine, world: World) {
  await sampleTree($, world)
  await call($, 'mcp__timeline__tasks', {
    tasks: [
      { id: 'long', title: LONG, parent: 'migrate', status: 'active' },
      { id: 'later', title: 'Later work' },
      { id: 'docs', title: 'Write docs', parent: 'later' },
    ],
  })
}

function clockOf(at: number): string {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

describe('this session, section headings', () => {
  test('each heading is a rule across the pane with its label in it, and its number at its right', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      for (const [label, number] of [
        [EN.tasksHeading, '2'],
        [EN.recent, `${EN.isNew} 2`],
      ] as const) {
        const row = (await ui.findAll({ type: 'Text', text: new RegExp(`^─+ ${label} ─`) }))[0]?.text ?? ''
        expect(cellWidth(row)).toBe(ROW)
        expect(row).toMatch(new RegExp(` ${number} ──$`))
      }
      await ui.unmount()
    }
  })

  for (const [language, headings] of [
    ['ja', ['タスク', '最近の変更']],
    ['en', ['Tasks', 'Recent']],
  ] as const) {
    test(`with the language ${language} the section headings read ${headings.join(', ')}, in that order`, { options: { language } }, async ($, on) => {
      const world = installWorld(on)
      await start($)
      await sampleTree($, world)
      const ui = await mountPane($, 'terminal')
      const at = await Promise.all(headings.map(async heading => (await ui.findAll({ type: 'Text', text: new RegExp(`^─+ ${heading} ─`) })).length))
      expect(at).toEqual([1, 1])
      const text = textOf(await ui.drawn(), '\n')
      expect(text.indexOf(headings[0])).toBeLessThan(text.indexOf(headings[1]))
      await ui.unmount()
    })
  }
})

describe('this session, Tasks', () => {
  test('the overview comes first, then the tree with every group open, then Recent; no Now section, counts row or closed plan row', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const text = textOf(await ui.drawn(), '\n')
      const tasks = text.indexOf(EN.tasksHeading)
      expect(text.indexOf('Stop users being logged out')).toBeLessThan(tasks)
      expect(text.indexOf('Read old tokens')).toBeGreaterThan(tasks)
      expect(text.indexOf('Read old tokens')).toBeLessThan(text.indexOf(EN.recent))
      expect(await keysOf(ui, /^(group|leaf):/)).toEqual(['group:refresh', 'leaf:retry', 'group:migrate', 'leaf:old'])
      expect(text).not.toMatch(/branch/)
      expect(text).not.toContain(`${EN.status.pending} 1`)
      await ui.unmount()
    }
  })

  test('pressing an open group hides its children and shows their number; pressing it again shows them', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect(await keysOf(ui, /^leaf:old$/)).toHaveLength(1)
      await ui.press({ key: 'group:migrate' })
      expect(await keysOf(ui, /^leaf:old$/)).toHaveLength(0)
      expect((await rowAt(ui, 'group:migrate')).left).toMatch(/^▸ Migrate tokens +1$/)
      await ui.press({ key: 'group:migrate' })
      expect(await keysOf(ui, /^leaf:old$/)).toHaveLength(1)
      expect((await rowAt(ui, 'group:migrate')).left).toMatch(/^▾ Migrate tokens$/)
      await ui.unmount()
    }
  })

  test('every leaf row writes its status label at the right, followed by done figures when not done and not [0, 1]', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'old', status: 'blocked', note: 'Waiting for infra' },
        { id: 'first', title: 'Survey', status: 'done', note: 'Read the code', done: [0, 4] },
        { id: 'rest', title: 'Rest', status: 'paused', note: 'Later' },
        { id: 'plain', title: 'Plain' },
      ],
    })
    const ui = await mountPane($, 'terminal')
    const right = async (id: string) => (await rowAt(ui, `leaf:${id}`)).right.trim()
    expect(await right('first')).toBe(EN.status.done)
    expect(await right('old')).toBe(EN.status.blocked)
    expect(await right('rest')).toBe(EN.status.paused)
    expect(await right('retry')).toBe(`${EN.status.active} 2/3`)
    expect(await right('plain')).toBe(EN.status.pending)
    await ui.unmount()
  })

  test('an active or blocked leaf has its note on the row under it, from the cell its title starts at; other leaves show no note', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'old', status: 'blocked', note: 'Waiting for infra' },
        { id: 'first', title: 'Survey', status: 'done', note: 'Read the code' },
        { id: 'rest', title: 'Rest', status: 'paused', note: 'Later on' },
      ],
    })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const retry = await rowAt(ui, 'leaf:retry')
      const note = await noteOf(ui, 'leaf:retry')
      expect(note.trim()).toBe('Cap at 3 retries')
      expect(cellWidth(note.slice(0, note.indexOf('Cap')))).toBe(cellWidth(retry.left.slice(0, retry.left.indexOf('Retry on expiry'))))
      // Under a child that has siblings after it the guide column goes on; under the last it is blank.
      expect(note.startsWith('│')).toBe(false)
      expect((await noteOf(ui, 'leaf:old')).trim()).toBe('Waiting for infra')
      expect(await noteOf(ui, 'leaf:first')).toBe('')
      expect(await noteOf(ui, 'leaf:rest')).toBe('')
      await ui.unmount()
    }
  })

  test("a note under a child with later siblings continues the guide line, and a long note is cut to one row", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'g', title: 'Token refresh' },
        { id: 'a', title: 'Refresh API', parent: 'g', status: 'active', note: `Long note ${'word '.repeat(30)}end` },
        { id: 'b', title: 'Retry', parent: 'g' },
      ],
    })
    const ui = await mountPane($, 'terminal')
    const note = await noteOf(ui, 'leaf:a')
    expect(note).toMatch(/^│ {3}Long note/)
    expect(note.endsWith('…')).toBe(true)
    expect(cellWidth(note)).toBeLessThanOrEqual(ROW)
    await ui.unmount()
  })

  test("an active leaf's title is bold, a blocked leaf's row and note are in the blocked colour, a done leaf's row is dimmed", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'old', status: 'blocked', note: 'Waiting for infra' },
        { id: 'first', title: 'Survey', status: 'done', note: 'Read the code' },
      ],
    })
    const ui = await mountPane($, 'terminal')
    const drawn = await ui.drawn()
    // The guide lines in front of a child keep their own look.
    const runs = (key: string) => runsOf(holderOf(drawn, parentOf(drawn, key))).filter(run => !/^[│└ ]*$/.test(run.text))
    expect(runs('leaf:retry').find(run => run.text.includes('Retry on expiry'))?.props.bold).toBe(true)
    for (const run of runs('leaf:old')) expect(run.props.color).toBe('warning')
    for (const run of runs('leaf:first')) expect(run.props.dimColor).toBe(true)
    await ui.unmount()
  })

  test('rows end at the right edge: group bars start at one cell, leaves show their label there, long titles are cut', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await longTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const groups = await Promise.all((await keysOf(ui, /^group:/)).map(key => rowAt(ui, key)))
      const leaves = await Promise.all((await keysOf(ui, /^leaf:/)).map(key => rowAt(ui, key)))
      expect(groups).toHaveLength(3)
      for (const row of [...groups, ...leaves]) expectTableRow(row, ROW)
      for (const row of groups) expect(row.right).toMatch(/%$/)
      expect(new Set(groups.map(row => row.right.search(/[━─]/))).size).toBe(1)
      expect(new Set([...groups, ...leaves].map(row => cellWidth(row.right))).size).toBe(1)
      expect(leaves.find(row => row.left.includes('トークン'))?.left.endsWith('…')).toBe(true)
      await ui.unmount()
    }
  })

  test('children are drawn behind a guide line, with └ for the last; retired tasks are not shown', async ($, on) => {
    installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'g', title: 'Token refresh' },
        { id: 'a', title: 'Refresh API', parent: 'g', status: 'active' },
        { id: 'sub', title: 'Retry', parent: 'g' },
        { id: 'x', title: 'Backoff', parent: 'sub', status: 'active' },
        { id: 'top', title: 'Release' },
        { id: 'gone', title: 'Gone', status: 'retired', note: 'Dropped' },
      ],
    })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const left = async (key: string) => (await rowAt(ui, key)).left
      expect(await left('group:g')).toMatch(/^▾ /)
      expect(await left('leaf:a')).toMatch(/^│ /)
      expect(await left('group:sub')).toMatch(/^└ ▾ /)
      expect(await left('leaf:x')).toMatch(/^[^▶]*└ ▶/)
      expect(await left('leaf:top')).not.toMatch(/^[│└ ]/)
      expect(await keysOf(ui, /^leaf:gone$/)).toHaveLength(0)
      await ui.unmount()
    }
  })

  test('after /clear the new session is drawn without the task details opened before it, its groups open', async ($, on) => {
    const world = installWorld(on, { sessionId: 'before-clear' })
    await start($)
    await sampleTree($, world)
    const before = await mountPane($, 'terminal')
    await before.press({ key: 'group:migrate' })
    await before.press({ key: 'leaf:retry' })
    expect(await before.find({ type: 'Button', text: escape(EN.back) })).toBeDefined()
    await before.unmount()
    await $.session.end({ reason: 'clear', sessionId: 'before-clear', resume: {} } as never)
    world.setSessionId('after-clear')
    await $.classic.SessionStart({ source: 'clear' })
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Next goal', description: 'Other work.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'migrate', title: 'Migrate again' }, { id: 'old', title: 'Old again', parent: 'migrate' }] })
    const after = await mountPane($, 'terminal')
    expect(await after.find({ type: 'Button', text: escape(EN.back) })).toBeUndefined()
    expect(await keysOf(after, /^leaf:old$/)).toHaveLength(1)
    await after.unmount()
  })
})

/** Every line the task details draw below the back control, as text. */
async function detailLines(ui: Awaited<ReturnType<typeof mountPane>>): Promise<string[]> {
  const drawn = await ui.drawn()
  const lines: string[] = []
  const visit = (node: unknown) => {
    const element = node as { type?: string; props?: Record<string, unknown> }
    if (typeof node !== 'object' || node === null) return
    if (element.type === 'Button') return
    const isColumn = element.type === 'Box' && element.props?.flexDirection === 'column'
    if (!isColumn && (element.type === 'Text' || element.type === 'Box')) {
      lines.push(textOf(node))
      return
    }
    for (const child of childrenOf(node)) visit(child)
  }
  visit(drawn)
  return lines.filter(line => !/sessions?$/i.test(line) && !line.includes(EN.thisSession))
}

describe('task details', () => {
  /** A task through started, blocked, resumed, a note, a done change with the same note, and done; renamed at its start. */
  async function finishedTask($: Engine, world: World) {
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Tidy the display', description: 'Make it readable.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 't', title: 'Old name', done: [0, 2], description: 'Why it matters.', details: 'Files: pane.tsx' }] })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 't', title: 'Cut long titles', status: 'active', note: 'Handed to the implementer.' }] })
    await world.clock.advance(3 * 60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 't', status: 'blocked', note: 'Needs a go-ahead.' }] })
    await world.clock.advance(3 * 60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 't', status: 'active', note: 'A new implementer is started.' }] })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 't', note: 'Review requested.' }] })
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 't', done: [1, 2], note: 'Review requested.' }] })
    await world.clock.advance(20 * 60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 't', status: 'done', note: `Approved in review and merged. ${'All the tests pass on main. '.repeat(4)}The end.` }] })
  }

  test('the heading row has the icon and title with the status label at the right; the tree title is under it', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      await ui.press({ key: 'leaf:retry' })
      const row = rowsWhere(await ui.drawn(), row => row.left.includes('Retry on expiry'))[0]
      if (row === undefined) throw new Error('no details heading')
      expectTableRow(row, ROW)
      expect(row.left).toMatch(/^\S Retry on expiry$/)
      expect(row.right).toBe(`${EN.status.active} 2/3`)
      const lines = await detailLines(ui)
      expect(lines[lines.findIndex(line => line.includes('Retry on expiry')) + 1]).toBe('Auth overhaul')
      expect(runsOf(await ui.drawn()).find(run => run.text === 'Auth overhaul')?.props.dimColor).toBe(true)
      await ui.press({ key: 'back' })
      await ui.unmount()
    }
  })

  test("a done task's heading shows its status label, not its done figures", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await finishedTask($, world)
    const ui = await mountPane($, 'terminal')
    await ui.press({ key: 'leaf:t' })
    expect(rowsWhere(await ui.drawn(), row => row.left.includes('Cut long titles'))[0]?.right).toBe(EN.status.done)
    await ui.unmount()
  })

  for (const [kind, title] of [
    ['an ASCII', 'Retry on expiry with backoff, jitter and a cap, then report every failure to the person'],
    ['a full-width', LONG],
  ] as const)
    test(`${kind} title longer than the row is wrapped whole, the status label at the right of its first row`, async ($, on) => {
      const world = installWorld(on)
      await start($)
      await sampleTree($, world)
      await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', title }] })
      for (const surface of SURFACES) {
        const ui = await mountPane($, surface)
        await ui.press({ key: 'leaf:retry' })
        const row = rowsWhere(await ui.drawn(), row => row.right === `${EN.status.active} 2/3`)[0]
        if (row === undefined) throw new Error('no details heading')
        expectTableRow(row, ROW)
        const lines = await detailLines(ui)
        const first = lines.findIndex(line => line.includes(title.slice(0, 10)))
        const titleLines = [row.left.slice(2), ...lines.slice(first + 1, first + 4).filter(line => line.startsWith('  ')).map(line => line.slice(2))]
        expect(titleLines.join(kind === 'an ASCII' ? ' ' : '')).toBe(title)
        for (const line of lines) expect(cellWidth(line)).toBeLessThanOrEqual(ROW)
        expect(lines.join('\n')).not.toContain('…')
        await ui.press({ key: 'back' })
        await ui.unmount()
      }
    })

  test('under the tree title, one row says when it started, when it was done, how long that took, and how many revisions it has', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const at = world.clock.now()
    await finishedTask($, world)
    const ui = await mountPane($, 'terminal')
    await ui.press({ key: 'leaf:t' })
    const lines = await detailLines(ui)
    const startedAt = at + 60_000
    const doneAt = at + 29 * 60_000
    expect(lines[lines.indexOf('Tidy the display') + 1]).toBe(
      `${EN.started} ${clockOf(startedAt)}  ${EN.status.done} ${clockOf(doneAt)}  ${EN.elapsed(doneAt - startedAt)}  ${EN.updates(7)}`,
    )
    await ui.unmount()
  })

  test('for a task not done, the row gives the time since it started; for one never active, when it was created', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const at = world.clock.now()
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    await ui.press({ key: 'leaf:retry' })
    let lines = await detailLines(ui)
    expect(lines[lines.indexOf('Auth overhaul') + 1]).toBe(`${EN.started} ${clockOf(at + 60_000)}  ${EN.elapsed(60_000)}  ${EN.updates(3)}`)
    await ui.press({ key: 'back' })
    await ui.press({ key: 'leaf:old' })
    lines = await detailLines(ui)
    expect(lines[lines.indexOf('Auth overhaul') + 1]).toBe(`${EN.created} ${clockOf(at)}  ${EN.elapsed(2 * 60_000)}  ${EN.updates(1)}`)
    await ui.unmount()
  })

  for (const [status, label] of [
    ['done', 'result'],
    ['blocked', 'blockedOn'],
    ['active', 'nowNote'],
  ] as const)
    test(`the note of a ${status} task is drawn whole under the heading ${EN[label]}`, async ($, on) => {
      const world = installWorld(on)
      await start($)
      await sampleTree($, world)
      const note = `${'A long note that does not fit on one row of the pane. '.repeat(3)}The end.`
      await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', status, note }] })
      const ui = await mountPane($, 'terminal')
      await ui.press({ key: 'leaf:retry' })
      const lines = await detailLines(ui)
      const heading = lines.findIndex(line => new RegExp(`^─+ ${EN[label]} ─`).test(line))
      expect(heading).toBeGreaterThan(-1)
      const body = lines.slice(heading + 1, lines.findIndex((line, index) => index > heading && /^──/.test(line)))
      expect(body.length).toBeGreaterThan(1)
      expect(body.join(' ')).toBe(note)
      for (const line of body) expect(cellWidth(line)).toBeLessThanOrEqual(ROW)
      for (const other of ['result', 'blockedOn', 'nowNote'] as const)
        if (other !== label) expect(lines.some(line => new RegExp(`^─+ ${EN[other]} ─`).test(line))).toBe(false)
      await ui.unmount()
    })

  test('the description and details follow the note under their headings, and an empty one is left out', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await finishedTask($, world)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'bare', title: 'Bare' }] })
    const ui = await mountPane($, 'terminal')
    await ui.press({ key: 'leaf:t' })
    let text = (await detailLines(ui)).join('\n')
    const order = [EN.result, EN.description, 'Why it matters.', EN.details, 'Files: pane.tsx', EN.history].map(part => text.indexOf(part))
    for (const index of order) expect(index).toBeGreaterThan(-1)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    await ui.press({ key: 'back' })
    await ui.press({ key: 'leaf:bare' })
    text = (await detailLines(ui)).join('\n')
    for (const heading of [EN.nowNote, EN.description, EN.details]) expect(text).not.toMatch(new RegExp(`─ ${heading} ─`))
    expect(text).toContain(EN.history)
    await ui.unmount()
  })

  test('History lists the revisions oldest first: time, icon, what happened, and the time since the one before', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const at = world.clock.now()
    await finishedTask($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      await ui.press({ key: 'leaf:t' })
      const lines = await detailLines(ui)
      const rows = lines.slice(lines.findIndex(line => line.includes(EN.history))).filter(line => /^\d\d:\d\d /.test(line))
      const minutes = [0, 1, 4, 7, 8, 9, 29]
      expect(rows.map(row => row.slice(0, 5))).toEqual(minutes.map(minute => clockOf(at + minute * 60_000)))
      expect(rows.map(row => row.slice(6).replace(/ +/g, ' ').trim())).toEqual([
        `· ${EN.status.pending}`,
        `▶ ${EN.started} ${EN.elapsed(60_000)}`,
        `! ${EN.status.blocked} ${EN.elapsed(3 * 60_000)}`,
        `▶ ${EN.resumed} ${EN.elapsed(3 * 60_000)}`,
        `▶ ${EN.noteChange} ${EN.elapsed(60_000)}`,
        `▶ 0/2 → 1/2 ${EN.elapsed(60_000)}`,
        `✓ ${EN.status.done} ${EN.elapsed(20 * 60_000)}`,
      ])
      // The interval starts at one cell on every row that has one.
      const starts = rows.slice(1).map(row => row.trimEnd().lastIndexOf(' ') + 1)
      expect(new Set(starts).size).toBe(1)
      await ui.press({ key: 'back' })
      await ui.unmount()
    }
  })

  test("under each revision its note, whole and wrapped, from the cell after the icon, left out when it equals the one before; an older title is shown, the current one never", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await finishedTask($, world)
    const ui = await mountPane($, 'terminal')
    await ui.press({ key: 'leaf:t' })
    const lines = await detailLines(ui)
    const history = lines.slice(lines.findIndex(line => line.includes(EN.history)) + 1)
    const blocks: string[][] = []
    for (const line of history) {
      if (/^\d\d:\d\d /.test(line)) blocks.push([line])
      else blocks.at(-1)?.push(line)
    }
    const indent = cellWidth('00:00 ✓ ')
    const under = blocks.map(block => block.slice(1))
    for (const line of under.flat()) {
      expect(line.slice(0, indent).trim()).toBe('')
      expect(cellWidth(line)).toBeLessThanOrEqual(ROW)
    }
    const words = (block: string[]) => block.map(line => line.trim()).join(' ')
    expect(words(under[0] ?? [])).toBe('Old name')
    expect(words(under[1] ?? [])).toBe('Handed to the implementer.')
    expect(words(under[2] ?? [])).toBe('Needs a go-ahead.')
    expect(words(under[4] ?? [])).toBe('Review requested.')
    expect(under[5]).toEqual([])
    expect(words(under[6] ?? [])).toBe(`Approved in review and merged. ${'All the tests pass on main. '.repeat(4)}The end.`)
    expect((under[6] ?? []).length).toBeGreaterThan(1)
    expect(history.join('\n')).not.toContain('Cut long titles')
    expect(lines.join('\n')).not.toContain('…')
    await ui.unmount()
  })

  test('pressing a leaf shows its details with a back control, the only one drawn, that returns', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    await ui.press({ key: 'leaf:retry' })
    const details = textOf(await ui.drawn(), '\n')
    expect(details).toContain('First retry works')
    expect(details).not.toContain(EN.recent)
    expect(await ui.findAll({ type: 'Button', text: EN.back })).toHaveLength(1)
    await pressByText(ui, escape(EN.back))
    expect(textOf(await ui.drawn(), '\n')).toContain(EN.recent)
    await ui.unmount()
  })
})

describe('this session, narrow', () => {
  test('inline, the pane contains the state row, the overview, the active and blocked leaves, and the tabs; no pending or done leaf and no Recent', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'old', status: 'blocked', note: 'Waiting for infra' },
        { id: 'first', title: 'Survey', status: 'done', note: 'Read the code' },
        { id: 'plain', title: 'Plain' },
      ],
    })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface, 'inline')
      const drawn = await ui.drawn()
      const text = textOf(drawn, '\n')
      expect(badgeOf(drawn)).toBe(`❯ ${EN.sessionState['awaiting-input']}`)
      expect(text).toContain('Auth overhaul')
      expect(text).toContain(EN.thisSession)
      expect(text).toContain(EN.allSessions)
      expect(text).not.toContain(EN.recent)
      expect(await keysOf(ui, /^(leaf|group):/)).toEqual(['leaf:retry', 'leaf:old'])
      const retry = await rowAt(ui, 'leaf:retry')
      expectTableRow(retry, ROW)
      expect(retry.left).toMatch(/^\S Retry on expiry$/)
      expect(retry.right.trim()).toBe(`${EN.status.active} 2/3`)
      expect((await noteOf(ui, 'leaf:old')).trim()).toBe('Waiting for infra')
      await ui.unmount()
    }
  })

  test('inline, pressing a leaf shows its details, and the back control returns', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface, 'inline')
      await ui.press({ key: 'leaf:retry' })
      expect(textOf(await ui.drawn(), '\n')).toContain('First retry works')
      await pressByText(ui, escape(EN.back))
      const text = textOf(await ui.drawn(), '\n')
      expect(text).not.toContain('First retry works')
      expect(text).toContain('Retry on expiry')
      await ui.unmount()
    }
  })
})

describe('opening', () => {
  test('with the setting off, /timeline opens the pane', { options: { openPaneAutomatically: false } }, async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    expect(world.opened).toHaveLength(0)
    await $.command.run({ command: 'timeline', args: '', origin: { kind: 'composer' }, presentation: {} } as never)
    expect(world.opened.map(open => open.id)).toEqual([PANE_ID])
  })
})

describe('the /timeline command', () => {
  for (const language of ['en', 'ja'] as const) {
    test(`with the language ${language}, its description and its output come from the ${language} dictionary`, { options: { language } }, async ($, on) => {
      const world = installWorld(on)
      await start($)
      const words = dictionary(language)
      expect(world.commandDescriptions.get('timeline')).toBe(words.commandDescription)
      const ran = await $.command.run({ command: 'timeline', args: '', origin: { kind: 'composer' }, presentation: {} } as never)
      expect((ran as { text?: string }).text).toBe(words.paneOpened)
    })
  }
})

describe('child session', () => {
  test('in a child session the pane draws nothing', async ($, on) => {
    installWorld(on, { env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    await start($)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect(textOf(await ui.drawn())).toBe('')
      await ui.unmount()
    }
  })
})

describe('tabs', () => {
  test('the tab shown is drawn in inverse colours, the other is not', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    const inverse = async (text: RegExp) => {
      const tab = (await ui.findAll({ type: 'Button', text }))[0]
      return runsOf(parentOf(await ui.drawn(), tab?.key ?? '')).some(run => run.props.inverse === true && text.test(run.text))
    }
    expect([await inverse(/This session/), await inverse(/All sessions/)]).toEqual([true, false])
    await pressByText(ui, /All sessions/)
    expect([await inverse(/This session/), await inverse(/All sessions/)]).toEqual([false, true])
    await ui.unmount()
  })

  test('a tab switches by press and by its digit', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    const tabs = (await ui.findAll({ type: 'Button' })).filter(button => button.key?.startsWith('tab-'))
    expect(tabs.map(tab => [tab.props.label, tab.props.hotkey])).toEqual([
      [EN.thisSession, '1'],
      [EN.reports, '2'],
      [EN.allSessions, '3'],
    ])
    await pressByText(ui, /All sessions/)
    expect(textOf(await ui.drawn(), '\n')).not.toContain(EN.recent)
    await pressByText(ui, /This session/)
    expect(textOf(await ui.drawn(), '\n')).toContain(EN.recent)
    await ui.unmount()
  })
})
