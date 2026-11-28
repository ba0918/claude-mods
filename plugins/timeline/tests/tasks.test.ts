import { describe, expect, test } from 'claude-code/testing'
import { applyBatch, measureAll } from '../hooks/model/tasks'
import type { Patch, Tree } from '../hooks/model/tasks'

const T0 = 1_000

function emptyTree(): Tree {
  return { id: 'tree-1', title: 'Auth overhaul', description: 'Stop logouts.', createdAt: 0, tasks: [] }
}

function applied(tree: Tree, patches: readonly Patch[], at = T0): Tree {
  const result = applyBatch(tree, patches, at)
  if (result.error !== undefined) throw new Error(`unexpected refusal: ${result.error}`)
  return result.tree
}

describe('applying a batch', () => {
  test('a patch for an unknown id adds a task with the defaults', () => {
    const tree = applied(emptyTree(), [{ id: 'a', title: 'Refresh API' }])
    expect(tree.tasks).toHaveLength(1)
    expect(tree.tasks[0]).toMatchObject({ id: 'a', parent: null, title: 'Refresh API', status: 'pending', done: [0, 1], weight: 1 })
  })

  test('a batch whose second patch is invalid leaves the first unapplied and names the task', () => {
    const before = emptyTree()
    const result = applyBatch(before, [{ id: 'first', title: 'Fine' }, { id: 'second' }], T0)
    expect(result.tree).toBeUndefined()
    expect(result.error).toContain('second')
    expect(before.tasks).toHaveLength(0)
  })
})

function expectRefused(tree: Tree, patches: readonly Patch[], taskId: string): void {
  const snapshot = JSON.stringify(tree)
  const result = applyBatch(tree, patches, T0)
  expect(result.tree).toBeUndefined()
  expect(result.error).toContain(taskId)
  expect(JSON.stringify(tree)).toBe(snapshot)
}

function baseTree(): Tree {
  return applied(emptyTree(), [
    { id: 'a', title: 'Leaf A' },
    { id: 'g', title: 'Group G' },
    { id: 'c', title: 'Child C', parent: 'g' },
  ])
}

describe('refusals that leave the tree unchanged', () => {
  test('two patches naming the same task', () => {
    expectRefused(baseTree(), [{ id: 'a', title: 'One' }, { id: 'a', title: 'Two' }], 'a')
  })

  test('completed exceeding total', () => {
    expectRefused(baseTree(), [{ id: 'n', title: 'New', done: [3, 2] }], 'n')
  })

  test('a pending task with completed above zero', () => {
    expectRefused(baseTree(), [{ id: 'n', title: 'New', status: 'pending', done: [1, 2] }], 'n')
  })

  test('field limits: lengths, done bounds and a positive weight', () => {
    const long = (n: number) => 'x'.repeat(n)
    expectRefused(baseTree(), [{ id: long(81), title: 'T' }], long(81))
    expectRefused(baseTree(), [{ id: 'n', title: long(121) }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'T', description: long(321) }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'T', note: long(401) }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'T', details: long(4001) }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'T', done: [0, 0] }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'T', done: [-1, 2] }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'T', weight: 0 }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'T', weight: -2 }], 'n')
  })
})

