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

describe('this session, the trail', () => {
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

  test('three status changes are three entries newest first, then one entry for the five tasks added, and none per created task', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const text = textOf(await ui.drawn(), '\n')
      expect(text.indexOf(EN.now)).toBeLessThan(text.indexOf('Begun B'))
      const trail = text.slice(text.indexOf(EN.trail))
      expect(await keysOf(ui, /^trail:/)).toEqual(['trail:b:1', 'trail:a:2', 'trail:a:1'])
      const order = ['Begun B', 'Finished A', 'Begun A', EN.tasksAdded(5)].map(part => trail.indexOf(part))
      for (const index of order) expect(index).toBeGreaterThan(-1)
      expect([...order].sort((x, y) => x - y)).toEqual(order)
      expect(trail).not.toContain('Task C')
      await ui.unmount()
    }
  })

  test('the right value says started for a task that became active, and the label for another status', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    const ui = await mountPane($, 'terminal')
    expect((await rowAt(ui, 'trail:b:1')).right.trim()).toBe(EN.started)
    expect((await rowAt(ui, 'trail:a:2')).right.trim()).toBe(EN.status.done)
    expect((await rowAt(ui, 'trail:a:1')).right.trim()).toBe(EN.started)
    await ui.unmount()
  })

  test("an entry that is not its task's latest is drawn dimmed, icon and right value included", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const drawn = await ui.drawn()
      // The new-change rule keeps its colour: it says the entry is new, whatever the task did next.
      const runs = (key: string) => runsOf(parentOf(drawn, key)).filter(run => run.text.trim() !== '' && run.text !== '▌')
      expect(runs('trail:a:1').length).toBeGreaterThan(2)
      for (const run of runs('trail:a:1')) expect(run.props.dimColor).toBe(true)
      for (const key of ['trail:a:2', 'trail:b:1']) expect(runs(key).some(run => run.props.dimColor !== true)).toBe(true)
      await ui.unmount()
    }
  })

  test('new entries carry the rule at their left, on the entry and its note, and the heading shows new and their number', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await plannedTree($, world)
    await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', done: [1, 2], note: 'Half of B' }] })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect((await rowAt(ui, 'trail:b:2')).left.startsWith('▌')).toBe(true)
      expect((await rowAt(ui, 'trail:b:1')).left.startsWith('▌')).toBe(false)
      expect((await noteOf(ui, 'trail:b:2')).startsWith('▌')).toBe(true)
      expect((await noteOf(ui, 'trail:b:1')).startsWith('▌')).toBe(false)
      const text = textOf(await ui.drawn(), '\n')
      expect(text).toContain(`${EN.isNew} 1`)
      await ui.unmount()
    }
  })

  test('a task whose children are all retired is a leaf: its changes are new trail entries', async ($, on) => {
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
    const key = (await keysOf(ui, /^trail:g:/))[0] ?? ''
    expect((await rowAt(ui, key)).right.trim()).toBe(EN.started)
    expect(textOf(await ui.drawn(), '\n')).toContain(`${EN.isNew} 1`)
    await ui.unmount()
  })
})

/** The badge: the one run drawn in inverse colours outside the tabs. */
function badgeOf(drawn: unknown): string | undefined {
  return runsOf(drawn).find(run => run.props.inverse === true)?.text.trim()
}

