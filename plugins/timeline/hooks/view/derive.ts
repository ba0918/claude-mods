// What the views show, computed from a session's record: pure.
import { groupIdsOf, leavesOf } from '../model/sessions'
import { measureAll } from '../model/tasks'
import type { Parts, Revision, Status, Task, Tree } from '../model/tasks'

/**
 * One trail entry: a leaf's revision that changed its status or its `done`, or
 * the tasks one batch created, counted together.
 */
export type TrailEntry =
  | {
      kind: 'change'
      task: Task
      revision: Revision
      /** Its place in the task's history. */
      index: number
      previous: Revision | undefined
      isNew: boolean
      /** Whether it is the newest entry of its task. */
      isLatest: boolean
    }
  | { kind: 'added'; at: number; count: number; isNew: boolean }

/** Whether a revision is new: made after the person's last prompt in that session. */
export function isNewRevision(revision: Pick<Revision, 'at'>, lastPromptAt: number | null): boolean {
  return lastPromptAt === null || revision.at > lastPromptAt
}

/** Whether a revision changed its task's status or its `done` from the one before it. */
export function changesStatusOrDone(previous: Pick<Revision, 'status' | 'done'>, revision: Pick<Revision, 'status' | 'done'>): boolean {
  return previous.status !== revision.status || previous.done[0] !== revision.done[0] || previous.done[1] !== revision.done[1]
}

/**
 * The trail, newest first. A revision that created a task is counted in its
 * batch's entry, told by the batch's time, and is an entry of its own only when
 * the task was created in a status other than pending. A group's revisions are
 * not entries.
 */
export function trailOf(tree: Tree, lastPromptAt: number | null): TrailEntry[] {
  const groups = groupIdsOf(tree)
  const changes: (TrailEntry & { kind: 'change' })[] = []
  const added = new Map<number, number>()
  for (const task of tree.tasks) {
    const own: (TrailEntry & { kind: 'change' })[] = []
    task.history.forEach((revision, index) => {
      if (revision.isDerived) return
      const previous = index > 0 ? task.history[index - 1] : undefined
      if (previous === undefined) added.set(revision.at, (added.get(revision.at) ?? 0) + 1)
      if (groups.has(task.id)) return
      const isChange =
        previous === undefined ? revision.status !== 'pending' : changesStatusOrDone(previous, revision)
      if (isChange) own.push({ kind: 'change', task, revision, index, previous, isNew: isNewRevision(revision, lastPromptAt), isLatest: false })
    })
    const last = own.at(-1)
    if (last !== undefined) own[own.length - 1] = { ...last, isLatest: true }
    changes.push(...own)
  }
  const batches = [...added].map(([at, count]): TrailEntry => ({ kind: 'added', at, count, isNew: isNewRevision({ at }, lastPromptAt) }))
  const timeOf = (entry: TrailEntry) => (entry.kind === 'change' ? entry.revision.at : entry.at)
  // A sort that keeps order among equals, so a batch's own changes come before its count.
  return [...changes, ...batches].sort((a, b) => timeOf(b) - timeOf(a))
}

export type TreeView = {
  tree: Tree
  progress: number
  isDone: boolean
  status: Exclude<Status, 'retired'>
  parts: Parts
  leaves: Task[]
  active: Task[]
  blocked: Task[]
  counts: { done: number; active: number; pending: number; blocked: number; paused: number }
  newCount: number
}

export function treeView(tree: Tree, lastPromptAt: number | null): TreeView {
  const measure = measureAll(tree.tasks).get(null)
  const leaves = leavesOf(tree)
  const counts = { done: 0, active: 0, pending: 0, blocked: 0, paused: 0 }
  for (const leaf of leaves) if (leaf.status !== 'retired') counts[leaf.status] += 1
  return {
    tree,
    progress: measure?.progress ?? 0,
    isDone: measure?.status === 'done',
    status: measure?.status ?? 'pending',
    parts: measure?.parts ?? { done: 0, active: 0, blocked: 0, rest: 1 },
    leaves,
    active: leaves.filter(task => task.status === 'active'),
    blocked: leaves.filter(task => task.status === 'blocked'),
    counts,
    newCount: trailOf(tree, lastPromptAt).filter(entry => entry.isNew).length,
  }
}

/** `done` as `completed/total`, or undefined when it is the default `[0, 1]`. */
export function doneText(task: Pick<Task, 'done'>): string | undefined {
  return task.done[0] === 0 && task.done[1] === 1 ? undefined : `${task.done[0]}/${task.done[1]}`
}

/**
 * What a row shows at its right for a task: the status label when it is done,
 * blocked or paused, otherwise its `done` figures, or nothing when they are `[0, 1]`.
 */
export function valueText(task: Pick<Task, 'status' | 'done'>, labels: Record<Status, string>): string | undefined {
  return task.status === 'done' || task.status === 'blocked' || task.status === 'paused' ? labels[task.status] : doneText(task)
}

export function selectedTree(record: { trees: readonly Tree[]; selected: string | null }): Tree | undefined {
  return record.trees.find(tree => tree.id === record.selected)
}

/** The tree the pane draws: the one the person chose to show, else the selected one. */
export function shownTree(record: { trees: readonly Tree[]; selected: string | null }, viewedTree: string | null): Tree | undefined {
  return record.trees.find(tree => tree.id === viewedTree) ?? selectedTree(record)
}

/** Whether a leaf of the tree is active: what the motion moves. */
export function hasActiveLeaf(tree: Tree): boolean {
  return leavesOf(tree).some(task => task.status === 'active')
}