describe('refusals about notes and retired tasks', () => {
  test('a change of status, done, parent or weight of an existing task without a non-blank note', () => {
    expectRefused(baseTree(), [{ id: 'a', status: 'active' }], 'a')
    expectRefused(baseTree(), [{ id: 'a', done: [1, 2] }], 'a')
    expectRefused(baseTree(), [{ id: 'a', parent: 'g' }], 'a')
    expectRefused(baseTree(), [{ id: 'a', weight: 2 }], 'a')
    expectRefused(baseTree(), [{ id: 'a', status: 'active', note: '   ' }], 'a')
  })

  test('a status that changes through done alone still needs a note', () => {
    const tree = applied(baseTree(), [{ id: 'a', status: 'blocked', note: 'Waiting' }])
    expectRefused(tree, [{ id: 'a', done: [0, 1] }], 'a')
  })

  test('renaming a group whose children are all done needs no note and adds one revision', () => {
    const tree = applied(emptyTree(), [
      { id: 'g', title: 'G' },
      { id: 'c', title: 'C', parent: 'g', status: 'done' },
    ])
    const group = tree.tasks.find(task => task.id === 'g')
    const renamed = applyBatch(tree, [{ id: 'g', title: 'Renamed' }], T0 + 1)
    expect(renamed.error).toBeUndefined()
    const after = renamed.tree?.tasks.find(task => task.id === 'g')
    expect(after?.title).toBe('Renamed')
    expect(after?.history).toHaveLength((group?.history.length ?? 0) + 1)
  })

  test('entering paused, blocked or retired without a non-blank note', () => {
    expectRefused(baseTree(), [{ id: 'n', title: 'New', status: 'blocked' }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'New', status: 'paused' }], 'n')
    expectRefused(baseTree(), [{ id: 'n', title: 'New', status: 'retired' }], 'n')
  })

  test('a retired task patched without an explicit status', () => {
    const tree = applied(baseTree(), [{ id: 'a', status: 'retired', note: 'Dropped from scope' }])
    expectRefused(tree, [{ id: 'a', title: 'Renamed' }], 'a')
  })
})

describe('refusals about the tree structure', () => {
  test('a parent that does not exist', () => {
    expectRefused(baseTree(), [{ id: 'n', title: 'New', parent: 'missing' }], 'n')
  })

  test('parents that form a cycle', () => {
    expectRefused(baseTree(), [{ id: 'g', parent: 'c', note: 'Move under its child' }], 'g')
  })

  test('a non-retired task under a retired parent', () => {
    expectRefused(baseTree(), [{ id: 'g', status: 'retired', note: 'Dropped' }], 'g')
    const tree = applied(baseTree(), [{ id: 'a', status: 'retired', note: 'Dropped' }])
    expectRefused(tree, [{ id: 'n', title: 'New', parent: 'a' }], 'n')
  })

  test('status or done set on a group', () => {
    expectRefused(baseTree(), [{ id: 'g', status: 'active', note: 'Started' }], 'g')
    expectRefused(baseTree(), [{ id: 'g', done: [1, 2], note: 'Half' }], 'g')
  })

  test('subtree without status retired', () => {
    expectRefused(baseTree(), [{ id: 'g', subtree: true, note: 'All of it' }], 'g')
  })

  test('a tree that would exceed 500 tasks', () => {
    const full = applied(emptyTree(), Array.from({ length: 500 }, (_, i) => ({ id: `t${i}`, title: `Task ${i}` })))
    expect(full.tasks).toHaveLength(500)
    expectRefused(full, [{ id: 'one-more', title: 'One more' }], 'one-more')
  })
})

function task(tree: Tree, id: string) {
  const found = tree.tasks.find(item => item.id === id)
  if (found === undefined) throw new Error(`no task ${id}`)
  return found
}

