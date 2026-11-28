import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { parse, serialize } from '../hooks/model/stored'
import type { StoredFile } from '../hooks/model/stored'
import { parseReadResult, parseTasksResult } from '../hooks/model/tools'
import { CONFIG_DIR, PROJECT_DIR, installWorld } from './world'
import type { World } from './world'
import { PANE_ID, sessionFile } from '../hooks/model/places'

const TOOLS = ['mcp__timeline__tree', 'mcp__timeline__tasks', 'mcp__timeline__pull', 'mcp__timeline__read']

async function start($: Engine, isInteractive = true): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: isInteractive ? 'terminal' : null, isInteractive })
}

let calls = 0

async function call($: Engine, tool: string, input: Record<string, unknown> = {}, id = `call-${++calls}`) {
  return $.tool.run({ tool, tool_use_id: id, ...input } as never)
}

async function startTree($: Engine): Promise<void> {
  const ran = await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
  if (ran.deny !== undefined) throw new Error(ran.deny)
}

function fileOf(world: World, sessionId: string): { path: string; parsed: StoredFile | undefined } | undefined {
  for (const [path, text] of world.files) if (path.endsWith(`/${sessionId}.json`)) return { path, parsed: parse(text) }
  return undefined
}

async function readTree($: Engine) {
  const ran = await call($, 'mcp__timeline__read')
  return { ran, result: parseReadResult(String(ran.result ?? '')) }
}

describe('where the mod works', () => {
  test('with the variable unset, session start registers the four tools, none deferred', async ($, on) => {
    const world = installWorld(on)
    await start($)
    expect(world.registeredTools.map(tool => `mcp__timeline__${tool.name}`).sort()).toEqual([...TOOLS].sort())
    for (const tool of world.registeredTools) expect(tool.isDeferred).toBe(false)
  })

  test('a -p run still registers the tools', async ($, on) => {
    const world = installWorld(on)
    await start($, false)
    expect(world.registeredTools).toHaveLength(4)
  })

  test('in a child session no tool is registered and no file is written during a turn', async ($, on) => {
    const world = installWorld(on, { env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    await start($)
    await $.prompt.submit({ text: 'do it', wait: false, origin: { kind: 'composer' } } as never)
    await $.turn.start({ text: 'do it', turnId: 't1' })
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'T', description: 'D' })
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    await world.clock.advance(120_000)
    expect(world.registeredTools).toHaveLength(0)
    expect(world.writes).toHaveLength(0)
  })

  test('a tool offer that carries an agent id is answered not offered, for the list and for a call', async ($, on) => {
    installWorld(on)
    await start($)
    for (const tool of TOOLS) {
      for (const purpose of ['list', 'call'] as const) {
        const offer = await $.tool.offer({ tool, provider: { kind: 'plugin', name: 'timeline' } as never, for: purpose, agentId: 'agent-1' })
        expect(offer.isOffered).toBe(false)
      }
      const main = await $.tool.offer({ tool, provider: { kind: 'plugin', name: 'timeline' } as never, for: 'call' })
      expect(main.isOffered).toBe(true)
    }
  })
})

describe('tools through the engine', () => {
  test('a call a subagent makes anyway is refused', async ($, on) => {
    installWorld(on)
    await start($)
    for (const tool of TOOLS) {
      const ran = await $.tool.run({ tool, tool_use_id: `sub-${tool}`, agentId: 'agent-1', action: 'start', title: 'T', description: 'D' } as never)
      expect(ran.deny).toBeDefined()
    }
  })

  test('answering the same tasks call twice leaves one revision per changed task and the same result', async ($, on) => {
    installWorld(on)
    await start($)
    await startTree($)
    const batch = { tasks: [{ id: 'a', title: 'A' }] }
    const first = await call($, 'mcp__timeline__tasks', batch, 'same-id')
    const second = await call($, 'mcp__timeline__tasks', batch, 'same-id')
    expect(second.result).toEqual(first.result)
    const { result } = await readTree($)
    const read = await call($, 'mcp__timeline__read', { task: 'a' })
    expect(parseReadResult(String(read.result))?.task?.history).toHaveLength(1)
    expect(result?.tree?.tasks).toHaveLength(1)
    expect(parseTasksResult(String(first.result))?.summary?.total).toBe(1)
  })
})

