// Making reports in a session: when the mod calls the model, with what, and what it keeps.
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { parse, serialize } from '../hooks/model/stored'
import type { StoredFile } from '../hooks/model/stored'
import { applyBatch } from '../hooks/model/tasks'
import type { Tree } from '../hooks/model/tasks'
import { CONFIG_DIR, PROJECT_DIR, SUMMARY_TEXT, answered, installWorld } from './world'
import type { World } from './world'
import { sessionFile } from '../hooks/model/places'

const at = (hours: number, minutes: number, seconds = 0) => new Date(2026, 10, 29, hours, minutes, seconds).getTime()
const MINUTE = 60_000

let calls = 0

async function call($: Engine, tool: string, input: Record<string, unknown> = {}) {
  const ran = await $.tool.run({ tool, tool_use_id: `m-${++calls}`, ...input } as never)
  if (ran.deny !== undefined) throw new Error(ran.deny)
  return ran
}

async function start($: Engine): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
}

/** Moves the clock to a time; every timer due on the way fires, in order. */
async function goTo(world: World, time: number): Promise<void> {
  await world.clock.set(time)
}

/** At 10:05, a tree and three task changes: one task created, started and done. */
async function threeChanges($: Engine, world: World): Promise<void> {
  await goTo(world, at(10, 5))
  await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', title: 'Refresh API' }] })
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', status: 'active', note: 'Begun' }] })
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'a', status: 'done', note: '224 tests pass' }] })
}

function storedOf(world: World, sessionId = 'session-a'): StoredFile | undefined {
  const text = world.read(sessionFile(CONFIG_DIR, sessionId))
  return text === undefined ? undefined : parse(text)
}

describe('when reports are made', () => {
  test('three changes at 10:05 and none until 10:40: a 15-minute report at 10:16, no call for 10:15–10:30, a 1-hour report at 11:01', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 16))
    expect(world.modelCalls).toHaveLength(1)
    expect(storedOf(world)?.reports.map(report => [report.level, report.start, report.end, report.changes])).toEqual([['quarter', at(10, 0), at(10, 15), 3]])
    await goTo(world, at(10, 40))
    expect(world.modelCalls).toHaveLength(1)
    await goTo(world, at(11, 1))
    expect(world.modelCalls).toHaveLength(1)
    const hour = storedOf(world)?.reports.find(report => report.level === 'hour')
    expect(hour).toMatchObject({ start: at(10, 0), end: at(11, 0), parts: [at(10, 0)], summary: JSON.parse(SUMMARY_TEXT) })
  })

  test('the request names the reportModel setting and sends the changes, not the tree description', { options: { reportModel: 'claude-sonnet-5' } }, async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 16))
    expect(world.modelCalls[0]?.model).toBe('claude-sonnet-5')
    expect(world.modelCalls[0]?.prompt).toContain('224 tests pass')
    expect(world.modelCalls[0]?.prompt).not.toContain('Stop logouts.')
  })

  test('the default model is haiku', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 16))
    expect(world.modelCalls[0]?.model).toBe('haiku')
  })

  test('a blank reportModel counts as haiku', { options: { reportModel: '  ' } }, async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 16))
    expect(world.modelCalls[0]?.model).toBe('haiku')
  })

  test('with reports off, a session with task changes makes no model call', { options: { reports: false } }, async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(11, 5))
    expect(world.modelCalls).toHaveLength(0)
    expect(storedOf(world)?.reports).toEqual([])
  })

  test('a child session makes no model call', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0), env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    await start($)
    await goTo(world, at(10, 5))
    await $.tool.run({ tool: 'mcp__timeline__tree', tool_use_id: 'child-1', action: 'start', title: 'T', description: 'D' } as never)
    await goTo(world, at(11, 5))
    expect(world.modelCalls).toHaveLength(0)
  })

  test('an hour with two 15-minute reports is one call over their summaries', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 20))
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'b', title: 'Docs', status: 'active', note: 'Writing' }] })
    await goTo(world, at(11, 1))
    expect(world.modelCalls).toHaveLength(3)
    expect(world.modelCalls[2]?.prompt).toContain('15-minute reports from 10:00 to 11:00')
    expect(world.modelCalls[2]?.prompt).toContain('"headline":"Worked on the tasks"')
    expect(storedOf(world)?.reports.find(report => report.level === 'hour')?.parts).toEqual([at(10, 0), at(10, 15)])
  })

  test('a report records when it was made', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 16))
    const made = storedOf(world)?.reports[0]?.madeAt ?? 0
    expect(made).toBeGreaterThanOrEqual(at(10, 15))
    expect(made).toBeLessThanOrEqual(at(10, 16))
  })
})

