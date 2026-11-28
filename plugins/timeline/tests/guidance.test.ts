import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { CONFIG_DIR, PROJECT_DIR, installWorld } from './world'
import { sessionFile } from '../hooks/model/places'
import { finishedTreesText, noTreeText } from '../hooks/model/guidance'

async function start($: Engine): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
}

let calls = 0

async function call($: Engine, tool: string, input: Record<string, unknown> = {}) {
  const ran = await $.tool.run({ tool, tool_use_id: `g-${++calls}`, ...input } as never)
  if (ran.deny !== undefined) throw new Error(ran.deny)
  return ran
}

async function compose($: Engine) {
  return $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [] })
}

async function submit($: Engine, text = 'next please') {
  return $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
}

async function step($: Engine, turnId: string, index: number, agentId?: string): Promise<void> {
  const stream = $.turn.step({ turnId, index, model: 'm', messageCount: 1, ...(agentId === undefined ? {} : { agentId }) })
  let next = await stream.next()
  while (next.done !== true) next = await stream.next()
}

async function withTwoLeaves($: Engine): Promise<void> {
  await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
  await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'refresh-api', title: 'Refresh API' }, { id: 'retry', title: 'Retry on expiry', status: 'active' }] })
}

function listingTools(on: On, tools: string[]) {
  on('tool.list', () => ({ value: tools.map(name => ({ name, description: name, mcp: false })) }))
}

const probe = {
  name: 'probe',
  register(on: On) {
    on('command.run', { command: 'probe-tools' }, async $ => ({ text: JSON.stringify((await $.tool.list()).map(tool => tool.name)) }))
  },
}

