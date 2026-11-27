import { describe, expect, test } from 'claude-code/testing'
import { emptyModel, parsePullResult, parseReadResult, parseTasksResult, runPull, runRead, runTasks, runTree } from '../hooks/model/tools'
import type { SessionModel } from '../hooks/model/tools'

const NOW = 5_000
let counter = 0
const newId = () => `tree-${++counter}`

function started(model: SessionModel, title = 'Auth overhaul'): SessionModel {
  const outcome = runTree(model, { action: 'start', title, description: 'Stop users being logged out.' }, NOW, newId)
  if (outcome.model === undefined) throw new Error(`unexpected error: ${outcome.error}`)
  return outcome.model
}

describe('tree', () => {
  test('start creates a tree, selects it and records its creation time', () => {
    const outcome = runTree(emptyModel, { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' }, NOW, () => 'fixed-id')
    expect(outcome.model?.trees).toHaveLength(1)
    expect(outcome.model?.trees[0]).toMatchObject({ id: 'fixed-id', title: 'Auth overhaul', description: 'Stop logouts.', createdAt: NOW })
    expect(outcome.model?.selected).toBe('fixed-id')
    expect(outcome.text).toContain('fixed-id')
  })

  test('start without a description, or a blank one, errors and creates nothing', () => {
    for (const input of [{ action: 'start', title: 'T' }, { action: 'start', title: 'T', description: '  ' }]) {
      const outcome = runTree(emptyModel, input, NOW, newId)
      expect(outcome.model).toBeUndefined()
      expect(outcome.error).toBeDefined()
    }
  })

  test('an id given to start is refused', () => {
    const outcome = runTree(emptyModel, { action: 'start', id: 'mine', title: 'T', description: 'D' }, NOW, newId)
    expect(outcome.model).toBeUndefined()
    expect(outcome.error).toBeDefined()
  })

  test('a 31st tree is refused', () => {
    let model = emptyModel
    for (let i = 0; i < 30; i++) model = started(model, `Goal ${i}`)
    const outcome = runTree(model, { action: 'start', title: 'One more', description: 'D' }, NOW, newId)
    expect(outcome.model).toBeUndefined()
    expect(outcome.error).toBeDefined()
  })

  test('select of an existing id selects it; of an unknown id is refused', () => {
    const first = started(emptyModel, 'First')
    const both = started(first, 'Second')
    const firstId = first.trees[0]?.id
    const selected = runTree(both, { action: 'select', id: firstId }, NOW, newId)
    expect(selected.model?.selected).toBe(firstId)
    const unknown = runTree(both, { action: 'select', id: 'nope' }, NOW, newId)
    expect(unknown.model).toBeUndefined()
    expect(unknown.error).toContain('nope')
  })

  test('the result lists every tree by id and title', () => {
    const both = started(started(emptyModel, 'First'), 'Second')
    const outcome = runTree(both, { action: 'select', id: both.trees[0]?.id }, NOW, newId)
    for (const tree of both.trees) {
      expect(outcome.text).toContain(tree.id)
      expect(outcome.text).toContain(tree.title)
    }
  })

  test('input that is not the declared shape is refused naming the field', () => {
    const outcome = runTree(emptyModel, { action: 'start', title: 7, description: 'D' }, NOW, newId)
    expect(outcome.error).toContain('title')
    const action = runTree(emptyModel, { action: 'grow' }, NOW, newId)
    expect(action.error).toContain('action')
  })
})

function withTasks(model: SessionModel, tasks: unknown[]): SessionModel {
  const outcome = runTasks(model, { tasks }, NOW)
  if (outcome.model === undefined) throw new Error(`unexpected error: ${outcome.error}`)
  return outcome.model
}

describe('tasks', () => {
  test('with no tree it errors', () => {
    const outcome = runTasks(emptyModel, { tasks: [{ id: 'a', title: 'A' }] }, NOW)
    expect(outcome.model).toBeUndefined()
    expect(outcome.error).toBeDefined()
  })

  test('the result gives the tree id, its progress and its status', () => {
    const model = started(emptyModel)
    const outcome = runTasks(model, { tasks: [{ id: 'a', title: 'A', status: 'done' }] }, NOW)
    expect(parseTasksResult(outcome.text ?? '')).toMatchObject({ tree: model.trees[0]?.id, progress: 1, status: 'done' })
  })

  test('a batch that completes one leaf and adds one gives a summary of 2 listing both; sent again, none', () => {
    const model = withTasks(started(emptyModel), [
      { id: 'g', title: 'Group' },
      { id: 'a', title: 'Refresh API', parent: 'g', status: 'active' },
    ])
    const batch = [
      { id: 'a', status: 'done', note: '12 tests pass' },
      { id: 'b', title: 'Retry on expiry', parent: 'g' },
    ]
    const first = runTasks(model, { tasks: batch }, NOW)
    const summary = parseTasksResult(first.text ?? '')?.summary
    expect(summary?.total).toBe(2)
    expect(summary?.tasks.map(item => item.id)).toEqual(['a', 'b'])
    expect(summary?.tasks[0]).toMatchObject({ title: 'Refresh API', note: '12 tests pass', status: 'done', done: [1, 1], before: 0, after: 1 })
    expect(summary?.title).toBe('Auth overhaul')
    const again = runTasks(first.model ?? model, { tasks: batch }, NOW)
    expect(parseTasksResult(again.text ?? '')?.summary).toBeUndefined()
  })

  test('a summary of eight changed tasks lists six', () => {
    const model = started(emptyModel)
    const outcome = runTasks(model, { tasks: Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, title: `T${i}` })) }, NOW)
    const summary = parseTasksResult(outcome.text ?? '')?.summary
    expect(summary?.total).toBe(8)
    expect(summary?.tasks).toHaveLength(6)
  })

  test('the call selects the tree it writes to', () => {
    const two = started(started(emptyModel, 'First'), 'Second')
    const firstId = two.trees[0]?.id
    const outcome = runTasks(two, { tree: firstId, tasks: [{ id: 'a', title: 'A' }] }, NOW)
    expect(outcome.model?.selected).toBe(firstId)
    expect(outcome.model?.trees[0]?.tasks).toHaveLength(1)
  })

  test('a refused batch errors and leaves the session unchanged', () => {
    const model = started(emptyModel)
    const outcome = runTasks(model, { tasks: [{ id: 'a', title: 'A' }, { id: 'b' }] }, NOW)
    expect(outcome.model).toBeUndefined()
    expect(outcome.error).toContain('b')
  })

  test('input that is not the declared shape is refused naming the field', () => {
    const model = started(emptyModel)
    expect(runTasks(model, { tasks: [] }, NOW).error).toContain('tasks')
    expect(runTasks(model, { tasks: [{ id: 'a', title: 'A', done: [1] }] }, NOW).error).toContain('done')
    expect(runTasks(model, { tasks: [{ id: 'a', title: 'A', weight: 'heavy' }] }, NOW).error).toContain('weight')
    expect(runTasks(model, { tasks: [{ id: 'a', title: 'A', status: 'finished' }] }, NOW).error).toContain('status')
    expect(runTasks(model, { tasks: [{ id: 'a', title: 'A', colour: 'red' }] }, NOW).error).toContain('colour')
  })
})

