// The engine beneath the mod, for tests: what a session, its file system and
// its host answer. Every kit test of a bound session installs it on its `on`.
import { mock } from 'claude-code/testing'
import type { MockClock } from 'claude-code/testing'
import type { ModelCompleteInput, ModelCompleteResult, On, PermissionRequestDecision } from 'claude-code'

export const CONFIG_DIR = '/config'
export const PROJECT_DIR = '/work/project'

export type ToolUseReply = { name: string; input?: unknown }

/** How the engine answers a model call: a result, or `{ deny }`, which rejects the call as a refused model does. */
export type ModelAnswer = ModelCompleteResult | { deny: string }

/** What a model call costs in the tests: nothing. */
export const NO_USAGE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

/** An answered model call with this text. */
export const answered = (text: string): ModelCompleteResult => ({ isAnswered: true, text, usage: NO_USAGE })

/** A summary the model could answer with: one progress sentence naming what it was asked about. */
export const SUMMARY_TEXT = JSON.stringify({ headline: 'Worked on the tasks', progress: ['Worked on the tasks.'], uncertainties: [], userActions: [] })

export type World = {
  clock: MockClock
  /** Path to text, as the in-memory file system holds it. */
  files: Map<string, string>
  seed: (path: string, text: string, mtimeMs?: number) => void
  read: (path: string) => string | undefined
  remove: (path: string) => void
  /** Makes the existence check of `path` fail, as a refused directory makes it. */
  refuseExists: (path: string) => void
  /** Paths in the order they were written. */
  writes: string[]
  /**
   * Holds the next write of a path ending in `suffix` until `release` is
   * called; released with `fail`, the write is refused.
   */
  holdNextWrite: (suffix: string) => { release: (fail: boolean) => void }
  setSessionId: (id: string) => void
  sessionId: () => string
  setMachine: (sysname: string) => void
  processRuns: (readonly string[])[]
  registeredTools: { name: string; isDeferred?: unknown; description: string; inputSchema: Record<string, unknown> }[]
  registeredCommands: string[]
  /** Each registered command's description, by name. */
  commandDescriptions: Map<string, string>
  opened: { id: string; title?: string }[]
  /** Texts of the prompts that reached the engine. */
  submitted: string[]
  /** What a permission hook beneath the mod answers each request with (none: the dialog opens). */
  decidePermissions: (decision: PermissionRequestDecision | undefined) => void
  /** Tool uses the next `turn.step` response carries (none: a final answer). */
  respondWith: (toolUses: readonly ToolUseReply[]) => void
  /** Every `$.model.complete` request that reached the engine, in order. */
  modelCalls: ModelCompleteInput[]
  /** How the engine answers each model call from now on (default: a valid summary at once). */
  answerModel: (answer: (input: ModelCompleteInput) => ModelAnswer | Promise<ModelAnswer>) => void
}

export type WorldOptions = {
  sessionId?: string
  env?: Record<string, string>
  now?: number
}

function parentOf(path: string): string {
  const cut = path.lastIndexOf('/')
  return cut <= 0 ? '/' : path.slice(0, cut)
}

