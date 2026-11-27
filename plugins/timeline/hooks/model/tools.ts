// The four tools over a session's trees: input checks, results and errors. Behaviour and wording adapted from DeepSeek Harness packages/experimental/timeline/src/tools.ts (MIT).
import { summarize } from './summary'
import type { Summary } from './summary'
import { applyBatch, limits, measureAll, statuses } from './tasks'
import type { Parts, Patch, Status, Tree } from './tasks'

export type SessionModel = { trees: readonly Tree[]; selected: string | null }

export type ToolOutcome = { text: string; model?: SessionModel; error?: undefined } | { error: string; text?: undefined; model?: undefined }

export const emptyModel: SessionModel = { trees: [], selected: null }

class InputError extends Error {}

function fail(message: string): never {
  throw new InputError(message)
}

type Fields = Record<string, unknown>

function objectOf(input: unknown, allowed: readonly string[]): Fields {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) fail('The input must be an object.')
  for (const key of Object.keys(input)) if (!allowed.includes(key)) fail(`Unknown field "${key}".`)
  return input as Fields
}

function optionalString(fields: Fields, key: string): string | undefined {
  const value = fields[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') fail(`Field "${key}" must be a string.`)
  return value
}

function outcomeOf(run: () => ToolOutcome): ToolOutcome {
  try {
    return run()
  } catch (error) {
    if (error instanceof InputError) return { error: error.message }
    throw error
  }
}

function treeList(model: SessionModel): string {
  return JSON.stringify({
    selectedTree: model.selected,
    trees: model.trees.map(({ id, title }) => ({ id, title })),
  })
}

/**
 * `tree`: start a tree and select it, or select an existing one.
 *
 * @param newId mints the id of a started tree
 */
export function runTree(model: SessionModel, input: unknown, now: number, newId: () => string): ToolOutcome {
  return outcomeOf(() => {
    const fields = objectOf(input, ['action', 'id', 'title', 'description'])
    const action = fields.action
    if (action === 'start') {
      if (fields.id !== undefined) fail('Field "id": tree ids are assigned by timeline; leave it out when starting.')
      const title = optionalString(fields, 'title')
      if (title === undefined || title.trim() === '' || title.length > limits.title)
        fail(`Field "title": a short goal label of 1-${limits.title} characters is required.`)
      const description = optionalString(fields, 'description')
      if (description === undefined || description.trim() === '')
        fail('Field "description": state the purpose of the goal in one or two sentences.')
      if (description.length > limits.treeDescription)
        fail(`Field "description": at most ${limits.treeDescription} characters.`)
      if (model.trees.length >= limits.trees) fail(`A session holds at most ${limits.trees} trees.`)
      const tree: Tree = { id: newId(), title, description, createdAt: now, tasks: [] }
      const next: SessionModel = { trees: [...model.trees, tree], selected: tree.id }
      return { text: treeList(next), model: next }
    }
    if (action === 'select') {
      if (fields.title !== undefined || fields.description !== undefined) fail('Select takes only "id".')
      const id = optionalString(fields, 'id')
      if (id === undefined) fail('Field "id" is required to select a tree.')
      if (!model.trees.some(tree => tree.id === id)) fail(`Unknown tree "${id}".`)
      const next: SessionModel = { ...model, selected: id }
      return { text: treeList(next), model: next }
    }
    return fail('Field "action" must be "start" or "select".')
  })
}

const patchKeys = ['id', 'parent', 'title', 'description', 'status', 'done', 'weight', 'note', 'details', 'subtree'] as const

function patchOf(value: unknown, index: number): Patch {
  const at = `tasks[${index}]`
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(`Field "${at}" must be an object.`)
  const fields = value as Fields
  for (const key of Object.keys(fields)) {
    if (!(patchKeys as readonly string[]).includes(key)) fail(`Unknown field "${at}.${key}".`)
  }
  const text = (key: string): string | undefined => {
    const item = fields[key]
    if (item === undefined) return undefined
    if (typeof item !== 'string') fail(`Field "${at}.${key}" must be a string.`)
    return item
  }
  const id = text('id')
  if (id === undefined) fail(`Field "${at}.id" is required.`)
  const patch: Patch = { id }
  const parent = fields.parent
  if (parent !== undefined) {
    if (parent !== null && typeof parent !== 'string') fail(`Field "${at}.parent" must be a task id or null.`)
    patch.parent = parent
  }
  for (const key of ['title', 'description', 'note', 'details'] as const) {
    const item = text(key)
    if (item !== undefined) patch[key] = item
  }
  const status = fields.status
  if (status !== undefined) {
    if (typeof status !== 'string' || !(statuses as readonly string[]).includes(status))
      fail(`Field "${at}.status" must be one of ${statuses.join(', ')}.`)
    patch.status = status as Status
  }
  const done = fields.done
  if (done !== undefined) {
    if (!Array.isArray(done) || done.length !== 2 || !done.every(item => typeof item === 'number'))
      fail(`Field "${at}.done" must be [completed, total].`)
    patch.done = [done[0] as number, done[1] as number]
  }
  const weight = fields.weight
  if (weight !== undefined) {
    if (typeof weight !== 'number') fail(`Field "${at}.weight" must be a positive number.`)
    patch.weight = weight
  }
  const subtree = fields.subtree
  if (subtree !== undefined) {
    if (typeof subtree !== 'boolean') fail(`Field "${at}.subtree" must be true or false.`)
    patch.subtree = subtree
  }
  return patch
}

/** What a successful `tasks` call answers, as JSON text the model reads. */
export type TasksResult = {
  tree: string
  progress: number
  status: Exclude<Status, 'retired'>
  /** The tree's bar shares after the batch, for the card. */
  parts: Parts
  summary?: Summary
}

/** Reads a `tasks` result back; undefined for text that is not one. */
export function parseTasksResult(text: string): TasksResult | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return undefined
  }
  if (typeof value !== 'object' || value === null) return undefined
  const result = value as Partial<TasksResult>
  if (typeof result.tree !== 'string' || typeof result.progress !== 'number' || typeof result.status !== 'string') return undefined
  const summary = result.summary
  if (summary !== undefined && (typeof summary !== 'object' || summary === null || !Array.isArray(summary.tasks) || typeof summary.total !== 'number'))
    return undefined
  return result as TasksResult
}

