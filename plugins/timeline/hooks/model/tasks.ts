// The task model, its batch patching, progress and history. Adapted from DeepSeek Harness packages/experimental/timeline/src/tasks.ts (MIT).

import type { TimelineDone, TimelineRevision, TimelineStatus, TimelineTask, TimelineTree } from '../../types'

export const statuses = ['pending', 'active', 'paused', 'blocked', 'done', 'retired'] as const satisfies readonly TimelineStatus[]
export type Status = TimelineStatus
export type Done = TimelineDone
export type Revision = TimelineRevision
export type Task = TimelineTask
export type Tree = TimelineTree

export type Patch = {
  id: string
  parent?: string | null
  title?: string
  description?: string
  status?: Status
  done?: Done
  weight?: number
  note?: string
  details?: string
  subtree?: boolean
}

export type BatchResult = { tree: Tree; error?: undefined } | { error: string; tree?: undefined }

class Refusal extends Error {}

function refuse(id: string, rule: string): never {
  throw new Refusal(`Task "${id}": ${rule}`)
}

export const limits = {
  trees: 30,
  tasks: 500,
  id: 80,
  title: 120,
  treeDescription: 320,
  description: 320,
  note: 400,
  details: 4000,
} as const

function checkLength(id: string, field: string, value: string | undefined, max: number): void {
  if (value !== undefined && value.length > max) refuse(id, `${field} is longer than ${max} characters.`)
}

function checkFields(patch: Patch): void {
  const { id } = patch
  if (id.trim() === '' || id.length > limits.id) refuse(id, `the id must be 1-${limits.id} characters.`)
  if (patch.title !== undefined && patch.title.trim() === '') refuse(id, 'the title must not be blank.')
  checkLength(id, 'the title', patch.title, limits.title)
  checkLength(id, 'the description', patch.description, limits.description)
  checkLength(id, 'the note', patch.note, limits.note)
  checkLength(id, 'the details', patch.details, limits.details)
  if (patch.done !== undefined) {
    const [completed, total] = patch.done
    if (!Number.isFinite(completed) || !Number.isFinite(total) || completed < 0 || total <= 0)
      refuse(id, 'done must be [completed, total] with completed at least 0 and total above 0.')
    if (completed > total) refuse(id, 'completed exceeds total in done.')
  }
  if (patch.weight !== undefined && (!Number.isFinite(patch.weight) || patch.weight <= 0))
    refuse(id, 'the weight must be a positive number.')
}

const needsReason: ReadonlySet<Status> = new Set(['paused', 'blocked', 'retired'])

function sameDone(a: Done, b: Done): boolean {
  return a[0] === b[0] && a[1] === b[1]
}

/** Whether the patched task's status, done, parent or weight differs from the task's before. */
function changesTracked(before: Task, after: Pick<Task, 'status' | 'done' | 'parent' | 'weight'>): boolean {
  return after.status !== before.status || !sameDone(after.done, before.done) || after.parent !== before.parent || after.weight !== before.weight
}

function patchOne(before: Task | undefined, patch: Patch): Task {
  checkFields(patch)
  const title = patch.title ?? before?.title
  if (title === undefined || title.trim() === '') refuse(patch.id, 'a new task needs a title.')
  const given = patch.done ?? before?.done ?? [0, 1]
  const status =
    patch.status ??
    (patch.done === undefined
      ? (before?.status ?? 'pending')
      : given[0] === given[1]
        ? 'done'
        : given[0] > 0
          ? 'active'
          : 'pending')
  // A patch that gives neither status nor done keeps the stored done, so that a
  // rename of a done group (stored [0, 1]) is not taken for a change of done.
  const isProgressPatched = patch.status !== undefined || patch.done !== undefined
  const done: Done = status === 'done' && isProgressPatched ? [given[1], given[1]] : given
  const hasNote = patch.note !== undefined && patch.note.trim() !== ''
  const parent = patch.parent === undefined ? (before?.parent ?? null) : patch.parent
  const weight = patch.weight ?? before?.weight ?? 1
  if (before !== undefined && !hasNote && changesTracked(before, { status, done, parent, weight }))
    refuse(patch.id, 'a change of status, done, parent or weight needs a non-blank note.')
  if (needsReason.has(status) && before?.status !== status && !hasNote)
    refuse(patch.id, `entering ${status} needs a non-blank note giving the reason.`)
  if (before?.status === 'retired' && patch.status === undefined)
    refuse(patch.id, 'a retired task is patched only with an explicit status.')
  if (status === 'pending' && done[0] > 0) refuse(patch.id, 'a pending task cannot have completed units.')
  return {
    id: patch.id,
    parent,
    title,
    description: patch.description ?? before?.description ?? '',
    status,
    done,
    weight,
    note: patch.note ?? before?.note ?? '',
    details: patch.details ?? before?.details ?? '',
    history: before?.history ?? [],
  }
}

