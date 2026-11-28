import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { emptyModel, runTasks, runTree } from '../hooks/model/tools'
import { childrenOf, expectTableRow, partsOf, rowsOf, textOf } from './drawing'
import { PROJECT_DIR, installWorld } from './world'

const SURFACES = ['terminal', 'desktop'] as const

async function started($: Engine): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__timeline__tree', action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' } as never)
}

async function tasksCall($: Engine, tasks: unknown[]) {
  const ran = await $.tool.call({ tool: 'mcp__timeline__tasks', tasks } as never)
  if (ran.deny !== undefined) throw new Error(ran.deny)
  return ran.result
}

function toolUse(output: unknown, overrides: Record<string, unknown> = {}) {
  return {
    tool_use_id: 'card-1',
    tool: 'mcp__timeline__tasks',
    input: {},
    isRunning: false,
    isErrored: false,
    isInterrupted: false,
    output,
    ...overrides,
  }
}

async function mountCard($: Engine, surface: (typeof SURFACES)[number], props: ReturnType<typeof toolUse>) {
  return $.ui.mount({ plugin: 'timeline', surface, component: 'ToolUse', props: props as never, requestId: 'card-1', viewport: { columns: 80, rows: 40 } as never })
}

const LONG = 'トークンの有効期限が切れたときに利用者がログアウトされないようにする'

describe('card', () => {
  test('each row ends its value at the right edge and cuts long text with an ellipsis', async ($, on) => {
    installWorld(on)
    await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
    await $.tool.call({ tool: 'mcp__timeline__tree', action: 'start', title: LONG, description: 'Stop logouts.' } as never)
    await tasksCall($, [{ id: 'a', title: 'Refresh API', status: 'active' }])
    const output = await tasksCall($, [
      { id: 'a', status: 'done', note: '12 tests pass' },
      { id: 'b', title: LONG, done: [2, 3], note: 'Cap at 3 retries' },
    ])
    for (const surface of SURFACES) {
      const ui = await mountCard($, surface, toolUse(output))
      const rows = childrenOf(await ui.drawn())
        .filter(child => typeof child === 'object' && child !== null)
        .map(row => partsOf(row))
      // At 80 columns the card is 72 cells wide.
      for (const row of [rows[0], rows[2], rows[3]]) expectTableRow(row ?? partsOf(undefined), 72)
      expect(rows[0]?.left.endsWith('…')).toBe(true)
      expect(rows[0]?.right).toMatch(/%$/)
      expect(rows[2]?.right).toBe('done')
      expect(rows[3]?.left.endsWith('…')).toBe(true)
      expect(rows[3]?.right).toBe('2/3')
      await ui.unmount()
    }
  })

  test('a summary listing two of two changed draws the title row, the bar and two task rows', async ($, on) => {
    installWorld(on)
    await started($)
    await tasksCall($, [{ id: 'g', title: 'Group' }, { id: 'a', title: 'Refresh API', parent: 'g', status: 'active' }])
    const output = await tasksCall($, [
      { id: 'a', status: 'done', note: '12 tests pass' },
      { id: 'b', title: 'Retry on expiry', parent: 'g', done: [2, 3] },
    ])
    for (const surface of SURFACES) {
      const ui = await mountCard($, surface, toolUse(output))
      const rows = rowsOf(await ui.drawn())
      expect(rows).toHaveLength(4)
      expect(rows[0]).toContain('Auth overhaul')
      expect(rows[2]).toContain('✓ Refresh API')
      expect(rows[2]).toContain('12 tests pass')
      expect(rows[2]).toContain('done')
      expect(rows[2]).not.toContain('1/1')
      expect(rows[3]).toContain('Retry on expiry')
      expect(rows[3]).toContain('2/3')
      await ui.unmount()
    }
  })

  test('a task row shows the label for done, blocked and paused, and otherwise its done figures or nothing', async ($, on) => {
    installWorld(on)
    await started($)
    const output = await tasksCall($, [
      { id: 'a', title: 'Waiting', status: 'blocked', note: 'On infra' },
      { id: 'b', title: 'Resting', status: 'paused', note: 'Later' },
      { id: 'c', title: 'Planned' },
      { id: 'd', title: 'Running', status: 'active' },
      { id: 'e', title: 'Counted', status: 'active', done: [1, 4] },
    ])
    for (const surface of SURFACES) {
      const ui = await mountCard($, surface, toolUse(output))
      const rows = childrenOf(await ui.drawn())
        .filter(child => typeof child === 'object' && child !== null)
        .map(row => partsOf(row))
      expect(rows.slice(2).map(row => row.right)).toEqual(['blocked', 'paused', '', '', '1/4'])
      await ui.unmount()
    }
  })

  test('a batch on a tree that was and stays done draws one percentage', async ($, on) => {
    installWorld(on)
    await started($)
    await tasksCall($, [{ id: 'a', title: 'Refresh API', status: 'done' }])
    const output = await tasksCall($, [{ id: 'a', title: 'Refresh the API' }])
    const ui = await mountCard($, 'terminal', toolUse(output))
    const rows = rowsOf(await ui.drawn())
    expect(rows[0]?.match(/\d+%/g)).toEqual(['100%'])
    await ui.unmount()
  })

  test('a summary listing six of eight draws a seventh task row saying two more', async ($, on) => {
    installWorld(on)
    await started($)
    const output = await tasksCall($, Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, title: `Task ${i}` })))
    for (const surface of SURFACES) {
      const ui = await mountCard($, surface, toolUse(output))
      const rows = rowsOf(await ui.drawn())
      expect(rows).toHaveLength(9)
      expect(rows[8]).toContain('2')
      await ui.unmount()
    }
  })

  test('the expanded view, a failed call and a call without a summary keep the engine row', async ($, on) => {
    installWorld(on)
    await started($)
    await tasksCall($, [{ id: 'a', title: 'A' }])
    const changed = await tasksCall($, [{ id: 'a', status: 'active' , note: 'Begun'}])
    const unchanged = await tasksCall($, [{ id: 'a', note: 'Begun' }])
    for (const surface of SURFACES) {
      for (const props of [toolUse(changed, { isExpanded: true }), toolUse('Task "x": bad', { isErrored: true }), toolUse(unchanged)]) {
        const ui = await mountCard($, surface, props)
        expect(await ui.keepsBeneath()).toBe(true)
        expect(textOf(await ui.drawn())).not.toContain('━')
        await ui.unmount()
      }
    }
  })

  test('in a child session the card draws nothing', async ($, on) => {
    installWorld(on, { env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
    const tree = runTree(emptyModel, { action: 'start', title: 'T', description: 'D' }, 0, () => 'tree-1').model ?? emptyModel
    const output = runTasks(tree, { tasks: [{ id: 'a', title: 'A' }] }, 1).text
    for (const surface of SURFACES) {
      const ui = await mountCard($, surface, toolUse(output))
      expect(await ui.keepsBeneath()).toBe(true)
      await ui.unmount()
    }
  })
})
