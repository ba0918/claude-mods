// What the model reads of the four tools: names, descriptions and input schemas. Wording adapted from DeepSeek Harness packages/experimental/timeline/src/tools.ts (MIT).
import { statuses } from './tasks'

export type ToolName = 'tree' | 'tasks' | 'pull' | 'read'

export type ToolSpec = {
  name: ToolName
  description: string
  inputSchema: Record<string, unknown>
}

const treeSpec: ToolSpec = {
  name: 'tree',
  description:
    'Start and select a task tree for a goal, or select an existing tree. Before the first other tool call of a request that will take more than about three tool calls, reuse the tree for its goal or start one. Add and update its tasks with mcp__timeline__tasks.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['action'],
    properties: {
      action: { type: 'string', enum: ['start', 'select'] },
      id: { type: 'string', description: 'Existing tree id. Required for select. Ids of new trees are assigned on start; do not give one.' },
      title: { type: 'string', description: 'For start: a short goal label, usually 2-5 words, at most 120 characters.' },
      description: {
        type: 'string',
        description: 'For start, required: the purpose of the goal in one or two sentences, at most 320 characters.',
      },
    },
  },
}

const tasksSpec: ToolSpec = {
  name: 'tasks',
  description:
    'Patch tasks in one tree. Send parents and children in the same batch when adding a branch. Groups derive their status and progress from their leaves. The batch is applied whole or not at all; tasks and fields left out stay as they are. The call selects the tree it writes to.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['tasks'],
    properties: {
      tree: { type: 'string', description: 'Existing tree id. Defaults to the selected tree.' },
      tasks: {
        type: 'array',
        minItems: 1,
        description: 'Non-empty batch. New tasks need id and title; updates need id and the changed fields.',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id'],
          properties: {
            id: { type: 'string', description: 'Task id, unique in the tree, 1-80 characters, for example check-save. Reuse it for updates.' },
            parent: {
              type: ['string', 'null'],
              description: 'Parent task id in this tree. Leave it out to keep the parent; null moves the task to the top level.',
            },
            title: { type: 'string', description: 'Required for new tasks: 1-120 characters.' },
            description: { type: 'string', description: 'Task scope, at most 320 characters.' },
            status: {
              type: 'string',
              enum: [...statuses],
              description:
                'Leaf state. pending: not started; paused: deferred; blocked: waiting for something outside your control; retired: removed from the plan. Leave it out for groups unless retiring a branch with subtree: true.',
            },
            done: {
              type: 'array',
              items: { type: 'number' },
              minItems: 2,
              maxItems: 2,
              description:
                'Leaf only. [completed, total] with 0 <= completed <= total and total > 0. Without status it sets pending, active or done. Status done completes all units.',
            },
            weight: {
              type: 'number',
              description:
                'Effort relative to its siblings, top-level tasks included; positive, fractions allowed, default 1. A group keeps its share when its work is split into children.',
            },
            note: {
              type: 'string',
              description:
                'The result or reason of this change, at most 400 characters; say what changed. Required when changing status, done, parent or weight of an existing task, and when entering paused, blocked or retired.',
            },
            details: {
              type: 'string',
              description: 'The result, evidence, limits and effect on the goal in 2-4 self-contained sentences, at most 4000 characters.',
            },
            subtree: { type: 'boolean', description: 'With status retired, retire every descendant too.' },
          },
        },
      },
    },
  },
}

const pullSpec: ToolSpec = {
  name: 'pull',
  description:
    'Check what remains before giving a final answer on planned work. Returns active and pending leaves (active first), or blocked leaves when none can run, and a next value: work, recheck-blocked, paused, done or plan. Paused leaves are counted but never suggested. Read-only.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      tree: { type: 'string', description: 'Existing tree id. Defaults to the selected tree; does not select it.' },
      limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Most candidates to return. Default 12.' },
    },
  },
}

const readSpec: ToolSpec = {
  name: 'read',
  description:
    'Read a tree in full with the list of trees, one task with its history, or the leaves in one status. Read-only; never changes the selected tree.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      tree: { type: 'string', description: 'Existing tree id to read without selecting it. Defaults to the selected tree.' },
      task: { type: 'string', description: 'Task id: returns its fields and history. Cannot be combined with status or limit.' },
      status: {
        type: 'string',
        enum: ['unfinished', ...statuses],
        description: 'Leaf filter; unfinished means neither done nor retired.',
      },
      limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Most leaves in a status query, 1-50. Default 12.' },
    },
  },
}

export const toolSpecs: readonly ToolSpec[] = [treeSpec, tasksSpec, pullSpec, readSpec]

/** The name the model calls a tool of this mod by. */
export function toolId(name: ToolName): `mcp__timeline__${ToolName}` {
  return `mcp__timeline__${name}`
}