describe('effects of a batch', () => {
  test('done given without status sets the status from it', () => {
    const tree = applied(emptyTree(), [
      { id: 'p', title: 'P', done: [0, 3] },
      { id: 'q', title: 'Q', done: [1, 3] },
      { id: 'r', title: 'R', done: [3, 3] },
    ])
    expect(task(tree, 'p').status).toBe('pending')
    expect(task(tree, 'q').status).toBe('active')
    expect(task(tree, 'r').status).toBe('done')
  })

  test('a task set to done gets completed equal to total', () => {
    const tree = applied(emptyTree(), [{ id: 'a', title: 'A', status: 'active', done: [1, 4] }])
    const after = applied(tree, [{ id: 'a', status: 'done', note: 'Finished' }])
    expect(task(after, 'a').done).toEqual([4, 4])
  })

  test('retiring with subtree retires every descendant and needs only the patched note', () => {
    const tree = applied(emptyTree(), [
      { id: 'g', title: 'G' },
      { id: 'c1', title: 'C1', parent: 'g' },
      { id: 'c2', title: 'C2', parent: 'g' },
      { id: 'gc', title: 'GC', parent: 'c2' },
    ])
    const after = applied(tree, [{ id: 'g', status: 'retired', subtree: true, note: 'Out of scope' }])
    for (const id of ['g', 'c1', 'c2', 'gc']) expect(task(after, id).status).toBe('retired')
  })

  test('a task that becomes a group has its done reset', () => {
    const tree = applied(emptyTree(), [{ id: 'a', title: 'A', done: [1, 3] }])
    const after = applied(tree, [{ id: 'c', title: 'Child', parent: 'a' }])
    expect(task(after, 'a').done).toEqual([0, 1])
  })

  test('a group that loses its last child keeps the status it last derived', () => {
    const tree = applied(emptyTree(), [
      { id: 'g', title: 'G' },
      { id: 'c', title: 'C', parent: 'g', status: 'active' },
    ])
    expect(task(tree, 'g').status).toBe('active')
    const after = applied(tree, [{ id: 'c', status: 'retired', note: 'Not needed' }])
    expect(task(after, 'g').status).toBe('active')
    expect(task(after, 'g').done).toEqual([0, 1])
  })
})

describe('progress and derived status', () => {
  test('a done task of weight 3 beside a pending one of weight 1 gives 0.75', () => {
    const tree = applied(emptyTree(), [
      { id: 'big', title: 'Big', status: 'done', weight: 3 },
      { id: 'small', title: 'Small', weight: 1 },
    ])
    expect(measureAll(tree.tasks).get(null)?.progress).toBe(0.75)
  })

  test('splitting the weight-3 task into two children, one done, gives 0.375', () => {
    const tree = applied(emptyTree(), [
      { id: 'big', title: 'Big', weight: 3 },
      { id: 'small', title: 'Small', weight: 1 },
      { id: 'b1', title: 'B1', parent: 'big', status: 'done' },
      { id: 'b2', title: 'B2', parent: 'big' },
    ])
    expect(measureAll(tree.tasks).get(null)?.progress).toBe(0.375)
  })

  test('a leaf progresses by completed over total, a done leaf by 1', () => {
    const tree = applied(emptyTree(), [{ id: 'a', title: 'A', done: [1, 4] }])
    expect(measureAll(tree.tasks).get('a')?.progress).toBe(0.25)
  })

  test('a group that is not done is capped at 0.9999', () => {
    const tree = applied(emptyTree(), [
      { id: 'g', title: 'G' },
      { id: 'c1', title: 'C1', parent: 'g', status: 'done', weight: 100000 },
      { id: 'c2', title: 'C2', parent: 'g', status: 'active', done: [99999, 100000] },
    ])
    const measures = measureAll(tree.tasks)
    expect(measures.get('g')?.progress).toBe(0.9999)
    expect(measures.get(null)?.progress).toBe(0.9999)
  })

  test('children of the largest weights still give a finite weighted mean', () => {
    const tree = applied(emptyTree(), [
      { id: 'g', title: 'G' },
      { id: 'c1', title: 'C1', parent: 'g', status: 'active', done: [9, 10], weight: 1e308 },
      { id: 'c2', title: 'C2', parent: 'g', status: 'active', done: [9, 10], weight: 1e308 },
    ])
    const measures = measureAll(tree.tasks)
    expect(Math.abs((measures.get('g')?.progress ?? 0) - 0.9)).toBeLessThan(1e-9)
    expect(Object.values(measures.get(null)?.parts ?? {}).every(Number.isFinite)).toBe(true)
    for (const task of tree.tasks) for (const revision of task.history) expect(Number.isFinite(revision.progress)).toBe(true)
  })

  test('derived status: done, then active, blocked, paused, pending', () => {
    const groupOf = (...states: Patch[]) =>
      measureAll(applied(emptyTree(), [{ id: 'g', title: 'G' }, ...states.map((patch, i) => ({ ...patch, id: `c${i}`, title: `C${i}`, parent: 'g' }))]).tasks).get('g')?.status
    const reason = { note: 'Why' }
    expect(groupOf({ id: '', status: 'done' }, { id: '', status: 'done' })).toBe('done')
    expect(groupOf({ id: '', status: 'active' }, { id: '', status: 'blocked', ...reason })).toBe('active')
    expect(groupOf({ id: '', status: 'blocked', ...reason }, { id: '', status: 'paused', ...reason })).toBe('blocked')
    expect(groupOf({ id: '', status: 'paused', ...reason }, { id: '', status: 'pending' })).toBe('paused')
    expect(groupOf({ id: '', status: 'pending' }, { id: '', status: 'done' })).toBe('pending')
  })

  test('an empty tree has progress 0 and status pending', () => {
    expect(measureAll([]).get(null)).toEqual({ progress: 0, status: 'pending', parts: { done: 0, active: 0, blocked: 0, rest: 1 } })
  })
})