describe('this session, the top', () => {
  test('the state badge, in inverse colours, is above the title and has the time since the tree was created at its right', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const drawn = await ui.drawn()
      expect(badgeOf(drawn)).toBe(`❯ ${EN.sessionState['awaiting-input']}`)
      const text = textOf(drawn, '\n')
      expect(text.indexOf(EN.sessionState['awaiting-input'])).toBeLessThan(text.indexOf('Auth overhaul'))
      const top = partsOf(holderOf(drawn, findNode(drawn, props => props.inverse === true)))
      expectTableRow(top, ROW)
      expect(top.right).toBe(EN.elapsed(2 * 60_000))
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

  for (const placement of ['dock', 'inline'] as const) {
    test(`${placement === 'dock' ? 'docked' : 'inline'}, the progress bar and its percentage at its right are one table row`, async ($, on) => {
      const world = installWorld(on)
      await start($)
      await sampleTree($, world)
      for (const surface of SURFACES) {
        const ui = await mountPane($, surface, placement)
        const drawn = await ui.drawn()
        const row = rowsWhere(drawn, row => /^[━─]+$/.test(row.left))[0]
        if (row === undefined) throw new Error('no row with the bar at its left')
        expectTableRow(row, ROW)
        expect(row.left).toMatch(/^[━─]+$/)
        expect(row.right.trim()).toBe('33%')
        await ui.unmount()
      }
    })
  }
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

  /** The right part of the state row, read as the count then the time; the count is empty when none is drawn. */
  async function stateRight(ui: Awaited<ReturnType<typeof mountPane>>): Promise<{ count: string; time: string }> {
    const drawn = await ui.drawn()
    const parts = childrenOf(holderOf(drawn, findNode(drawn, props => props.inverse === true))).filter(child => typeof child === 'object' && child !== null)
    const right = partsOf(parts.at(-1))
    return right.right === '' ? { count: '', time: textOf(parts.at(-1)) } : { count: right.left, time: right.right }
  }

  const selectedOf = async ($: Engine) => parseReadResult(String((await call($, 'mcp__timeline__read')).result))?.selectedTree

  test('with one tree, the state row shows no count', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect(await stateRight(ui)).toEqual({ count: '', time: EN.elapsed(2 * 60_000) })
      expect(await ui.find({ type: 'Button', text: /^1\/1$/ })).toBeUndefined()
      await ui.unmount()
    }
  })

  test('with three trees, the state row shows which is drawn and how many, counted in creation order, left of the time', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const ids = await threeTrees($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expectTableRow(await stateRow(ui), ROW)
      expect(await stateRight(ui)).toEqual({ count: '3/3', time: EN.elapsed(60_000) })
      await ui.unmount()
    }
    await call($, 'mcp__timeline__tree', { action: 'select', id: ids[0] })
    const ui = await mountPane($, 'terminal')
    expect((await stateRight(ui)).count).toBe('1/3')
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
      expect(text).not.toContain(EN.trail)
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
    expect((await stateRight(ui)).count).toBe('2/3')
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
      expect(textOf(await ui.drawn(), '\n')).not.toContain(EN.trail)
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
    expect(textOf(await ui.drawn(), '\n')).not.toContain(EN.trail)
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

describe('this session, section headings'
, () => {
  test('each heading is a rule across the pane with its label in it, and its number at its right when it has one', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const headings = [
        [EN.now, undefined],
        [EN.trail, `${EN.isNew} 3`],
        [EN.plan, EN.tasks(2)],
      ] as const
      for (const [label, number] of headings) {
        const row = (await ui.findAll({ type: 'Text', text: new RegExp(`^─+ ${label} ─`) }))[0]?.text ?? ''
        expect(cellWidth(row)).toBe(ROW)
        if (number !== undefined) expect(row.indexOf(number)).toBeGreaterThan(row.indexOf(label))
      }
      await ui.unmount()
    }
  })
})

