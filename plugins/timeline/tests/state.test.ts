import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { parse } from '../hooks/model/stored'
import { PROJECT_DIR, installWorld } from './world'
import type { World } from './world'

let calls = 0

async function call($: Engine, tool: string, input: Record<string, unknown>) {
  const ran = await $.tool.run({ tool, tool_use_id: `s-${++calls}`, ...input } as never)
  if (ran.deny !== undefined) throw new Error(ran.deny)
}

async function started($: Engine, on: Parameters<typeof installWorld>[0]): Promise<World> {
  const world = installWorld(on)
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
  await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'A' }] })
  return world
}

function storedState(world: World): string | undefined {
  for (const [path, text] of world.files) if (path.endsWith('/session-a.json')) return parse(text)?.state
  return undefined
}

async function step($: Engine, turnId: string, index: number): Promise<void> {
  const stream = $.turn.step({ turnId, index, model: 'm', messageCount: 1 })
  let next = await stream.next()
  while (next.done !== true) next = await stream.next()
}

async function askPermission($: Engine, agentId?: string): Promise<void> {
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'make' }, ...(agentId === undefined ? {} : { agent_id: agentId }) })
}

describe('session state', () => {
  test('a permission dialog makes it awaiting permission; the call finishing makes it running; the turn ending, awaiting input', async ($, on) => {
    const world = await started($, on)
    await $.turn.start({ text: 'go', turnId: 't1' })
    expect(storedState(world)).toBe('running')
    await askPermission($)
    expect(storedState(world)).toBe('awaiting-permission')
    await $.classic.PostToolUse({ tool_name: 'Bash', tool_input: {}, tool_response: {}, tool_use_id: 'b1' })
    expect(storedState(world)).toBe('running')
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    expect(storedState(world)).toBe('awaiting-input')
  })

  test('a failed call, a refused call, the next request and the end of the turn each end awaiting permission', async ($, on) => {
    const world = await started($, on)
    await $.turn.start({ text: 'go', turnId: 't1' })
    await askPermission($)
    await $.classic.PostToolUseFailure({ tool_name: 'Bash', tool_input: {}, tool_use_id: 'b1', error: 'exit 1' })
    expect(storedState(world)).toBe('running')
    await askPermission($)
    await $.classic.PermissionDenied({ tool_name: 'Bash', tool_input: {}, tool_use_id: 'b2', reason: 'no' })
    expect(storedState(world)).toBe('running')
    await askPermission($)
    await step($, 't1', 1)
    expect(storedState(world)).toBe('running')
    await askPermission($)
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    expect(storedState(world)).toBe('awaiting-input')
  })

  test("a subagent's permission dialog stops the session too", async ($, on) => {
    const world = await started($, on)
    await $.turn.start({ text: 'go', turnId: 't1' })
    await askPermission($, 'agent-1')
    expect(storedState(world)).toBe('awaiting-permission')
  })

  test('the turn ending with the tree done makes it every task done', async ($, on) => {
    const world = await started($, on)
    await $.turn.start({ text: 'go', turnId: 't1' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', status: 'done', note: 'Finished' }] })
    expect(storedState(world)).toBe('running')
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    expect(storedState(world)).toBe('all-done')
  })

  test('a subagent turn starting does not make it running', async ($, on) => {
    const world = await started($, on)
    await $.turn.start({ text: 'sub', turnId: 'sub-1', agentId: 'agent-1' })
    expect(storedState(world)).toBe('awaiting-input')
    await $.turn.complete({ turnId: 'sub-1', reason: 'completed', agentId: 'agent-1' } as never)
    expect(storedState(world)).toBe('awaiting-input')
  })
})
