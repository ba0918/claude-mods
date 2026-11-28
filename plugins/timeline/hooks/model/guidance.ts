// What the mod tells the model: the standing instructions, the state at the start of a turn, the reminder. Adapted from DeepSeek Harness packages/experimental/timeline/src/guidance.ts (MIT).
// The reminder's counting is adapted from DeepSeek Harness packages/experimental/timeline/src/reminders.ts (MIT).
import { measureAll } from './tasks'
import type { Tree } from './tasks'
import type { SessionModel } from './tools'

/** The id of the mod's one system prompt section. */
export const SECTION_ID = 'timeline:planning'

/** The standing instructions: the same text whatever the session holds. */
export const standingInstructions = `## Task planning with timeline

The person runs several sessions side by side and comes back to this one after being away. The timeline panel is how they see what this session is doing and why; work that is not recorded in a tree is invisible to them.

Whenever a request will take more than about three tool calls, record it before your first other tool call: add tasks with mcp__timeline__tasks to the tree whose goal the request continues, or start a tree with mcp__timeline__tree when it begins another goal, stating its purpose in one or two sentences. This applies to follow-up requests in the middle of a session as much as to the first one, and to investigation and operations work as much as to building. Skip it only for a request that needs no more tool calls than that, such as a question you can answer without research or a change of one or two steps. Group work by deliverable and split large steps into checkable child tasks.

Update leaves with mcp__timeline__tasks at meaningful checkpoints, each with a note that says what changed, and revise the tree as the scope changes. Preserve completed work.

Before a final answer on planned work, save progress and call mcp__timeline__pull for that goal. Continue eligible work that is in scope and check again. Recheck blocked dependencies once and record what still blocks. Resume paused work only when the user asks.

Subagents cannot use these tools. Record the work you delegate before delegating it, and record what comes back yourself.`

export const reminderText =
  'Task progress checkpoint: the timeline has had no update for a while, so the person watching the panel cannot see what this session is doing now. Before your next other tool call, record the work in progress with mcp__timeline__tasks (add tasks if the current work has none in the tree), or start a tree with mcp__timeline__tree if this work has none. Skip this only when the work ends in this response.'

/** Told beside the state when the session has a tree and no tree has an unfinished leaf. */
export const finishedTreesText =
  'Every task in these trees is finished, so the panel the person watches shows nothing in progress. If this prompt asks for work of more than about three tool calls, record it before your first other tool call: add tasks with mcp__timeline__tasks to the tree whose goal it continues, or start a tree with mcp__timeline__tree for another goal. Skip this only for a request that needs no more tool calls than that.'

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