function descendantsOf(tasks: ReadonlyMap<string, Task>, id: string): string[] {
  const found: string[] = []
  const queue = [id]
  while (queue.length > 0) {
    const current = queue.shift()
    for (const task of tasks.values()) {
      if (task.parent === current && !found.includes(task.id)) {
        found.push(task.id)
        queue.push(task.id)
      }
    }
  }
  return found
}

/**
 * Shares of a progress bar that sum to 1: the done share is the progress, the
 * rest split by the weighted unfinished part of the leaves in each status.
 */
export type Parts = { done: number; active: number; blocked: number; rest: number }

export type Measure = { progress: number; status: Exclude<Status, 'retired'>; parts: Parts }

/** The most a group or tree that is not done can show. */
export const groupCap = 0.9999

function remainderOf(status: Status): 'active' | 'blocked' | 'rest' {
  return status === 'active' || status === 'blocked' ? status : 'rest'
}

function measureLeaf(task: Task): Measure {
  const status = task.status === 'retired' ? 'pending' : task.status
  const progress = status === 'done' ? 1 : task.done[0] / task.done[1]
  const parts: Parts = { done: progress, active: 0, blocked: 0, rest: 0 }
  parts[remainderOf(status)] += 1 - progress
  return { progress, status, parts }
}

function derive(states: readonly Status[]): Exclude<Status, 'retired'> {
  if (states.every(state => state === 'done')) return 'done'
  if (states.includes('active')) return 'active'
  if (states.includes('blocked')) return 'blocked'
  if (states.includes('paused')) return 'paused'
  return 'pending'
}

/**
 * Measures every non-retired task and the tree itself (under `null`).
 */
export function measureAll(tasks: readonly Task[]): ReadonlyMap<string | null, Measure> {
  const children = new Map<string | null, Task[]>()
  for (const task of tasks) {
    if (task.status === 'retired') continue
    const siblings = children.get(task.parent)
    if (siblings === undefined) children.set(task.parent, [task])
    else siblings.push(task)
  }
  const result = new Map<string | null, Measure>()
  const visit = (id: string | null): Measure => {
    const rows = children.get(id) ?? []
    const values = rows.map(task => {
      const value = children.has(task.id) ? visit(task.id) : measureLeaf(task)
      result.set(task.id, value)
      return { task, value }
    })
    if (rows.length === 0) {
      const empty: Measure = { progress: 0, status: 'pending', parts: { done: 0, active: 0, blocked: 0, rest: 1 } }
      result.set(id, empty)
      return empty
    }
    const status = derive(values.map(({ value }) => value.status))
    // Each weight is taken relative to the largest sibling's, so that a sum of large weights stays finite.
    const largest = Math.max(...values.map(({ task }) => task.weight))
    const shares = values.map(({ task, value }) => ({ share: task.weight / largest, value }))
    const total = shares.reduce((sum, { share }) => sum + share, 0)
    const mean = shares.reduce((sum, { share, value }) => sum + share * value.progress, 0) / total
    const progress = status === 'done' ? 1 : Math.min(groupCap, mean)
    const raw = { active: 0, blocked: 0, rest: 0 }
    for (const { share, value } of shares) {
      for (const key of ['active', 'blocked', 'rest'] as const) raw[key] += (share / total) * value.parts[key]
    }
    const unfinished = raw.active + raw.blocked + raw.rest
    const left = 1 - progress
    const parts: Parts =
      unfinished === 0
        ? { done: progress, active: 0, blocked: 0, rest: 0, [remainderOf(status)]: left }
        : {
            done: progress,
            active: (raw.active / unfinished) * left,
            blocked: (raw.blocked / unfinished) * left,
            rest: (raw.rest / unfinished) * left,
          }
    const value: Measure = { progress, status, parts }
    result.set(id, value)
    return value
  }
  visit(null)
  return result
}

function hasLiveChild(tasks: ReadonlyMap<string, Task>, id: string): boolean {
  for (const task of tasks.values()) if (task.parent === id && task.status !== 'retired') return true
  return false
}