describe('failures', () => {
  test('an answer that is not a summary is tried once more at the next check; after a second the period is marked failed and not tried again', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    world.answerModel(() => answered('Sorry, I cannot.'))
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 15, 1))
    await world.clock.settle()
    expect(world.modelCalls).toHaveLength(1)
    await goTo(world, at(10, 17))
    expect(world.modelCalls).toHaveLength(2)
    expect(storedOf(world)?.failed).toEqual([{ level: 'quarter', start: at(10, 0), end: at(10, 15) }])
    await goTo(world, at(11, 5))
    expect(world.modelCalls).toHaveLength(2)
    expect(storedOf(world)?.reports).toEqual([])
  })

  test('an answer without a headline is not a summary: tried twice, then the period is marked failed', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    world.answerModel(() => answered(JSON.stringify({ progress: ['Worked on the tasks.'], uncertainties: [], userActions: [] })))
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 20))
    expect(world.modelCalls).toHaveLength(2)
    expect(storedOf(world)?.reports).toEqual([])
    expect(storedOf(world)?.failed).toHaveLength(1)
  })

  test('a call the engine rejects, as for a model name it refuses, counts as a failure', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    world.answerModel(() => ({ deny: 'model not allowed' }))
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 20))
    expect(world.modelCalls).toHaveLength(2)
    expect(storedOf(world)?.failed).toHaveLength(1)
  })

  test('a call that is not answered counts as a failure, and a later answer succeeds', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    let count = 0
    world.answerModel(() => (++count === 1 ? { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } : answered(SUMMARY_TEXT)))
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 20))
    expect(world.modelCalls).toHaveLength(2)
    expect(storedOf(world)?.reports).toHaveLength(1)
    expect(storedOf(world)?.failed).toEqual([])
  })
})

describe('one call at a time', () => {
  test('a slow answer across several checks is still one call for its period', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    world.answerModel(async () => {
      await gate
      return answered(SUMMARY_TEXT)
    })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 18))
    expect(world.modelCalls).toHaveLength(1)
    release()
    await goTo(world, at(10, 19))
    expect(world.modelCalls).toHaveLength(1)
    expect(storedOf(world)?.reports).toHaveLength(1)
  })

  test('an answer that arrives after another session is bound is not kept in that session', async ($, on) => {
    const world = installWorld(on, { now: at(10, 0) })
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    world.answerModel(async () => {
      await gate
      return answered(SUMMARY_TEXT)
    })
    await start($)
    await threeChanges($, world)
    await goTo(world, at(10, 16))
    expect(world.modelCalls).toHaveLength(1)
    world.setSessionId('session-b')
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Other', description: 'D' })
    release()
    await world.clock.settle()
    expect(storedOf(world, 'session-b')?.reports).toEqual([])
  })
})

describe('catching up', () => {
  function treeAcross(periods: number): Tree {
    let tree: Tree = { id: 'tree-9', title: 'Stored goal', description: 'From before.', createdAt: at(6, 0), tasks: [] }
    for (let index = 0; index < periods; index++) {
      const result = applyBatch(tree, [{ id: `t${index}`, title: `Task ${index}` }], at(6, 0) + index * 15 * MINUTE + MINUTE)
      if (result.tree === undefined) throw new Error(result.error)
      tree = result.tree
    }
    return tree
  }

  test('a resumed session reports the newest eight periods that ended while it was away, and no older one', async ($, on) => {
    const world = installWorld(on, { sessionId: 'resumed', now: at(12, 0) })
    const stored: StoredFile = {
      sessionId: 'resumed',
      trees: [treeAcross(10)],
      reports: [],
      failed: [],
      selected: 'tree-9',
      transcriptPath: null,
      transcriptSeen: false,
      cwd: PROJECT_DIR,
      lastPromptAt: null,
      state: 'awaiting-input',
      lastWriteAt: at(9, 0),
      isEnded: true,
    }
    world.seed(sessionFile(CONFIG_DIR, 'resumed'), serialize(stored).text ?? '')
    await start($)
    await goTo(world, at(12, 1))
    const quarters = storedOf(world, 'resumed')?.reports.filter(report => report.level === 'quarter') ?? []
    expect(quarters.map(report => report.start).sort((a, b) => a - b)).toEqual(Array.from({ length: 8 }, (_, index) => at(6, 30) + index * 15 * MINUTE))
    await goTo(world, at(12, 30))
    expect(storedOf(world, 'resumed')?.reports.filter(report => report.level === 'quarter')).toHaveLength(8)
  })
})