describe('standing instructions', () => {
  test('the composed prompt has one timeline section, the same before and after a tree is created', async ($, on) => {
    installWorld(on)
    await start($)
    const before = (await compose($)).sections.filter(section => section.id.startsWith('timeline:'))
    await withTwoLeaves($)
    const after = (await compose($)).sections.filter(section => section.id.startsWith('timeline:'))
    expect(before).toHaveLength(1)
    expect(after).toEqual(before)
  })

  test('the timeline section asks for a request of more than about three tool calls to be recorded before the first other tool call', async ($, on) => {
    installWorld(on)
    await start($)
    const [section] = (await compose($)).sections.filter(section => section.id.startsWith('timeline:'))
    expect(section?.text).toContain('work that is not recorded in a tree is invisible to them')
    expect(section?.text).toContain('Whenever a request will take more than about three tool calls, record it before your first other tool call')
    expect(section?.text).toContain('follow-up requests in the middle of a session')
    expect(section?.text).not.toContain('substantive multi-step work')
  })

  test('the tree tool description names the same threshold as the timeline section', async ($, on) => {
    const world = installWorld(on)
    await start($)
    const tree = world.registeredTools.find(tool => tool.name === 'tree')
    expect(tree?.description).toContain('more than about three tool calls')
    expect(tree?.description).not.toContain('substantive multi-step work')
  })

  test('in a child session the composed prompt has no timeline section', async ($, on) => {
    installWorld(on, { env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    await start($)
    const sections = (await compose($)).sections.filter(section => section.id.startsWith('timeline:'))
    expect(sections).toHaveLength(0)
  })
})

describe('state at the start of a turn', () => {
  test('a prompt in a session with a tree of two unfinished leaves carries a block naming both', async ($, on) => {
    installWorld(on)
    await start($)
    await withTwoLeaves($)
    const submitted = await submit($)
    const block = (submitted.context ?? []).join('\n')
    expect(block).toContain('refresh-api')
    expect(block).toContain('retry')
    expect(block).not.toContain(finishedTreesText)
  })

  test('a prompt in a session whose only tree has every leaf done carries the sentence about finished trees', async ($, on) => {
    installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'refresh-api', title: 'Refresh API', status: 'done' }, { id: 'retry', title: 'Retry on expiry', status: 'done' }] })
    const block = ((await submit($)).context ?? []).join('\n')
    expect(block).toContain('Auth overhaul')
    expect(block).toContain(finishedTreesText)
    expect(block).toContain('If this prompt asks for work of more than about three tool calls, record it before your first other tool call')
  })

  test('a prompt in a session whose only tree has no task carries the sentence about finished trees', async ($, on) => {
    installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
    const block = ((await submit($)).context ?? []).join('\n')
    expect(block).toContain(finishedTreesText)
  })

  test('an unfinished leaf in a tree that is not selected keeps the sentence about finished trees out', async ($, on) => {
    installWorld(on)
    await start($)
    await withTwoLeaves($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Docs', description: 'Write the docs.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'readme', title: 'README', status: 'done' }] })
    const block = ((await submit($)).context ?? []).join('\n')
    expect(block).toContain('Docs')
    expect(block).not.toContain(finishedTreesText)
  })

  test('with no tree the prompt carries the sentence about starting a tree and no state', async ($, on) => {
    installWorld(on)
    await start($)
    const submitted = await submit($)
    expect(submitted.context ?? []).toEqual([noTreeText])
  })

  test('a prompt in a session whose only tree has every leaf done does not carry the sentence about starting a tree', async ($, on) => {
    installWorld(on)
    await start($)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'refresh-api', title: 'Refresh API', status: 'done' }] })
    const block = ((await submit($)).context ?? []).join('\n')
    expect(block).toContain('Current timeline plan')
    expect(block).toContain(finishedTreesText)
    expect(block).not.toContain(noTreeText)
  })

  test('a prompt in a session with an unfinished leaf carries the state and neither sentence', async ($, on) => {
    installWorld(on)
    await start($)
    await withTwoLeaves($)
    const context = (await submit($)).context ?? []
    expect(context).toHaveLength(1)
    expect(context[0]).toContain('Current timeline plan')
    expect(context[0]).not.toContain(finishedTreesText)
    expect(context[0]).not.toContain(noTreeText)
  })

  test('in a child session a prompt carries nothing from the mod', async ($, on) => {
    installWorld(on, { env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    await start($)
    const submitted = await submit($)
    expect(submitted.context ?? []).toHaveLength(0)
  })

  test('a prompt that is not the person\'s own carries nothing from the mod', async ($, on) => {
    installWorld(on)
    await start($)
    const submitted = await $.prompt.submit({ text: 'scheduled', wait: false, isMeta: true, origin: { kind: 'composer' } } as never)
    expect(submitted.context ?? []).toHaveLength(0)
  })

  test('with storage unavailable, the prompt after the notice carries nothing from the mod', async ($, on) => {
    const world = installWorld(on, { sessionId: 'broken' })
    world.seed(sessionFile(CONFIG_DIR, 'broken'), 'not json')
    await start($)
    await submit($)
    const second = await submit($)
    expect(second.context ?? []).toHaveLength(0)
  })

  test('with an unreadable own file, the next prompt carries the storage notice', async ($, on) => {
    const world = installWorld(on, { sessionId: 'broken' })
    world.seed(sessionFile(CONFIG_DIR, 'broken'), 'not json')
    await start($)
    const first = await submit($)
    expect(first.context ?? []).toHaveLength(1)
  })
})