/**
 * `tasks`: apply a batch of patches to one tree (default: the selected one),
 * which the call then selects.
 */
export function runTasks(model: SessionModel, input: unknown, now: number): ToolOutcome {
  return outcomeOf(() => {
    const fields = objectOf(input, ['tree', 'tasks'])
    const requested = optionalString(fields, 'tree')
    const list = fields.tasks
    if (!Array.isArray(list) || list.length === 0) fail('Field "tasks" must be a non-empty list of patches.')
    const patches = list.map(patchOf)
    const id = requested ?? model.selected
    if (id === null) fail('There is no tree yet: start one with mcp__timeline__tree first.')
    const tree = model.trees.find(item => item.id === id)
    if (tree === undefined) fail(`Unknown tree "${id}".`)
    const applied = applyBatch(tree, patches, now)
    if (applied.error !== undefined) fail(applied.error)
    const after = applied.tree
    const measured = measureAll(after.tasks).get(null)
    const summary = summarize(tree, after, new Set(patches.map(patch => patch.id)))
    const result: TasksResult = {
      tree: after.id,
      progress: measured?.progress ?? 0,
      status: measured?.status ?? 'pending',
      parts: measured?.parts ?? { done: 0, active: 0, blocked: 0, rest: 1 },
      ...(summary === undefined ? {} : { summary }),
    }
    const next: SessionModel = { trees: model.trees.map(item => (item.id === after.id ? after : item)), selected: after.id }
    return { text: JSON.stringify(result), model: next }
  })
}

function integerIn(fields: Fields, key: string, min: number, max: number, fallback: number): number {
  const value = fields[key]
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    fail(`Field "${key}" must be a whole number from ${min} to ${max}.`)
  return value
}

function treeFor(model: SessionModel, requested: string | undefined): Tree | undefined {
  const id = requested ?? model.selected
  const tree = model.trees.find(item => item.id === id)
  if (requested !== undefined && tree === undefined) fail(`Unknown tree "${requested}".`)
  return tree
}

type Kind = 'group' | 'leaf' | 'retired'

export type ReadableTask = {
  id: string
  parent: string | null
  title: string
  description: string
  kind: Kind
  status: Status
  progress: number
  done?: readonly [number, number]
  weight: number
  note: string
}

export type ReadableTree = { id: string; title: string; description: string; progress: number; status: Status; tasks: ReadableTask[] }

function readable(tree: Tree): ReadableTree {
  const measures = measureAll(tree.tasks)
  const groups = new Set(tree.tasks.filter(task => task.status !== 'retired').map(task => task.parent))
  const overall = measures.get(null)
  return {
    id: tree.id,
    title: tree.title,
    description: tree.description,
    progress: overall?.progress ?? 0,
    status: overall?.status ?? 'pending',
    tasks: tree.tasks.map(task => {
      const kind: Kind = task.status === 'retired' ? 'retired' : groups.has(task.id) ? 'group' : 'leaf'
      const measure = measures.get(task.id)
      return {
        id: task.id,
        parent: task.parent,
        title: task.title,
        description: task.description,
        kind,
        status: task.status === 'retired' ? 'retired' : (measure?.status ?? task.status),
        progress: measure?.progress ?? 0,
        ...(kind === 'leaf' ? { done: task.done } : {}),
        weight: task.weight,
        note: task.note,
      }
    }),
  }
}

/** The `next` values `pull` answers. */
export type PullNext = 'work' | 'recheck-blocked' | 'paused' | 'done' | 'plan'

