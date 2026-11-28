import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { serialize } from '../hooks/model/stored'
import type { StoredFile } from '../hooks/model/stored'
import { cellWidth } from '../hooks/view/cells'
import { dictionary } from '../hooks/view/look'
import { expectTableRow, partsOf, textOf } from './drawing'
import { CONFIG_DIR, PROJECT_DIR, installWorld } from './world'
import type { World } from './world'
import { sessionFile } from '../hooks/model/places'

const SURFACES = ['terminal', 'desktop'] as const

const BAR_PROPS = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 1,
  bodyColumns: 140,
  scroll: { offset: 0, bodyRows: 1 },
  view: {},
}

let calls = 0

async function call($: Engine, tool: string, input: Record<string, unknown>) {
  const ran = await $.tool.run({ tool, tool_use_id: `b-${++calls}`, ...input } as never)
  if (ran.deny !== undefined) throw new Error(ran.deny)
}

async function start($: Engine): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
}

async function withTree($: Engine): Promise<void> {
  await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', title: 'Retry on expiry', done: [1, 3] }, { id: 'key', title: 'Issue key' }] })
}

async function barText($: Engine, surface: (typeof SURFACES)[number]): Promise<string> {
  const ui = await $.ui.mount({ plugin: 'timeline', surface, component: 'AbovePrompt', props: BAR_PROPS })
  const text = textOf(await ui.drawn())
  await ui.unmount()
  return text
}

function seedOther(world: World, sessionId: string, state: StoredFile['state']): void {
  const file: StoredFile = {
    sessionId,
    trees: [{ id: 't', title: 'Other goal', description: 'D', createdAt: 0, tasks: [] }],
    selected: 't',
    transcriptPath: null,
    transcriptSeen: false,
    cwd: `/work/${sessionId}`,
    lastPromptAt: null,
    state,
    lastWriteAt: world.clock.now(),
    isEnded: false,
  }
  world.seed(sessionFile(CONFIG_DIR, sessionId), serialize(file).text ?? '')
}

describe('bar', () => {
  test('with another live session awaiting permission, the bar shows others with ? 1', async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'other', 'awaiting-permission')
    await start($)
    await withTree($)
    for (const surface of SURFACES) {
      const text = await barText($, surface)
      expect(text).toContain('others')
      expect(text).toContain('? 1')
    }
  })

  test('with no other session awaiting permission or input, the bar has no others part', async ($, on) => {
    const world = installWorld(on)
    seedOther(world, 'busy', 'running')
    await start($)
    await withTree($)
    for (const surface of SURFACES) expect(await barText($, surface)).not.toContain('others')
  })

  test('the left part names the first active leaf with its done, then the tree title; the right part ends with the percentage', async ($, on) => {
    installWorld(on)
    await start($)
    await withTree($)
    for (const surface of SURFACES) {
      const text = await barText($, surface)
      expect(text).toContain('▶')
      expect(text).toContain('Retry on expiry')
      expect(text).toContain('1/3')
      expect(text).toContain('Auth overhaul')
      expect(text).toMatch(/16%$/)
    }
  })

  test('with more leaves active, the left part says how many more, with no · between its parts', async ($, on) => {
    installWorld(on)
    await start($)
    await withTree($)
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'retry', status: 'active', note: 'Begun' },
        { id: 'key', status: 'active', note: 'Begun' },
        { id: 'docs', title: 'Write docs', status: 'active' },
      ],
    })
    for (const surface of SURFACES) {
      const text = await barText($, surface)
      const more = text.indexOf(dictionary('en').more(2))
      expect(more).toBeGreaterThan(text.indexOf('Retry on expiry'))
      expect(text.indexOf('Auth overhaul')).toBeGreaterThan(more)
      expect(text).not.toContain('·')
    }
  })

  test('on a narrow row the left part is cut with an ellipsis and the right part is kept whole', async ($, on) => {
    installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'トークンの有効期限が切れたときに利用者がログアウトされないようにする', description: 'Stop logouts.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', title: 'Retry on expiry with a backoff that doubles each time', done: [1, 3] }, { id: 'key', title: 'Issue key' }] })
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ plugin: 'timeline', surface, component: 'AbovePrompt', props: { ...BAR_PROPS, bodyColumns: 80 } })
      const row = partsOf(await ui.drawn())
      expectTableRow(row, 80)
      expect(row.left.endsWith('…')).toBe(true)
      expect(row.right).toMatch(/[━─]+ +16%$/)
      expect(cellWidth(row.left) + cellWidth(row.right)).toBeLessThan(80)
      await ui.unmount()
    }
  })

  test('at every width only the titles are cut: the done figures and how many more stay whole', async ($, on) => {
    installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'トークンの有効期限が切れたときに利用者がログアウトされないようにする', description: 'Stop logouts.' })
    await call($, 'mcp__timeline__tasks', {
      tasks: [
        { id: 'retry', title: 'Retry on expiry with a backoff that doubles each time', status: 'active', done: [1, 3] },
        { id: 'key', title: 'Issue key', status: 'active' },
        { id: 'docs', title: 'Write docs', status: 'active' },
      ],
    })
    const more = dictionary('en').more(2)
    for (const surface of SURFACES) {
      for (let columns = 50; columns <= 140; columns++) {
        const ui = await $.ui.mount({ plugin: 'timeline', surface, component: 'AbovePrompt', props: { ...BAR_PROPS, bodyColumns: columns } })
        const row = partsOf(await ui.drawn())
        expectTableRow(row, columns)
        expect(row.left).toContain(' 1/3 ')
        expect(row.left).toContain(more)
        expect(row.left.indexOf(more)).toBeGreaterThan(row.left.indexOf(' 1/3 '))
        await ui.unmount()
      }
    }
  })

  test('two leaf updates during a turn show two new changes, and after the next prompt none', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await withTree($)
    await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
    await world.clock.advance(1_000)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', done: [2, 3], note: 'Cap at 3' }] })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'key', status: 'blocked', note: 'Waiting for infra' }] })
    for (const surface of SURFACES) {
      const text = await barText($, surface)
      expect(text).toContain('● new 2')
      expect(text).toContain('! blocked 1')
    }
    await world.clock.advance(1_000)
    await $.prompt.submit({ text: 'and now', wait: false, origin: { kind: 'composer' } } as never)
    for (const surface of SURFACES) expect(await barText($, surface)).not.toContain('●')
  })

  test('a session without a tree draws nothing of the mod', async ($, on) => {
    installWorld(on)
    await start($)
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ plugin: 'timeline', surface, component: 'AbovePrompt', props: BAR_PROPS })
      expect(await ui.keepsBeneath()).toBe(true)
      expect(textOf(await ui.drawn())).toBe('')
      await ui.unmount()
    }
  })

  test('in a child session the bar draws nothing', async ($, on) => {
    installWorld(on, { env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    await start($)
    await $.tool.run({ tool: 'mcp__timeline__tree', tool_use_id: 'child-1', action: 'start', title: 'T', description: 'D' } as never)
    for (const surface of SURFACES) expect(await barText($, surface)).toBe('')
  })

  test('a session whose storage is unavailable draws one line saying so', async ($, on) => {
    const world = installWorld(on, { sessionId: 'broken' })
    world.seed(sessionFile(CONFIG_DIR, 'broken'), 'not json')
    await start($)
    for (const surface of SURFACES) expect(await barText($, surface)).not.toBe('')
  })
})