describe('reminder', () => {
  test('with the setting at 3, the third request answered with a tool use is followed by one reminder row', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    expect(session.appended()).toHaveLength(0)
    await step($, 't1', 2)
    expect(session.appended()).toHaveLength(1)
    expect(JSON.stringify(session.appended()[0])).toContain('Before your next other tool call, record the work in progress with mcp__timeline__tasks')
    await step($, 't1', 3)
    expect(session.appended()).toHaveLength(1)
  })

  test('a successful tasks call before the third request prevents the reminder', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    await call($, 'mcp__timeline__tasks', { tasks: [{ id: 'retry', done: [1, 2], note: 'Half' }] })
    await step($, 't1', 2)
    expect(session.appended()).toHaveLength(0)
  })

  test('subagent requests are not counted', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    for (let i = 0; i < 5; i++) await step($, 'sub', i, 'agent-1')
    expect(session.appended()).toHaveLength(0)
  })

  test('with the setting at 3, two turns of two requests asking for tools carry the reminder in the second turn', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    expect(session.appended()).toHaveLength(0)
    await $.turn.start({ text: 'again', turnId: 't2' })
    await step($, 't2', 0)
    await step($, 't2', 1)
    expect(session.appended()).toHaveLength(1)
  })

  test('a successful tree call before the third request prevents the reminder', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Docs', description: 'Write the docs.' })
    await step($, 't1', 2)
    expect(session.appended()).toHaveLength(0)
  })

  test('at the setting, a response that calls tree carries no reminder; after that call fails, the next response with another tool does', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    world.respondWith([{ name: 'mcp__timeline__tree' }, { name: 'Bash' }])
    await step($, 't1', 2)
    expect(session.appended()).toHaveLength(0)
    const failed = await $.tool.run({ tool: 'mcp__timeline__tree', tool_use_id: `g-${++calls}`, action: 'start', title: 'Docs' } as never)
    expect(failed.deny).toBeDefined()
    world.respondWith([{ name: 'Bash' }])
    await step($, 't1', 3)
    expect(session.appended()).toHaveLength(1)
  })

  test('at the setting, a response that calls tree carries no reminder; after that call succeeds, the next response with another tool carries none either', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    world.respondWith([{ name: 'mcp__timeline__tree' }])
    await step($, 't1', 2)
    await call($, 'mcp__timeline__tree', { action: 'start', title: 'Docs', description: 'Write the docs.' })
    world.respondWith([{ name: 'Bash' }])
    await step($, 't1', 3)
    expect(session.appended()).toHaveLength(0)
  })

  test('at the setting, a response that asks for no tool defers the reminder to the next response that asks for one', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 't1', 0)
    await step($, 't1', 1)
    world.respondWith([])
    await step($, 't1', 2)
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    expect(session.appended()).toHaveLength(0)
    world.respondWith([{ name: 'Bash' }])
    await $.turn.start({ text: 'again', turnId: 't2' })
    await step($, 't2', 0)
    expect(session.appended()).toHaveLength(1)
  })

  test('a turn whose third request is the final answer appends nothing and submits nothing, during the turn or after', { options: { requestsBeforeReminder: 3 } }, async ($, on) => {
    const world = installWorld(on)
    const session = mock.session(on)
    await start($)
    await withTwoLeaves($)
    await $.turn.start({ text: 'go', turnId: 't1' })
    world.respondWith([{ name: 'Bash' }])
    await step($, 't1', 0)
    await step($, 't1', 1)
    world.respondWith([])
    await step($, 't1', 2)
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    await $.classic.Stop({ stop_hook_active: false })
    await world.clock.advance(120_000)
    expect(session.appended()).toHaveLength(0)
    expect(world.submitted).toHaveLength(0)
  })
})

describe('built-in task tools', () => {
  test('a tool list with TodoWrite and Bash comes back with Bash only', { plugins: [probe] }, async ($, on) => {
    installWorld(on)
    listingTools(on, ['TodoWrite', 'Bash', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet'])
    await start($)
    const listed = await $.command.run({ command: 'probe-tools', args: '', origin: { kind: 'composer' }, presentation: {} } as never)
    expect(JSON.parse(listed.text ?? '[]')).toEqual(['Bash'])
  })

  test('with the setting on, both stay', { plugins: [probe], options: { keepBuiltinTaskTools: true } }, async ($, on) => {
    installWorld(on)
    listingTools(on, ['TodoWrite', 'Bash'])
    await start($)
    const listed = await $.command.run({ command: 'probe-tools', args: '', origin: { kind: 'composer' }, presentation: {} } as never)
    expect(JSON.parse(listed.text ?? '[]')).toEqual(['TodoWrite', 'Bash'])
  })
})