describe('storage', () => {
  test('a resumed session reads the stored tree', async ($, on) => {
    const world = installWorld(on, { sessionId: 'resumed' })
    const tree = { id: 'tree-9', title: 'Stored goal', description: 'From before.', createdAt: 1, tasks: [] }
    const stored: StoredFile = {
      sessionId: 'resumed',
      trees: [tree],
      reports: [],
      failed: [],
      selected: 'tree-9',
      transcriptPath: null,
      transcriptSeen: false,
      cwd: PROJECT_DIR,
      lastPromptAt: null,
      state: 'running',
      lastWriteAt: world.clock.now() - 3_600_000,
      isEnded: true,
    }
    world.seed(sessionFile(CONFIG_DIR, 'resumed'), serialize(stored).text ?? '')
    await start($)
    await $.classic.SessionStart({ source: 'resume' })
    const { result } = await readTree($)
    expect(result?.tree?.title).toBe('Stored goal')
    const after = fileOf(world, 'resumed')?.parsed
    expect(after?.isEnded).toBe(false)
    expect(after?.state).toBe('awaiting-input')
  })

  test('after /clear the new session has no tree, the old file has the ended mark, and the new id has no file', async ($, on) => {
    const world = installWorld(on, { sessionId: 'before-clear' })
    await start($)
    await startTree($)
    await $.session.end({ reason: 'clear', sessionId: 'before-clear', resume: {} } as never)
    world.setSessionId('after-clear')
    await $.classic.SessionStart({ source: 'clear' })
    const { result } = await readTree($)
    expect(result?.tree).toBeNull()
    expect(fileOf(world, 'before-clear')?.parsed?.isEnded).toBe(true)
    expect(fileOf(world, 'after-clear')).toBeUndefined()
  })

  test('with a stored file that is not JSON, read errors and the bytes are unchanged', async ($, on) => {
    const world = installWorld(on, { sessionId: 'broken' })
    const path = sessionFile(CONFIG_DIR, 'broken')
    world.seed(path, '{"trees": [oops')
    await start($)
    const ran = await call($, 'mcp__timeline__read')
    expect(ran.deny).toBeDefined()
    const tree = await call($, 'mcp__timeline__tree', { action: 'start', title: 'T', description: 'D' })
    expect(tree.deny).toBeDefined()
    expect(world.read(path)).toBe('{"trees": [oops')
  })

  test('with a stored file whose existence check fails, a tree call is refused, the bytes are unchanged and the next prompt carries the notice', async ($, on) => {
    const world = installWorld(on, { sessionId: 'unchecked' })
    const path = sessionFile(CONFIG_DIR, 'unchecked')
    const stored: StoredFile = {
      sessionId: 'unchecked',
      trees: [{ id: 'tree-9', title: 'Stored goal', description: 'From before.', createdAt: 1, tasks: [] }],
      reports: [],
      failed: [],
      selected: 'tree-9',
      transcriptPath: null,
      transcriptSeen: false,
      cwd: PROJECT_DIR,
      lastPromptAt: null,
      state: 'awaiting-input',
      lastWriteAt: world.clock.now(),
      isEnded: true,
    }
    const bytes = serialize(stored).text ?? ''
    world.seed(path, bytes)
    world.refuseExists(path)
    await start($)
    const tree = await call($, 'mcp__timeline__tree', { action: 'start', title: 'T', description: 'D' })
    expect(tree.deny).toBeDefined()
    expect(world.read(path)).toBe(bytes)
    const submitted = await $.prompt.submit({ text: 'next please', wait: false, origin: { kind: 'composer' } } as never)
    expect(submitted.context ?? []).toHaveLength(1)
  })

  test('every path written is under the configuration directory, none under the working directory', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await startTree($)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'A' }] })
    await world.clock.advance(61_000)
    expect(world.writes.length).toBeGreaterThan(0)
    for (const path of world.writes) {
      expect(path.startsWith(`${CONFIG_DIR}/`)).toBe(true)
      expect(path.startsWith(PROJECT_DIR)).toBe(false)
    }
  })

  test('the file is created with the first tree, not before', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await world.clock.advance(61_000)
    expect(world.writes).toHaveLength(0)
    await startTree($)
    expect(fileOf(world, 'session-a')?.parsed?.trees).toHaveLength(1)
  })

  test('after session end the file has the ended mark; every 60 seconds a live file gets a new write time', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await startTree($)
    const first = fileOf(world, 'session-a')?.parsed?.lastWriteAt ?? 0
    await world.clock.advance(60_000)
    const second = fileOf(world, 'session-a')?.parsed?.lastWriteAt ?? 0
    expect(second).toBeGreaterThan(first)
    await $.session.end({ reason: 'prompt_input_exit', sessionId: 'session-a', resume: {} } as never)
    expect(fileOf(world, 'session-a')?.parsed?.isEnded).toBe(true)
  })

  test('the transcript path from a classic event is recorded, and whether it exists at each Stop', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await $.classic.SessionStart({ source: 'startup', transcript_path: '/config/projects/p/session-a.jsonl' })
    await startTree($)
    expect(fileOf(world, 'session-a')?.parsed).toMatchObject({ transcriptPath: '/config/projects/p/session-a.jsonl', transcriptSeen: false })
    await $.classic.Stop({ stop_hook_active: false })
    expect(fileOf(world, 'session-a')?.parsed?.transcriptSeen).toBe(false)
    world.seed('/config/projects/p/session-a.jsonl', '{}')
    await $.classic.Stop({ stop_hook_active: false })
    expect(fileOf(world, 'session-a')?.parsed?.transcriptSeen).toBe(true)
    world.remove('/config/projects/p/session-a.jsonl')
    await $.classic.Stop({ stop_hook_active: false })
    expect(fileOf(world, 'session-a')?.parsed?.transcriptSeen).toBe(true)
  })

  test('a main turn that ends interrupted, with no Stop, records that the transcript exists', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await $.classic.SessionStart({ source: 'startup', transcript_path: '/config/projects/p/session-a.jsonl' })
    await startTree($)
    await $.turn.start({ text: 'go', turnId: 't1' })
    world.seed('/config/projects/p/session-a.jsonl', '{}')
    await $.turn.complete({ turnId: 't1', reason: 'aborted' } as never)
    expect(fileOf(world, 'session-a')?.parsed?.transcriptSeen).toBe(true)
  })
})

