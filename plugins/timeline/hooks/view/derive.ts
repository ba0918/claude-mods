// What the views show, computed from a session's record: pure.
import { leavesOf } from '../model/sessions'
import { measureAll } from '../model/tasks'
import type { Parts, Revision, Status, Task, Tree } from '../model/tasks'

export type TrailEntry = { task: Task; revision: Revision; isNew: boolean }

/** Whether a revision is new: made after the person's last prompt in that session. */
export function isNewRevision(revision: Revision, lastPromptAt: number | null): boolean {
  return lastPromptAt === null || revision.at > lastPromptAt
}

/** The trail: every revision a patch or a branch retirement made, newest first. */
export function trailOf(tree: Tree, lastPromptAt: number | null): TrailEntry[] {
  const entries: TrailEntry[] = []
  for (const task of tree.tasks) {
    for (const revision of task.history) {
      if (!revision.isDerived) entries.push({ task, revision, isNew: isNewRevision(revision, lastPromptAt) })
    }
  }
  return entries.sort((a, b) => b.revision.at - a.revision.at)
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