function pulled(model: SessionModel, input: unknown = {}) {
  const outcome = runPull(model, input)
  const result = parsePullResult(outcome.text ?? '')
  if (result === undefined) throw new Error(`unexpected error: ${outcome.error}`)
  return result
}

describe('pull', () => {
  test('one blocked and one paused leaf gives recheck-blocked with only the blocked leaf', () => {
    const model = withTasks(started(emptyModel), [
      { id: 'b', title: 'B', status: 'blocked', note: 'Waiting on infra' },
      { id: 'p', title: 'P', status: 'paused', note: 'Later' },
    ])
    const result = pulled(model)
    expect(result.next).toBe('recheck-blocked')
    expect(result.tasks.map(item => item.id)).toEqual(['b'])
  })

  test('a tree whose only tasks are retired gives plan; no tree gives plan', () => {
    const model = withTasks(started(emptyModel), [{ id: 'r', title: 'R', status: 'retired', note: 'Dropped' }])
    expect(pulled(model).next).toBe('plan')
    expect(pulled(emptyModel).next).toBe('plan')
  })

  test('work lists active leaves before pending ones', () => {
    const model = withTasks(started(emptyModel), [
      { id: 'p1', title: 'P1' },
      { id: 'a1', title: 'A1', status: 'active' },
      { id: 'p2', title: 'P2' },
    ])
    const result = pulled(model)
    expect(result.next).toBe('work')
    expect(result.tasks.map(item => item.id)).toEqual(['a1', 'p1', 'p2'])
  })

  test('only paused leaves give paused, every leaf done gives done, each with no candidates', () => {
    const paused = withTasks(started(emptyModel), [{ id: 'p', title: 'P', status: 'paused', note: 'Later' }])
    expect(pulled(paused)).toMatchObject({ next: 'paused', tasks: [] })
    const done = withTasks(started(emptyModel), [{ id: 'd', title: 'D', status: 'done' }])
    expect(pulled(done)).toMatchObject({ next: 'done', tasks: [] })
  })

  test('the limit defaults to 12 and the counts cover every leaf', () => {
    const model = withTasks(started(emptyModel), Array.from({ length: 15 }, (_, i) => ({ id: `t${i}`, title: `T${i}` })))
    const result = pulled(model)
    expect(result.tasks).toHaveLength(12)
    expect(result.counts.pending).toBe(15)
    expect(pulled(model, { limit: 3 }).tasks).toHaveLength(3)
  })
})