describe('this session, docked', () => {
  test('the description is above the bar, the note under the active leaf, and the trail newest first', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const text = textOf(await ui.drawn(), '\n')
      const description = text.indexOf('Stop users being logged out')
      expect(description).toBeGreaterThan(-1)
      expect(description).toBeLessThan(text.indexOf('━'))
      const now = text.indexOf(EN.now)
      expect(now).toBeGreaterThan(-1)
      const trail = text.indexOf('Trail')
      const note = text.indexOf('Cap at 3 retries', now)
      expect(note).toBeGreaterThan(text.indexOf('Retry on expiry', now))
      expect(note).toBeLessThan(trail)
      const newest = text.indexOf('Cap at 3 retries', trail)
      const middle = text.indexOf('First retry works', trail)
      expect(newest).toBeGreaterThan(trail)
      expect(middle).toBeGreaterThan(newest)
      await ui.unmount()
    }
  })

  for (const [language, headings] of [
    ['ja', ['いま', '経緯', '計画']],
    ['en', ['Now', 'Trail', 'Plan']],
  ] as const) {
    test(`with the language ${language} the section headings read ${headings.join(', ')}`, { options: { language } }, async ($, on) => {
      const world = installWorld(on)
      await start($)
      await sampleTree($, world)
      await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'old', status: 'blocked', note: 'Waiting for infra' }] })
      const ui = await mountPane($, 'terminal')
      const text = textOf(await ui.drawn(), '\n')
      const at = headings.map(heading => text.indexOf(heading))
      for (const index of at) expect(index).toBeGreaterThan(-1)
      expect([...at].sort((a, b) => a - b)).toEqual(at)
      await ui.unmount()
    })
  }

  test('the Now section lists the active leaves, then the blocked ones, each with its value at the right and its note under the title, and no parent', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'old', status: 'blocked', note: 'Waiting for infra' },
        { id: 'a2', title: 'Second active', status: 'active' },
        { id: 'a3', title: 'Third active', status: 'active' },
        { id: 'a4', title: 'Fourth active', status: 'active' },
      ],
    })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      expect(await keysOf(ui, /^now:/)).toEqual(['now:retry', 'now:a2', 'now:a3', 'now:a4', 'now:old'])
      const retry = await rowAt(ui, 'now:retry')
      expectTableRow(retry, ROW)
      expect(retry.right.trim()).toBe('2/3')
      expect((await rowAt(ui, 'now:old')).right.trim()).toBe(EN.status.blocked)
      const text = textOf(await ui.drawn(), '\n')
      const section = text.slice(text.indexOf(EN.now), text.indexOf(EN.trail))
      expect(section).not.toContain('Token refresh')
      expect(section).toContain('Waiting for infra')
      const note = (await ui.findAll({ type: 'Text', text: /Cap at 3 retries/ }))[0]?.text ?? ''
      expect(note.length - note.trimStart().length).toBe(cellWidth(retry.left.slice(0, retry.left.indexOf('Retry on expiry'))))
      await ui.unmount()
    }
  })

  test('pressing a closed group shows its children; pressing it again hides them', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const plan = async () => {
        const text = textOf(await ui.drawn(), '\n')
        return text.slice(text.lastIndexOf('Plan'))
      }
      // The plan stays open across drawings once opened: what the pane shows is the session's.
      if ((await ui.find({ type: 'Button', text: escape(EN.branches(2)) })) !== undefined) await pressByText(ui, escape(EN.branches(2)))
      expect(await plan()).not.toContain('Read old tokens')
      await pressByText(ui, /Migrate tokens/, 'last')
      expect(await plan()).toContain('Read old tokens')
      await pressByText(ui, /Migrate tokens/, 'last')
      expect(await plan()).not.toContain('Read old tokens')
      await ui.unmount()
    }
  })

  test('a group with an active leaf below it is open when the plan opens', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, escape(EN.branches(2)))
    const text = textOf(await ui.drawn(), '\n')
    expect(text.indexOf('Retry on expiry', text.indexOf('Plan'))).toBeGreaterThan(-1)
    await ui.unmount()
  })

  test('pressing a leaf shows its details with its revisions, and a back control, the only one drawn, returns', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /Retry on expiry/)
    const details = textOf(await ui.drawn(), '\n')
    expect(details).toContain('First retry works')
    expect(details).not.toContain('Trail')
    expect(await ui.findAll({ type: 'Button', text: EN.back })).toHaveLength(1)
    await pressByText(ui, escape(EN.back))
    expect(textOf(await ui.drawn(), '\n')).toContain('Trail')
    await ui.unmount()
  })

  /** The task details' first row: the task's title and, at its right, what the header shows for it. */
  async function detailsHeader(ui: Awaited<ReturnType<typeof mountPane>>) {
    return rowsWhere(await ui.drawn(), row => row.left.includes('Retry on expiry'))[0]?.right ?? ''
  }

  test("the details header shows a done task's status label, not its done figures", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', status: 'done', note: 'All retries pass' }] })
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /Retry on expiry/)
    const header = await detailsHeader(ui)
    expect(header).toContain(EN.status.done)
    expect(header).not.toContain('3/3')
    await ui.unmount()
  })

  test("the details header shows a task's status label, and its done figures when they are not [0, 1]", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /Retry on expiry/)
    const header = await detailsHeader(ui)
    expect(header).toContain(EN.status.active)
    expect(header).toContain('2/3')
    await ui.unmount()
  })

  test('after /clear the new session is drawn with the plan closed and no task details', async ($, on) => {
    const world = installWorld(on, { sessionId: 'before-clear' })
    await start($)
    await sampleTree($, world)
    const before = await mountPane($, 'terminal')
    await pressByText(before, escape(EN.branches(2)))
    await pressByText(before, /Retry on expiry/, 'last')
    expect(await before.find({ type: 'Button', text: escape(EN.back) })).toBeDefined()
    await before.unmount()
    await $.session.end({ reason: 'clear', sessionId: 'before-clear', resume: {} } as never)
    world.setSessionId('after-clear')
    await $.classic.SessionStart({ source: 'clear' })
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Next goal', description: 'Other work.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', title: 'Retry again' }] })
    const after = await mountPane($, 'terminal')
    expect(await after.find({ type: 'Button', text: escape(EN.back) })).toBeUndefined()
    expect(await after.find({ type: 'Button', text: escape(EN.branches(1)) })).toBeDefined()
    await after.unmount()
  })
})

