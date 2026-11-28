import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { serialize } from '../hooks/model/stored'
import type { StoredFile } from '../hooks/model/stored'
import { applyBatch } from '../hooks/model/tasks'
import { dictionary } from '../hooks/view/look'
import { cellWidth } from '../hooks/view/cells'
import { childrenOf, expectTableRow, holderOf, parentOf, partsOf, textOf } from './drawing'
import { CONFIG_DIR, PROJECT_DIR, installWorld } from './world'
import type { World } from './world'
import { PANE_ID, sessionFile } from '../hooks/model/places'

const SURFACES = ['terminal', 'desktop'] as const

function paneProps(placement: 'dock' | 'inline') {
  return { title: 'Timeline', isFocused: true, bodyColumns: 60, placement, scroll: { offset: 0, bodyRows: 60 }, view: {} }
}

/** A stored file for another session, its tree titled `title` selected; each of `earlier` is one more tree, created before it. */
function seedOther(world: World, sessionId: string, state: StoredFile['state'], title: string, isEnded = false, earlier: readonly string[] = []): void {
  const treeOf = (id: string, name: string) =>
    applyBatch(
      { id, title: name, description: `Purpose of ${name}.`, createdAt: 0, tasks: [] },
      [{ id: 'x', title: `Leaf of ${name}`, status: 'active' }],
      world.clock.now() - 60_000,
    ).tree
  const trees = [...earlier.map((name, index) => treeOf(`tree-${sessionId}-${index}`, name)), treeOf(`tree-${sessionId}`, title)]
  const file: StoredFile = {
    sessionId,
    trees: trees.filter(tree => tree !== undefined),
    reports: [],
    failed: [],
    selected: `tree-${sessionId}`,
    transcriptPath: null,
    transcriptSeen: false,
    cwd: `/work/${sessionId}`,
    lastPromptAt: null,
    state,
    lastWriteAt: world.clock.now(),
    isEnded,
  }
  world.seed(sessionFile(CONFIG_DIR, sessionId), serialize(file).text ?? '')
}

async function startWithTree($: Engine): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
  await $.tool.run({ tool: 'mcp__timeline__tree', tool_use_id: 'l-1', action: 'start', title: 'Own goal', description: 'Mine.' } as never)
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: 'go', turnId: 't1' })
}

async function mountList($: Engine, surface: (typeof SURFACES)[number], placement: 'dock' | 'inline' = 'dock') {
  const ui = await $.ui.mount({ plugin: 'timeline', surface, component: 'Pane', requestId: PANE_ID, props: paneProps(placement) })
  const tab = (await ui.findAll({ type: 'Button', text: /All sessions/ }))[0]
  if (tab?.key !== undefined) await ui.press({ key: tab.key })
  return ui
}

