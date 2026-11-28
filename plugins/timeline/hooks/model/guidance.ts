// What the mod tells the model: the standing instructions, the state at the start of a turn, the reminder. Adapted from DeepSeek Harness packages/experimental/timeline/src/guidance.ts (MIT).
// The reminder's counting is adapted from DeepSeek Harness packages/experimental/timeline/src/reminders.ts (MIT).
import { measureAll } from './tasks'
import type { Tree } from './tasks'
import type { SessionModel } from './tools'

/** The id of the mod's one system prompt section. */
export const SECTION_ID = 'timeline:planning'

/** The standing instructions: the same text whatever the session holds. */
export const standingInstructions = `## Task planning with timeline

Before substantive multi-step work, reuse the goal's tree or start one with mcp__timeline__tree, stating its purpose in one or two sentences. Group work by deliverable and split large steps into checkable child tasks.

Update leaves with mcp__timeline__tasks at meaningful checkpoints, each with a note that says what changed, and revise the tree as the scope changes. Preserve completed work.

Before a final answer on planned work, save progress and call mcp__timeline__pull for that goal. Continue eligible work that is in scope and check again. Recheck blocked dependencies once and record what still blocks. Resume paused work only when the user asks.

Subagents cannot use these tools. Record the work you delegate before delegating it, and record what comes back yourself.`

export const reminderText =
  'Task progress checkpoint: save the changes to the current goal’s tree with mcp__timeline__tasks, or start a tree if this multi-step goal has none. Use mcp__timeline__pull when choosing the next task.'

/** Told beside the state when no tree has an unfinished leaf. */
export const finishedTreesText =
  'No tree has an unfinished task. If this prompt continues one of these goals, add tasks to that tree with mcp__timeline__tasks. If it starts another multi-step goal, start a new tree with mcp__timeline__tree. For a single-step request, leave the trees as they are.'

/** Told beside the prompt, in place of the state, when the session has no tree. */
export const noTreeText =
  'Timeline: this session has no tree, so the panel the person watches is empty. If this prompt asks for work of more than about three tool calls, start a tree with mcp__timeline__tree before your first other tool call. Skip this only for a request that needs no more tool calls than that.'

export const storageUnavailableText =
  'Timeline storage is unavailable for this session. Continue the ordinary work and do not create a replacement tree; the timeline tools will return an error.'

const CONTEXT_LEAVES = 12
const CONTEXT_NOTE = 160

function unfinishedLeaves(tree: Tree) {
  const parents = new Set(tree.tasks.filter(task => task.status !== 'retired').map(task => task.parent))
  return tree.tasks.filter(task => !parents.has(task.id) && task.status !== 'done' && task.status !== 'retired')
}

/**
 * The block attached beside the person's prompt: with no tree, the sentence
 * about starting one; else every tree in short, and the selected tree's first
 * unfinished leaves with the groups above them.
 */
export function turnContext(model: SessionModel): string {
  if (model.trees.length === 0) return noTreeText
  const trees = model.trees.map(tree => {
    const leaves = unfinishedLeaves(tree)
    const summary = {
      id: tree.id,
      title: tree.title,
      status: measureAll(tree.tasks).get(null)?.status ?? 'pending',
      unfinished: leaves.length,
    }
    if (tree.id !== model.selected) return summary
    const shown = leaves.slice(0, CONTEXT_LEAVES)
    const byId = new Map(tree.tasks.map(task => [task.id, task]))
    const groups = new Set<string>()
    for (const leaf of shown) {
      let parent = leaf.parent
      while (parent !== null && !groups.has(parent)) {
        groups.add(parent)
        parent = byId.get(parent)?.parent ?? null
      }
    }
    return {
      ...summary,
      groups: tree.tasks
        .filter(task => groups.has(task.id))
        .map(({ id, parent, title }) => ({ id, ...(parent === null ? {} : { parent }), title })),
      tasks: shown.map(({ id, parent, title, status, done, note }) => ({
        id,
        ...(parent === null ? {} : { parent }),
        title,
        status,
        ...(done[0] === 0 && done[1] === 1 ? {} : { done }),
        ...(note === '' ? {} : { note: note.slice(0, CONTEXT_NOTE) }),
      })),
    }
  })
  const state = `Current timeline plan (state at the start of this turn, not a new request): ${JSON.stringify({ selectedTree: model.selected, trees })}`
  return trees.every(tree => tree.unfinished === 0) ? `${state}\n${finishedTreesText}` : state
}

/** The built-in task tools the mod takes out of the session's tool list. */
export const builtinTaskTools: ReadonlySet<string> = new Set(['TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet'])

/** Whether a submitted prompt is the person's own. */
export function isPersonsPrompt(e: { command?: unknown; isMeta?: true; origin: { kind: string } }): boolean {
  return e.command === undefined && e.isMeta !== true && ['composer', 'bridge', 'sdk'].includes(e.origin.kind)
}