/** Every row laid out as a table row (a Box spreading its parts) whose parts satisfy `test`, in document order. */
function rowsWhere(node: unknown, test: (row: ReturnType<typeof partsOf>) => boolean): ReturnType<typeof partsOf>[] {
  const own = typeof node === 'object' && node !== null && (node as { props?: Record<string, unknown> }).props?.justifyContent === 'space-between' ? [partsOf(node)] : []
  return [...own.filter(test), ...childrenOf(node).flatMap(child => rowsWhere(child, test))]
}

/** The cells a row of the pane spans: the body's 60 columns less the pane's padding of one cell each side. */
const ROW = 58
const LONG = 'トークンの有効期限が切れたときに利用者がログアウトされないように再試行と移行を行う'

/** The row the Button keyed `key` sits in: its props, its left part's text and its right part's text. */
async function rowAt(ui: Awaited<ReturnType<typeof mountPane>>, key: string) {
  return partsOf(parentOf(await ui.drawn(), key))
}

/** The text of the row under the trail entry keyed `key`: its note. */
async function noteOf(ui: Awaited<ReturnType<typeof mountPane>>, key: string): Promise<string> {
  const drawn = await ui.drawn()
  return textOf(childrenOf(holderOf(drawn, parentOf(drawn, key)))[1])
}

async function keysOf(ui: Awaited<ReturnType<typeof mountPane>>, pattern: RegExp): Promise<string[]> {
  return (await ui.findAll({ type: 'Button' })).map(button => button.key ?? '').filter(key => pattern.test(key))
}