export type PullResult = {
  tree: { id: string; title: string; progress: number } | null
  next: PullNext
  counts: Record<'active' | 'pending' | 'blocked' | 'paused' | 'done', number>
  tasks: Pick<ReadableTask, 'id' | 'parent' | 'title' | 'status' | 'done' | 'note'>[]
  total: number
  hasMore: boolean
}

function parsed<T>(text: string): T | undefined {
  try {
    return JSON.parse(text) as T
  } catch {
    return undefined
  }
}

/** Reads a `pull` result back. */
export function parsePullResult(text: string): PullResult | undefined {
  return parsed<PullResult>(text)
}

/**
 * `pull`: what remains in a tree (default: the selected one), and the next
 * leaves to work on. Read-only.
 */
export function runPull(model: SessionModel, input: unknown): ToolOutcome {
  return outcomeOf(() => {
    const fields = objectOf(input ?? {}, ['tree', 'limit'])
    const tree = treeFor(model, optionalString(fields, 'tree'))
    const limit = integerIn(fields, 'limit', 1, limits.tasks, 12)
    const view = tree === undefined ? undefined : readable(tree)
    const leaves = view?.tasks.filter(task => task.kind === 'leaf') ?? []
    const counts = { active: 0, pending: 0, blocked: 0, paused: 0, done: 0 }
    for (const leaf of leaves) if (leaf.status !== 'retired') counts[leaf.status] += 1
    const work = [...leaves.filter(task => task.status === 'active'), ...leaves.filter(task => task.status === 'pending')]
    const blocked = leaves.filter(task => task.status === 'blocked')
    const next: PullNext =
      work.length > 0 ? 'work' : blocked.length > 0 ? 'recheck-blocked' : counts.paused > 0 ? 'paused' : leaves.length > 0 ? 'done' : 'plan'
    const candidates = next === 'work' ? work : next === 'recheck-blocked' ? blocked : []
    const result: PullResult = {
      tree: view === undefined ? null : { id: view.id, title: view.title, progress: view.progress },
      next,
      counts,
      tasks: candidates.slice(0, limit).map(({ id, parent, title, status, done, note }) => ({ id, parent, title, status, done, note })),
      total: candidates.length,
      hasMore: candidates.length > limit,
    }
    return { text: JSON.stringify(result) }
  })
}

/**
 * What `read` answers: the tree in full when neither `task` nor a status query
 * is given, else its id, title and progress beside the task or the leaves.
 */
export type ReadResult = {
  selectedTree: string | null
  trees: { id: string; title: string }[]
  tree: ReadableTree | null
  task?: ReadableTask & { details: string; history: Tree['tasks'][number]['history'] }
  leaves?: ReadableTask[]
}

/** Reads a `read` result back. */
export function parseReadResult(text: string): ReadResult | undefined {
  return parsed<ReadResult>(text)
}

function treeHead(view: ReadableTree | null): Pick<ReadableTree, 'id' | 'title' | 'progress'> | null {
  return view === null ? null : { id: view.id, title: view.title, progress: view.progress }
}

const readFilters = ['unfinished', ...statuses] as const

/**
 * `read`: a tree in full (default: the selected one, without selecting
 * another), one task with its history, or the leaves in one status. Read-only.
 */
export function runRead(model: SessionModel, input: unknown): ToolOutcome {
  return outcomeOf(() => {
    const fields = objectOf(input ?? {}, ['tree', 'task', 'status', 'limit'])
    const tree = treeFor(model, optionalString(fields, 'tree'))
    const taskId = optionalString(fields, 'task')
    const status = optionalString(fields, 'status')
    if (taskId !== undefined && (status !== undefined || fields.limit !== undefined))
      fail('Use either "task" or a "status"/"limit" query, not both.')
    if (status !== undefined && !(readFilters as readonly string[]).includes(status))
      fail(`Field "status" must be one of ${readFilters.join(', ')}.`)
    const limit = integerIn(fields, 'limit', 1, 50, 12)
    const base = { selectedTree: model.selected, trees: model.trees.map(({ id, title }) => ({ id, title })) }
    const view = tree === undefined ? null : readable(tree)
    if (status !== undefined || fields.limit !== undefined) {
      const wanted = status ?? 'unfinished'
      const leaves = (view?.tasks ?? []).filter(
        task => task.kind === 'leaf' && (wanted === 'unfinished' ? task.status !== 'done' : task.status === wanted),
      )
      return { text: JSON.stringify({ ...base, tree: treeHead(view), leaves: leaves.slice(0, limit) }) }
    }
    if (taskId !== undefined) {
      const found = view?.tasks.find(task => task.id === taskId)
      const stored = tree?.tasks.find(task => task.id === taskId)
      if (found === undefined || stored === undefined) fail(`Unknown task "${taskId}".`)
      return {
        text: JSON.stringify({
          ...base,
          tree: treeHead(view),
          task: { ...found, details: stored.details, history: stored.history },
        }),
      }
    }
    return { text: JSON.stringify({ ...base, tree: view }) }
  })
}