function checkStructure(tasks: ReadonlyMap<string, Task>, patches: readonly Patch[]): void {
  for (const task of tasks.values()) {
    const seen = new Set([task.id])
    let parent = task.parent
    while (parent !== null) {
      const above = tasks.get(parent)
      if (above === undefined) refuse(task.id, `its parent "${parent}" does not exist.`)
      if (seen.has(parent)) refuse(task.id, 'its parents form a cycle.')
      seen.add(parent)
      parent = above.parent
    }
  }
  for (const task of tasks.values()) {
    if (task.status === 'retired') continue
    if (task.parent !== null && tasks.get(task.parent)?.status === 'retired')
      refuse(task.id, `it is not retired but its parent "${task.parent}" is; retire the subtree or move the task.`)
  }
  for (const patch of patches) {
    const isRetiringBranch = patch.status === 'retired' && patch.subtree === true
    if ((patch.status !== undefined || patch.done !== undefined) && !isRetiringBranch && hasLiveChild(tasks, patch.id))
      refuse(patch.id, 'it is a group, whose status and progress come from its children; change its leaves instead.')
  }
}

type Snapshot = Omit<Revision, 'at' | 'previousProgress' | 'isDerived'>

function snapshotOf(task: Task, measure: Measure | undefined): Snapshot {
  return {
    title: task.title,
    parent: task.parent,
    status: task.status === 'retired' ? 'retired' : (measure?.status ?? task.status),
    progress: measure?.progress ?? task.done[0] / task.done[1],
    done: task.done,
    weight: task.weight,
    note: task.note,
  }
}

function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return (
    a.title === b.title &&
    a.parent === b.parent &&
    a.status === b.status &&
    a.progress === b.progress &&
    sameDone(a.done, b.done) &&
    a.weight === b.weight &&
    a.note === b.note
  )
}

/**
 * Appends a revision to each task whose recorded fields changed; one changed
 * only through its children's measures is marked derived.
 */
function recordHistory(previous: readonly Task[], tasks: readonly Task[], touched: ReadonlySet<string>, at: number): Task[] {
  const before = new Map(previous.map(task => [task.id, task]))
  const oldMeasures = measureAll(previous)
  const measures = measureAll(tasks)
  return tasks.map(task => {
    const old = before.get(task.id)
    const current = snapshotOf(task, measures.get(task.id))
    const prior = old === undefined ? undefined : snapshotOf(old, oldMeasures.get(old.id))
    if (prior !== undefined && sameSnapshot(current, prior)) return task
    const revision: Revision = { ...current, at, previousProgress: prior?.progress ?? null, isDerived: !touched.has(task.id) }
    return { ...task, history: [...task.history, revision] }
  })
}

/**
 * Applies a batch of patches whole or not at all.
 *
 * @returns the tree after the batch, or an error naming the task and the rule
 */
export function applyBatch(tree: Tree, patches: readonly Patch[], at: number): BatchResult {
  try {
    const tasks = new Map(tree.tasks.map(task => [task.id, task]))
    const seen = new Set<string>()
    for (const patch of patches) {
      if (seen.has(patch.id)) refuse(patch.id, 'two patches in one batch name the same task.')
      seen.add(patch.id)
      if (patch.subtree === true && patch.status !== 'retired')
        refuse(patch.id, 'subtree: true is given only with status: "retired".')
      tasks.set(patch.id, patchOne(tasks.get(patch.id), patch))
    }
    if (tasks.size > limits.tasks)
      refuse(patches.find(patch => !tree.tasks.some(task => task.id === patch.id))?.id ?? '', `a tree holds at most ${limits.tasks} tasks, retired ones included.`)
    for (const patch of patches) {
      if (patch.status !== 'retired' || patch.subtree !== true) continue
      for (const id of descendantsOf(tasks, patch.id)) {
        const below = tasks.get(id)
        if (below !== undefined) tasks.set(id, { ...below, status: 'retired' })
      }
    }
    checkStructure(tasks, patches)
    for (const [id, item] of tasks) {
      if (item.status !== 'retired' && hasLiveChild(tasks, id)) tasks.set(id, { ...item, done: [0, 1] })
    }
    const measures = measureAll([...tasks.values()])
    for (const [id, item] of tasks) {
      const measured = measures.get(id)
      if (item.status !== 'retired' && measured !== undefined && hasLiveChild(tasks, id))
        tasks.set(id, { ...item, status: measured.status })
    }
    const touched = new Set(patches.map(patch => patch.id))
    for (const patch of patches) {
      if (patch.status === 'retired' && patch.subtree === true)
        for (const id of descendantsOf(tasks, patch.id)) touched.add(id)
    }
    return { tree: { ...tree, tasks: recordHistory(tree.tasks, [...tasks.values()], touched, at) } }
  } catch (error) {
    if (error instanceof Refusal) return { error: error.message }
    throw error
  }
}