describe('this session, columns', () => {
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

  test('every trail entry ends its change at the right edge, in one column, and a long title is cut with an ellipsis', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await longTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const rows = await Promise.all((await keysOf(ui, /^trail:/)).map(key => rowAt(ui, key)))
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

  /** The task details' heading row: the task's icon and title at the left, its status label and done at the right. */
  async function detailsHeading(ui: Awaited<ReturnType<typeof mountPane>>) {
    return rowsWhere(await ui.drawn(), row => row.right.startsWith(EN.status.active))[0]
  }

  test('a short title in the task details heading is drawn whole, and the status label and done end at the right edge', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      await pressByText(ui, /Retry on expiry/)
      const row = await detailsHeading(ui)
      if (row === undefined) throw new Error('no details heading')
      expectTableRow(row, ROW)
      expect(row.left.endsWith(' Retry on expiry')).toBe(true)
      expect(row.right).toBe(`${EN.status.active}  2/3`)
      await pressByText(ui, escape(EN.back))
      await ui.unmount()
    }
  })

  for (const [kind, title] of [
    ['an ASCII', 'Retry on expiry with backoff, jitter and a cap, then report every failure to the person'],
    ['a full-width', LONG],
  ] as const)
    test(`${kind} title longer than the pane is cut in the task details heading with an ellipsis, and the status label and done stay whole at the right edge`, async ($, on) => {
      const world = installWorld(on)
      await start($)
      await sampleTree($, world)
      await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', title }] })
      for (const surface of SURFACES) {
        const ui = await mountPane($, surface)
        await pressByText(ui, escape(title.slice(0, 10)))
        const row = await detailsHeading(ui)
        if (row === undefined) throw new Error('no details heading')
        expectTableRow(row, ROW)
        expect(row.left.endsWith('…')).toBe(true)
        expect(row.left).toContain(title.slice(0, 10))
        expect(row.right).toBe(`${EN.status.active}  2/3`)
        await pressByText(ui, escape(EN.back))
        await ui.unmount()
      }
    })

  test('a revision that changed neither status nor done is not a trail entry', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', note: 'Backoff next' }] })
    const ui = await mountPane($, 'terminal')
    expect(await keysOf(ui, /^trail:/)).toHaveLength(2)
    const text = textOf(await ui.drawn(), '\n')
    expect(text.slice(text.indexOf(EN.trail))).not.toContain('Backoff next')
    await ui.unmount()
  })

  test("a trail entry's note starts at the cell its title starts at", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    const key = (await keysOf(ui, /^trail:retry:/))[0] ?? ''
    const newest = (await rowAt(ui, key)).left
    const note = await noteOf(ui, key)
    expect(cellWidth(note.slice(0, note.indexOf('Cap at 3 retries')))).toBe(cellWidth(newest.slice(0, newest.indexOf('Retry on expiry'))))
    await ui.unmount()
  })

  /** Each History row of the task details (a table row whose left starts with a time) with the text of the line under it, newest first as drawn. */
  function historyOf(drawn: unknown): { row: ReturnType<typeof partsOf>; under: string }[] {
    const found: { row: ReturnType<typeof partsOf>; under: string }[] = []
    const visit = (node: unknown) => {
      const props = typeof node === 'object' && node !== null ? (node as { props?: Record<string, unknown> }).props : undefined
      if (props?.justifyContent === 'space-between' && /^\d\d:\d\d /.test(partsOf(node).left)) {
        const lines: unknown[] = childrenOf(holderOf(drawn, node)).filter(child => typeof child === 'object' && child !== null)
        const next = lines[lines.indexOf(node) + 1]
        found.push({ row: partsOf(node), under: next === undefined || /^\d\d:\d\d /.test(textOf(next)) ? '' : textOf(next) })
        return
      }
      for (const child of childrenOf(node)) visit(child)
    }
    visit(drawn)
    return found
  }

  test("task details lay out the task's revisions newest first as table rows: what happened at the right, in one column, and nothing for a note-only change", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await world.clock.advance(60_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', note: 'Backoff next' }] })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      await pressByText(ui, /Retry on expiry/)
      const history = historyOf(await ui.drawn())
      for (const { row } of history) expectTableRow(row, ROW)
      expect(history.map(({ row }) => row.right.trim())).toEqual(['', '1/3 → 2/3', EN.started, EN.status.pending])
      const rights = history.map(({ row }) => row.right).filter(right => right !== '')
      expect(new Set(rights.map(cellWidth)).size).toBe(1)
      await pressByText(ui, escape(EN.back))
      await ui.unmount()
    }
  })

  test("a revision's note in task details is on the line under it, starting where the row's text after the time and icon starts", async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, /Retry on expiry/)
    const newest = historyOf(await ui.drawn())[0]
    expect(newest?.row.left).not.toContain('Cap at 3 retries')
    const under = newest?.under ?? ''
    const lead = /^\d\d:\d\d\s+\S+\s+/.exec(newest?.row.left ?? '')?.[0] ?? ''
    expect(under.trim()).toBe('Cap at 3 retries')
    expect(cellWidth(under.slice(0, under.indexOf('Cap at 3 retries')))).toBe(cellWidth(lead))
    await ui.unmount()
  })

  test('plan rows end at the right edge: group bars start at one cell, leaves show done there, long titles are cut', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await longTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      if ((await ui.find({ type: 'Button', text: escape(EN.branches(3)) })) !== undefined) await pressByText(ui, escape(EN.branches(3)))
      const groups = await Promise.all((await keysOf(ui, /^group:/)).map(key => rowAt(ui, key)))
      const leaves = await Promise.all((await keysOf(ui, /^leaf:/)).map(key => rowAt(ui, key)))
      expect(groups).toHaveLength(3)
      for (const row of [...groups, ...leaves]) expectTableRow(row, ROW)
      for (const row of groups) expect(row.right).toMatch(/%$/)
      expect(new Set(groups.map(row => row.right.search(/[━─]/))).size).toBe(1)
      expect(leaves.find(row => row.left.includes('Retry on expiry'))?.right.trim()).toBe('2/3')
      expect(leaves.find(row => row.left.includes('トークン'))?.left.endsWith('…')).toBe(true)
      await ui.unmount()
    }
  })

  test('in the opened plan, children are drawn behind a guide line, with └ for the last', async ($, on) => {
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
      ],
    })
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      if ((await ui.find({ type: 'Button', text: escape(EN.branches(2)) })) !== undefined) await pressByText(ui, escape(EN.branches(2)))
      const left = async (key: string) => (await rowAt(ui, key)).left
      expect(await left('group:g')).toMatch(/^▾ /)
      expect(await left('leaf:a')).toMatch(/^│ /)
      expect(await left('group:sub')).toMatch(/^└ ▾ /)
      expect(await left('leaf:x')).toMatch(/^[^▶]*└ ▶/)
      expect(await left('leaf:top')).not.toMatch(/^[│└ ]/)
      await ui.unmount()
    }
  })

  test('plan leaves show the label when done, blocked or paused, and otherwise done figures or nothing', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'old', status: 'blocked', note: 'Waiting for infra' },
        { id: 'first', title: 'Survey', status: 'done', note: 'Read the code' },
        { id: 'rest', title: 'Rest', status: 'paused', note: 'Later' },
        { id: 'plain', title: 'Plain' },
      ],
    })
    const ui = await mountPane($, 'terminal')
    await pressByText(ui, escape(EN.branches(5)))
    const right = async (id: string) => (await rowAt(ui, `leaf:${id}`)).right.trim()
    expect(await right('first')).toBe(EN.status.done)
    expect(await right('old')).toBe(EN.status.blocked)
    expect(await right('rest')).toBe(EN.status.paused)
    expect(await right('retry')).toBe('2/3')
    expect(await right('plain')).toBe('')
    await ui.unmount()
  })

  test('a Now row with a long title cuts the title and keeps done at the right edge', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await longTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const retry = await rowAt(ui, 'now:retry')
      const long = await rowAt(ui, 'now:long')
      expectTableRow(retry, ROW)
      expectTableRow(long, ROW)
      expect(retry.right.trim()).toBe('2/3')
      expect(long.left.endsWith('…')).toBe(true)
      await ui.unmount()
    }
  })
})