export function installWorld(on: On, options: WorldOptions = {}): World {
  const clock = mock.clock(on, { now: options.now ?? 1_700_000_000_000 })
  mock.env(on, { CLAUDE_CONFIG_DIR: CONFIG_DIR, HOME: '/home/someone', ...(options.env ?? {}) })
  const files = new Map<string, string>()
  const mtimes = new Map<string, number>()
  const writes: string[] = []
  const unchecked = new Set<string>()
  let sessionId = options.sessionId ?? 'session-a'
  let sysname = 'Linux'
  let toolUses: readonly ToolUseReply[] = []
  let permissionDecision: PermissionRequestDecision | undefined
  let held: { suffix: string; released: Promise<boolean> } | undefined
  let modelAnswer: (input: ModelCompleteInput) => ModelAnswer | Promise<ModelAnswer> = () => answered(SUMMARY_TEXT)
  const world: World = {
    clock,
    files,
    seed: (path, text, mtimeMs) => {
      files.set(path, text)
      mtimes.set(path, mtimeMs ?? clock.now())
    },
    read: path => files.get(path),
    remove: path => {
      files.delete(path)
      mtimes.delete(path)
    },
    refuseExists: path => {
      unchecked.add(path)
    },
    writes,
    holdNextWrite: suffix => {
      let release: (fail: boolean) => void = () => undefined
      const released = new Promise<boolean>(resolve => {
        release = resolve
      })
      held = { suffix, released }
      return { release }
    },
    setSessionId: id => {
      sessionId = id
    },
    sessionId: () => sessionId,
    setMachine: name => {
      sysname = name
    },
    processRuns: [],
    registeredTools: [],
    registeredCommands: [],
    commandDescriptions: new Map(),
    opened: [],
    submitted: [],
    decidePermissions: decision => {
      permissionDecision = decision
    },
    respondWith: uses => {
      toolUses = uses
    },
    modelCalls: [],
    answerModel: answer => {
      modelAnswer = answer
    },
  }

  on('model.complete', async (_, e) => {
    world.modelCalls.push(e)
    const answer = await modelAnswer(e)
    return 'deny' in answer ? answer : { value: answer }
  })

  on('fs.read', (_, e) => {
    const text = files.get(e.path)
    return text === undefined ? { deny: `${e.path} failed: ENOENT` } : { value: text }
  })
  on('fs.write', async (_, e) => {
    if (held !== undefined && e.path.endsWith(held.suffix)) {
      const { released } = held
      held = undefined
      if (await released) return { deny: `${e.path} failed: EIO` }
    }
    files.set(e.path, e.text)
    mtimes.set(e.path, clock.now())
    writes.push(e.path)
    return { value: undefined }
  })
  on('fs.exists', (_, e) =>
    unchecked.has(e.path)
      ? { deny: `${e.path} failed: EACCES` }
      : { value: files.has(e.path) || [...files.keys()].some(path => path.startsWith(`${e.path}/`)) },
  )
  on('fs.list', (_, e) => {
    const dir = (e.path ?? PROJECT_DIR).replace(/\/$/, '')
    const isDir = [...files.keys()].some(path => path.startsWith(`${dir}/`))
    if (!isDir) return { deny: `${dir} failed: ENOENT` }
    const names = new Map<string, 'file' | 'dir'>()
    for (const path of files.keys()) {
      if (!path.startsWith(`${dir}/`)) continue
      const rest = path.slice(dir.length + 1)
      const name = rest.split('/')[0] ?? rest
      names.set(name, rest.includes('/') ? 'dir' : 'file')
    }
    return {
      value: [...names].map(([name, kind]) => ({
        name,
        kind,
        size: kind === 'file' ? (files.get(`${dir}/${name}`)?.length ?? 0) : 0,
        mtimeMs: kind === 'file' ? (mtimes.get(`${dir}/${name}`) ?? 0) : 0,
        isLink: false,
      })),
    }
  })
  on('fs.stat', (_, e) => {
    if (files.has(e.path)) {
      return {
        value: {
          kind: 'file' as const,
          size: files.get(e.path)?.length ?? 0,
          mtimeMs: mtimes.get(e.path) ?? 0,
          isLink: false,
        },
      }
    }
    if ([...files.keys()].some(path => parentOf(path).startsWith(e.path))) {
      return { value: { kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false } }
    }
    return { deny: `${e.path} failed: ENOENT` }
  })
  on('session.id', () => ({ value: sessionId }))
  on('session.cwd', () => ({ value: PROJECT_DIR }))
  on('session.machine', () => ({
    value: { sysname, release: '1', machine: 'x86_64', packageManagers: [], runtimes: [] },
  }))
  on('process.run', (_, e) => {
    world.processRuns.push([...e.argv])
    return {
      value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    }
  })
  on('tool.register', (_, e) => {
    world.registeredTools = [...world.registeredTools.filter(tool => tool.name !== e.name), e]
    return { value: { tool: `mcp__timeline__${e.name}` } }
  })
  on('command.register', (_, e) => {
    world.registeredCommands = [...world.registeredCommands.filter(name => name !== e.name), e.name]
    world.commandDescriptions.set(e.name, e.description)
    return { value: { command: e.name } }
  })
  on('ui.open', (_, e) => {
    world.opened.push({ id: e.id, title: e.title })
    return { value: { isPlaced: true } }
  })

  // Event bottoms: what the engine itself answers.
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('classic.SessionStart', () => ({}))
  on('classic.UserPromptSubmit', () => ({}))
  on('classic.Stop', () => ({}))
  on('classic.PermissionRequest', () => (permissionDecision === undefined ? {} : { decision: permissionDecision }))
  on('classic.PermissionDenied', () => ({}))
  on('classic.PostToolUse', () => ({}))
  on('classic.PostToolUseFailure', () => ({}))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'You are Claude Code.', scope: 'shared' as const }] }))
  on('prompt.submit', (_, e) => {
    world.submitted.push(e.text)
    return { text: e.text, ...(e.context === undefined ? {} : { context: e.context }) }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* (_, e) {
    const uses = toolUses
    for (const [index, use] of uses.entries()) {
      yield { kind: 'tool' as const, index, id: `tu-step-${e.index}-${index}`, name: use.name }
    }
    return {
      turnId: e.turnId,
      index: e.index,
      answer: uses.length === 0 ? 'done' : '',
      toolUses: uses.map(use => ({ name: use.name, input: use.input ?? {} })),
      stopReason: uses.length === 0 ? ('end_turn' as const) : ('tool_use' as const),
      usage: null,
    }
  })
  on('tool.offer', () => ({ isOffered: true }))
  on('tool.run', () => ({ result: 'ran' }))
  return world
}