test('bar shares split the unfinished part by the weighted unfinished leaves per status', () => {
  const tree = applied(emptyTree(), [
    { id: 'a', title: 'A', done: [1, 2] },
    { id: 'b', title: 'B', status: 'blocked', note: 'Waiting' },
  ])
  expect(measureAll(tree.tasks).get(null)?.parts).toEqual({ done: 0.25, active: 0.25, blocked: 0.5, rest: 0 })
})

describe('history', () => {
  test('two updates to a leaf add two revisions in time order, each with its note', () => {
    const start = applied(emptyTree(), [{ id: 'a', title: 'A', done: [0, 3] }], 10)
    const once = applied(start, [{ id: 'a', done: [1, 3], note: 'First step' }], 20)
    const twice = applied(once, [{ id: 'a', done: [2, 3], note: 'Second step' }], 30)
    const history = task(twice, 'a').history
    expect(history.length - task(start, 'a').history.length).toBe(2)
    expect(history.slice(-2).map(revision => [revision.at, revision.note])).toEqual([
      [20, 'First step'],
      [30, 'Second step'],
    ])
    expect(history.at(-1)).toMatchObject({ status: 'active', done: [2, 3], progress: 2 / 3, previousProgress: 1 / 3, isDerived: false })
  })

  test('a patch that changes no recorded field adds no revision', () => {
    const start = applied(emptyTree(), [{ id: 'a', title: 'A' }], 10)
    const after = applied(start, [{ id: 'a', description: 'More words', details: 'Long text' }], 20)
    expect(task(after, 'a').history).toHaveLength(task(start, 'a').history.length)
  })

  test('the parent group gets a derived revision in the same write', () => {
    const start = applied(emptyTree(), [{ id: 'g', title: 'G' }, { id: 'c', title: 'C', parent: 'g' }], 10)
    const after = applied(start, [{ id: 'c', status: 'active', note: 'Started' }], 20)
    expect(task(after, 'g').history.at(-1)).toMatchObject({ at: 20, status: 'active', isDerived: true })
  })

  test('each task retired through subtree gets a revision', () => {
    const start = applied(emptyTree(), [{ id: 'g', title: 'G' }, { id: 'c', title: 'C', parent: 'g' }], 10)
    const after = applied(start, [{ id: 'g', status: 'retired', subtree: true, note: 'Dropped' }], 20)
    expect(task(after, 'c').history.at(-1)).toMatchObject({ at: 20, status: 'retired', isDerived: false })
    expect(task(after, 'g').history.at(-1)).toMatchObject({ at: 20, status: 'retired', note: 'Dropped', isDerived: false })
  })
})
