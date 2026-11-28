// The change summary of a `tasks` call, drawn as the card. Adapted from DeepSeek Harness packages/experimental/timeline/src/receipts.ts (MIT).
import { measureAll } from './tasks'
import type { Done, Status, Task, Tree } from './tasks'

/** How many changed tasks a summary lists. */
export const summaryListed = 6

export type SummaryTask = {
  id: string
  title: string
  note: string
  status: Status
  done: Done
  before: number
  after: number
}

export type Summary = {
  title: string
  before: number
  after: number
  /** Whether the tree was done before the batch, for the before figure. */
  wasDone: boolean
  /** How many tasks the batch changed; `tasks` lists the first of them. */
  total: number
  tasks: readonly SummaryTask[]
}

function differs(a: Task, b: Task): boolean {
  return (
    a.parent !== b.parent ||
    a.title !== b.title ||
    a.description !== b.description ||
    a.status !== b.status ||
    a.done[0] !== b.done[0] ||
    a.done[1] !== b.done[1] ||
    a.weight !== b.weight ||
    a.note !== b.note ||
    a.details !== b.details
  )
}

/**
 * The tasks a batch changed: those its patches changed and those it retired
 * through `subtree`; a group moved only by its children is not counted.
 *
 * @returns the summary, or undefined when the batch changed nothing
 */
export function summarize(before: Tree, after: Tree, patched: ReadonlySet<string>): Summary | undefined {
  const old = new Map(before.tasks.map(task => [task.id, task]))
  const changed = after.tasks.filter(task => {
    const previous = old.get(task.id)
    const isRetiredByBranch = task.status === 'retired' && previous !== undefined && previous.status !== 'retired'
    if (!patched.has(task.id) && !isRetiredByBranch) return false
    return previous === undefined || differs(task, previous)
  })
  if (changed.length === 0) return undefined
  const oldMeasures = measureAll(before.tasks)
  const measures = measureAll(after.tasks)
  return {
    title: after.title,
    before: oldMeasures.get(null)?.progress ?? 0,
    wasDone: oldMeasures.get(null)?.status === 'done',
    after: measures.get(null)?.progress ?? 0,
    total: changed.length,
    tasks: changed.slice(0, summaryListed).map(task => ({
      id: task.id,
      title: task.title,
      note: task.note,
      status: task.status === 'retired' ? 'retired' : (measures.get(task.id)?.status ?? task.status),
      done: task.done,
      before: oldMeasures.get(task.id)?.progress ?? 0,
      after: measures.get(task.id)?.progress ?? task.done[0] / task.done[1],
    })),
  }
}