function readOf(model: SessionModel, input: unknown = {}) {
  const outcome = runRead(model, input)
  return { outcome, result: parseReadResult(outcome.text ?? '') }
}

describe('read', () => {
  test('with tree set to another tree, the selection is unchanged', () => {
    const two = started(started(emptyModel, 'First'), 'Second')
    const firstId = two.trees[0]?.id ?? ''
    const { outcome, result } = readOf(two, { tree: firstId })
    expect(outcome.model).toBeUndefined()
    expect(result?.tree?.id).toBe(firstId)
    expect(result?.selectedTree).toBe(two.selected)
  })

  test('without arguments, the selected tree in full with each task kind, and every tree', () => {
    const model = withTasks(started(emptyModel), [{ id: 'g', title: 'G' }, { id: 'c', title: 'C', parent: 'g', done: [1, 2] }])
    const { result } = readOf(model)
    expect(result?.tree?.tasks.map(item => [item.id, item.kind, item.status, item.progress])).toEqual([
      ['g', 'group', 'active', 0.5],
      ['c', 'leaf', 'active', 0.5],
    ])
    expect(result?.trees).toHaveLength(1)
  })

  test('with no tree, an empty list and no tree', () => {
    const { result } = readOf(emptyModel)
    expect(result?.tree).toBeNull()
    expect(result?.trees).toEqual([])
  })

  test('task gives that task with its history', () => {
    const model = withTasks(withTasks(started(emptyModel), [{ id: 'a', title: 'A' }]), [{ id: 'a', status: 'active', note: 'Begun' }])
    const { result } = readOf(model, { task: 'a' })
    expect(result?.task?.id).toBe('a')
    expect(result?.task?.history.at(-1)?.note).toBe('Begun')
  })

  test('status and limit give matching leaves only', () => {
    const model = withTasks(started(emptyModel), [
      { id: 'g', title: 'G' },
      { id: 'a', title: 'A', parent: 'g', status: 'active' },
      { id: 'd', title: 'D', parent: 'g', status: 'done' },
      { id: 'p', title: 'P' },
    ])
    expect(readOf(model, { status: 'unfinished' }).result?.leaves?.map(item => item.id)).toEqual(['a', 'p'])
    expect(readOf(model, { status: 'done' }).result?.leaves?.map(item => item.id)).toEqual(['d'])
    expect(readOf(model, { limit: 1 }).result?.leaves?.map(item => item.id)).toEqual(['a'])
  })

  test('task with status or limit is refused; limit outside 1-50 is refused', () => {
    const model = withTasks(started(emptyModel), [{ id: 'a', title: 'A' }])
    expect(runRead(model, { task: 'a', status: 'done' }).error).toBeDefined()
    expect(runRead(model, { task: 'a', limit: 3 }).error).toBeDefined()
    expect(runRead(model, { limit: 0 }).error).toContain('limit')
    expect(runRead(model, { limit: 51 }).error).toContain('limit')
  })
})