describe('all sessions', () => {
  test('two live sessions are listed with the one awaiting permission first; an ended one is not', async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'kotowari', 'awaiting-permission', 'Review seats')
    seedOther(world, 'finished', 'awaiting-input', 'Old work', true)
    await startWithTree($)
    for (const surface of SURFACES) {
      const ui = await mountList($, surface)
      const text = textOf(await ui.drawn(), '\n')
      expect(text).toContain('2')
      const waiting = text.indexOf('kotowari')
      const own = text.indexOf('project')
      expect(waiting).toBeGreaterThan(-1)
      expect(own).toBeGreaterThan(waiting)
      expect(text).toContain('this session')
      expect(text).toContain('Review seats')
      expect(text).toContain('Leaf of Review seats')
      expect(text).not.toContain('finished')
      await ui.unmount()
    }
  })

  test('pressing a block shows that session read-only with a back control to the list', async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'kotowari', 'awaiting-permission', 'Review seats')
    await startWithTree($)
    const ui = await mountList($, 'terminal')
    const block = (await ui.findAll({ type: 'Button', text: /kotowari/ }))[0]
    if (block?.key === undefined) throw new Error('no block for kotowari')
    await ui.press({ key: block.key })
    const shown = textOf(await ui.drawn(), '\n')
    expect(shown).toContain('Purpose of Review seats.')
    const back = (await ui.findAll({ type: 'Button', text: dictionary('en').back }))[0]
    expect(back).toBeDefined()
    await ui.press({ key: back?.key ?? '' })
    expect(textOf(await ui.drawn(), '\n')).not.toContain('Purpose of Review seats.')
    await ui.unmount()
  })

  /** The Buttons drawn as the back control. */
  const backsOf = async (ui: Awaited<ReturnType<typeof mountList>>) => ui.findAll({ type: 'Button', text: dictionary('en').back })

  async function pressText(ui: Awaited<ReturnType<typeof mountList>>, text: RegExp) {
    const button = (await ui.findAll({ type: 'Button', text }))[0]
    if (button?.key === undefined) throw new Error(`no button showing ${text}`)
    await ui.press({ key: button.key })
  }

  test("another session's task details draw one back control, and it returns to that session's view", async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'kotowari', 'awaiting-permission', 'Review seats')
    await startWithTree($)
    const ui = await mountList($, 'terminal')
    await pressText(ui, /kotowari/)
    expect(await backsOf(ui)).toHaveLength(1)
    await pressText(ui, /Leaf of Review seats/)
    expect(textOf(await ui.drawn(), '\n')).not.toContain('Purpose of Review seats.')
    expect(await backsOf(ui)).toHaveLength(1)
    await ui.press({ key: (await backsOf(ui))[0]?.key ?? '' })
    expect(textOf(await ui.drawn(), '\n')).toContain('Purpose of Review seats.')
    expect(await backsOf(ui)).toHaveLength(1)
    await ui.unmount()
  })

  test("another session's tree list draws one back control, and it returns to that session's view", async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'kotowari', 'awaiting-permission', 'Review seats', false, ['Earlier work'])
    await startWithTree($)
    const ui = await mountList($, 'terminal')
    await pressText(ui, /kotowari/)
    await pressText(ui, /^2\/2$/)
    expect(textOf(await ui.drawn(), '\n')).toContain('Earlier work')
    expect(await backsOf(ui)).toHaveLength(1)
    await ui.press({ key: (await backsOf(ui))[0]?.key ?? '' })
    expect(textOf(await ui.drawn(), '\n')).toContain('Purpose of Review seats.')
    expect(await backsOf(ui)).toHaveLength(1)
    await ui.unmount()
  })

  test('inline, each session is one row', async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'kotowari', 'awaiting-permission', 'Review seats')
    seedOther(world, 'agentic', 'awaiting-input', 'Translation check')
    await startWithTree($)
    const ui = await mountList($, 'terminal', 'inline')
    const rows = (await ui.findAll({ type: 'Button', text: /kotowari|agentic|project/ })).filter(row => !/sessions?$/i.test(row.text))
    expect(rows).toHaveLength(3)
    expect(rows[0]?.text).toContain('kotowari')
    expect(rows[0]?.text).toContain('Leaf of Review seats')
    await ui.unmount()
  })
})

/** The cells a row of the pane spans: the body's 60 columns less the pane's padding of one cell each side. */
const ROW = 58
const LONG = 'トークンの有効期限が切れたときに利用者がログアウトされないようにする'

describe('all sessions, columns', () => {
  test('each block row ends its value at the right edge, bars start at one cell, and long text is cut', async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'kotowari', 'awaiting-permission', LONG)
    await startWithTree($)
    for (const surface of SURFACES) {
      const ui = await mountList($, surface)
      const drawn = await ui.drawn()
      const blocks = ['session:kotowari', `session:${world.sessionId()}`].map(key => {
        const head = parentOf(drawn, key)
        return { head: partsOf(head), rows: rowsAfterFirst(holderOf(drawn, head)) }
      })
      for (const { head, rows } of blocks) {
        expectTableRow(head, ROW)
        expect(head.right).toMatch(/now|ago/)
        for (const row of rows) expectTableRow(row, ROW)
        expect(rows[0]?.right).toMatch(/%$/)
      }
      expect(new Set(blocks.map(({ rows }) => rows[0]?.right.search(/[━─]/))).size).toBe(1)
      const long = blocks[0]?.rows ?? []
      expect(long[0]?.left.endsWith('…')).toBe(true)
      expect(long[1]?.left.endsWith('…')).toBe(true)
      await ui.unmount()
    }
  })

  test('inline, a row ends its percentage at the right edge and cuts a long title', async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'kotowari', 'awaiting-permission', LONG)
    await startWithTree($)
    const ui = await mountList($, 'terminal', 'inline')
    const row = partsOf(parentOf(await ui.drawn(), 'session:kotowari'))
    expectTableRow(row, ROW)
    expect(row.right).toMatch(/%$/)
    expect(row.left.endsWith('…')).toBe(true)
    expect(cellWidth(row.left)).toBeLessThanOrEqual(ROW)
    await ui.unmount()
  })
})

/** The rows of a block after its first, the one its Button sits in. */
function rowsAfterFirst(block: unknown): ReturnType<typeof partsOf>[] {
  return childrenOf(block)
    .filter(child => typeof child === 'object' && child !== null)
    .slice(1)
    .map(row => partsOf(row))
}