/** Lets the hooks' pending engine calls run: real time passes, the mocked clock does not. */
async function settle(): Promise<void> {
  const { setTimeout } = globalThis as unknown as { setTimeout: (run: () => void, ms: number) => unknown }
  for (let i = 0; i < 20; i++) await new Promise<void>(resolve => setTimeout(resolve, 5))
}

function storedIds(world: World): string[] {
  return fileOf(world, 'session-a')?.parsed?.trees[0]?.tasks.map(task => task.id) ?? []
}

async function readIds($: Engine): Promise<string[]> {
  return (await readTree($)).result?.tree?.tasks.map(task => task.id) ?? []
}

describe('overlapping writes', () => {
  test('two overlapping tasks calls, the first one written last, both stay in the tree and the file', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await startTree($)
    const hold = world.holdNextWrite('/session-a.json')
    const first = call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'A' }] })
    const second = call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', title: 'B' }] })
    await settle()
    hold.release(false)
    expect((await first).deny).toBeUndefined()
    expect((await second).deny).toBeUndefined()
    expect((await readIds($)).sort()).toEqual(['a', 'b'])
    expect(storedIds(world).sort()).toEqual(['a', 'b'])
  })

  test('a failed write does not take back an overlapping call that succeeded', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await startTree($)
    const hold = world.holdNextWrite('/session-a.json')
    const first = call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'A' }] })
    const second = call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', title: 'B' }] })
    await settle()
    hold.release(true)
    expect((await first).deny).toBeDefined()
    expect((await second).deny).toBeUndefined()
    expect(await readIds($)).toEqual(['b'])
    expect(storedIds(world)).toEqual(['b'])
  })

  test('the 60-second write overlapping a tasks call does not drop the task from the file', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await startTree($)
    const hold = world.holdNextWrite('/session-a.json')
    await world.clock.advance(60_000)
    await settle()
    const ran = call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'A' }] })
    await settle()
    hold.release(false)
    expect((await ran).deny).toBeUndefined()
    await settle()
    expect(storedIds(world)).toEqual(['a'])
  })
})

describe('opening the pane', () => {
  test('creating the first tree opens the pane once with the setting on', async ($, on) => {
    const world = installWorld(on)
    await start($)
    await startTree($)
    await startTree($)
    expect(world.opened.map(open => open.id)).toEqual([PANE_ID])
  })

  test('with the setting off, creating the first tree opens no pane', { options: { openPaneAutomatically: false } }, async ($, on) => {
    const world = installWorld(on)
    await start($)
    await startTree($)
    expect(world.opened).toHaveLength(0)
  })

  test('a session resumed with a stored tree opens the pane', async ($, on) => {
    const world = installWorld(on, { sessionId: 'resumed' })
    const stored: StoredFile = {
      sessionId: 'resumed',
      trees: [{ id: 'tree-9', title: 'Stored', description: 'D', createdAt: 1, tasks: [] }],
      reports: [],
      failed: [],
      selected: 'tree-9',
      transcriptPath: null,
      transcriptSeen: false,
      cwd: PROJECT_DIR,
      lastPromptAt: null,
      state: 'awaiting-input',
      lastWriteAt: world.clock.now(),
      isEnded: true,
    }
    world.seed(sessionFile(CONFIG_DIR, 'resumed'), serialize(stored).text ?? '')
    await start($)
    expect(world.opened).toHaveLength(1)
  })
})