describe('this session, narrow', () => {
  test('inline, the pane contains the tabs and no trail or plan section', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface, 'inline')
      const text = textOf(await ui.drawn(), '\n')
      expect(text).toContain('This session')
      expect(text).toContain('All sessions')
      expect(text).not.toContain('Trail')
      expect(text).not.toContain('Plan')
      expect(text).toContain('Retry on expiry')
      expect(badgeOf(await ui.drawn())).toBe(`❯ ${EN.sessionState['awaiting-input']}`)
      expect(text).toContain('Auth overhaul')
      expect(text).not.toContain('Stop users being logged out')
      await ui.unmount()
    }
  })

  test('inline, pressing a leaf in the Now section shows its details, and the back control returns', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await sampleTree($, world)
    for (const surface of SURFACES) {
      const ui = await mountPane($, surface, 'inline')
      await pressByText(ui, /Retry on expiry/)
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
    const tabs = await ui.findAll({ type: 'Button', text: /sessions?$/i })
    expect(tabs.map(tab => tab.props.hotkey)).toEqual(['1', '2'])
    await pressByText(ui, /All sessions/)
    expect(textOf(await ui.drawn(), '\n')).not.toContain('Trail')
    await pressByText(ui, /This session/)
    expect(textOf(await ui.drawn(), '\n')).toContain('Trail')
    await ui.unmount()
  })
})
