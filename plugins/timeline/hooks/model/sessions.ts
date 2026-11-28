// The session list and the bar's counts of other sessions, from their stored files.
import { isLive } from './stored'
import type { SessionState, StoredFile } from './stored'
import { measureAll } from './tasks'
import type { Parts, Status, Tree } from './tasks'

export type SessionBlock = {
  sessionId: string
  isThisSession: boolean
  state: SessionState
  /** The last segment of the session's working directory. */
  project: string
  /** The newest revision over all of the session's trees (its creation when none). */
  lastChangeAt: number
  tree: { title: string; progress: number; isDone: boolean; status: Exclude<Status, 'retired'>; parts: Parts } | null
  /** The first active leaf's title; undefined when no leaf is active. */
  activeTitle: string | undefined
  blocked: number
  file: StoredFile
}

const stateOrder: readonly SessionState[] = ['awaiting-permission', 'awaiting-input', 'running', 'all-done']

export function projectOf(cwd: string): string {
  const parts = cwd.split(/[\\/]+/).filter(part => part !== '')
  return parts.at(-1) ?? cwd
}

export function lastChangeOf(trees: readonly Tree[]): number {
  let newest = 0
  for (const tree of trees) {
    newest = Math.max(newest, tree.createdAt)
    for (const task of tree.tasks) for (const revision of task.history) newest = Math.max(newest, revision.at)
  }
  return newest
}

/** The ids of the tree's groups: the tasks with a child that is not retired. */
export function groupIdsOf(tree: Tree): Set<string | null> {
  return new Set(tree.tasks.filter(task => task.status !== 'retired').map(task => task.parent))
}

export function leavesOf(tree: Tree) {
  const groups = groupIdsOf(tree)
  return tree.tasks.filter(task => task.status !== 'retired' && !groups.has(task.id))
}

function blockOf(file: StoredFile, isThisSession: boolean): SessionBlock {
  const selected = file.trees.find(tree => tree.id === file.selected)
  const measure = selected === undefined ? undefined : measureAll(selected.tasks).get(null)
  const leaves = selected === undefined ? [] : leavesOf(selected)
  return {
    sessionId: file.sessionId,
    isThisSession,
    state: file.state,
    project: projectOf(file.cwd),
    lastChangeAt: lastChangeOf(file.trees),
    tree:
      selected === undefined || measure === undefined
        ? null
        : { title: selected.title, progress: measure.progress, isDone: measure.status === 'done', status: measure.status, parts: measure.parts },
    activeTitle: leaves.find(task => task.status === 'active')?.title,
    blocked: leaves.filter(task => task.status === 'blocked').length,
    file,
  }
}

/**
 * Every live session with a stored file, this one included: ordered by state
 * (awaiting permission, awaiting input, running, every task done), then the
 * most recently changed first.
 *
 * @param own this session's file as it stands now, or null when it has none
 */
export function sessionList(own: StoredFile | null, others: readonly StoredFile[], now: number): SessionBlock[] {
  const blocks = [
    ...(own === null ? [] : [blockOf(own, true)]),
    ...others.filter(file => file.sessionId !== own?.sessionId && isLive(file, now)).map(file => blockOf(file, false)),
  ]
  return blocks.sort(
    (a, b) => stateOrder.indexOf(a.state) - stateOrder.indexOf(b.state) || b.lastChangeAt - a.lastChangeAt,
  )
}

/** How many other live sessions await permission and await input. */
export function barCounts(own: StoredFile | null, others: readonly StoredFile[], now: number): { awaitingPermission: number; awaitingInput: number } {
  const live = others.filter(file => file.sessionId !== own?.sessionId && isLive(file, now))
  return {
    awaitingPermission: live.filter(file => file.state === 'awaiting-permission').length,
    awaitingInput: live.filter(file => file.state === 'awaiting-input').length,
  }
}
