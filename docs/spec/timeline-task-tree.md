# timeline: task tree

The `timeline` mod gives a session a task tree the model maintains, so that a person who runs
several sessions and comes back after a while can see what each one is doing, for what purpose,
and how it got there. This document covers the tree itself: where the mod works, the task model,
the tools, how the model is guided, and the settings. What is stored is in
[timeline: storage](timeline-storage.md); what the person sees is in
[timeline: display](timeline-display.md). Terms are in the [glossary](../../CONTEXT.md).

The task model, its computations and the guidance are adapted from the Timeline package of
DeepSeek Harness (`packages/experimental/timeline`, version 0.2.3-alpha.2, MIT).

## Where the mod works

The mod works in interactive sessions and in `-p` or SDK runs. It does nothing in a
[child session](../../CONTEXT.md): when the environment variable `CLAUDE_CODE_CHILD_SESSION` is
set to a non-empty value at session start, the mod registers no tool, adds no guidance, draws
nothing and writes no file.

Success: with the variable unset, the four tools are in the session's tool list; with it set to
`1`, none of them is, no system prompt section of the mod is added, the bar and pane hooks draw
nothing, and no file write is made during a turn.
Counter-example: a child session that records the work its parent already records, and appears
in the parent's [session list](timeline-sessions.md#session-list).

`CLAUDE_CODE_CHILD_SESSION` is not a documented interface. If Claude Code stops setting it, the
mod works in child sessions too; nothing else changes.

## Task model

A session holds up to 30 trees; one of them is the selected tree. A tree holds up to 500 tasks,
retired ones included.

| Tree field | Rule |
|---|---|
| `id` | Assigned by the mod, never by the model. |
| `title` | 1–120 characters. |
| `description` | The purpose of the goal: 1–320 characters. Required. |

| Task field | Rule |
|---|---|
| `id` | Chosen by the model, 1–80 characters, unique in its tree, reused for updates. |
| `parent` | Another task's `id` in the same tree, or none for a top-level task. |
| `title` | 1–120 characters. |
| `description` | Up to 320 characters. |
| `status` | `pending`, `active`, `paused`, `blocked`, `done` or `retired`. |
| `done` | `[completed, total]` with `0 ≤ completed ≤ total` and `total > 0`. Default `[0, 1]`. |
| `weight` | A positive number: effort relative to its siblings. Default 1. |
| `note` | Up to 400 characters: the result or the reason of the latest change. |
| `details` | Up to 4000 characters. |
| `history` | One revision per change (see [History](#history)). |

Tasks keep the order in which they were added to the tree; "first" below means first in that
order.

- A **group** is a non-retired task with at least one non-retired child.
- A **leaf** is a non-retired task that is not a group.
- A retired task is neither; it counts toward nothing but the 500-task limit.
- **Unfinished** means neither `done` nor `retired`.

The Harness fields for remaining time and for serial or parallel execution are not carried over.

### Applying a batch of patches

A patch names a task `id` and any of `parent`, `title`, `description`, `status`, `done`,
`weight`, `note`, `details`, plus `subtree`. A field left out keeps its value; a task left out
is unchanged. A patch for an unknown `id` adds a task.

A batch is applied whole or not at all. It is refused, leaving the tree unchanged, when any of
these holds:

- Two patches name the same task, or a new task has no title.
- `completed` exceeds `total`; a `pending` task has `completed > 0`.
- A patch changes `status`, `done`, `parent` or `weight` of an existing task without a non-blank
  `note`.
- A task enters `paused`, `blocked` or `retired` without a non-blank `note`.
- A retired task is patched without an explicit `status`.
- A parent does not exist, or the parents form a cycle.
- A non-retired task would sit under a retired parent.
- A patch sets `status` or `done` on a group, other than `status: retired` with `subtree: true`.
- `subtree: true` comes without `status: retired`.
- The tree would exceed its task limit.

Effects:

- When `done` is given without `status`, the status follows it: `done` when
  `completed = total`, `active` when `completed > 0`, otherwise `pending`.
- A task set to `done` gets `completed = total`.
- `status: retired` with `subtree: true` retires the task and every descendant. Only the patched
  task needs the note.
- A task that becomes a group has its `done` reset to `[0, 1]`; its status is from then on the
  derived one. A group that loses its last non-retired child becomes a leaf with the status it
  last derived and `done` `[0, 1]`.

Success: a batch whose second patch is invalid leaves the first patch unapplied and returns an
error that names the task and the rule.
Counter-example: marking a task `blocked` with an empty note; the pane would show a blocked task
with no reason.

### Progress and derived status

- A leaf's progress is `completed / total`, or 1 when it is `done`.
- A group's progress is the weighted mean of its non-retired children's progress, each child
  weighted by `weight`. While the group is not `done`, its progress is capped at 0.9999.
- A group's status is derived from its non-retired children: `done` when all are `done`; else
  `active` when any is `active`; else `blocked` when any is `blocked`; else `paused` when any is
  `paused`; else `pending`.
- A tree's progress and status are computed the same way over its non-retired top-level tasks.
  A tree with none has progress 0 and status `pending`.

Success: a top level with a `done` task of weight 3 and a `pending` task of weight 1 has
progress 0.75; splitting the weight-3 task into two children, one done, gives 0.375.
Counter-example: counting leaves equally, which reports 50% in the first case.

### History

Each applied change to a task appends one revision: the time, and the task's title, parent,
status, progress, `done`, weight and note after the change, with its progress before the change.
A patch that changes none of these appends none. A group whose derived status or progress
changed because of its children gets a revision in the same write, and so does each task retired
through `subtree`.

Success: after two updates to a leaf, the leaf has two more revisions, in time order, each with
the note given in that update.
Counter-example: storing only the latest note, which leaves a task's history without the reasons for its changes.

## Tools

The model sees four tools, named `mcp__timeline__tree`, `mcp__timeline__tasks`,
`mcp__timeline__pull` and `mcp__timeline__read`. All four are in the tool list from the first
request of the main conversation, not behind tool search. Their descriptions and results are in
English.

A subagent is not offered these tools, and a call one makes anyway is refused. The main
conversation records what it delegates and what comes back.

Success: in a tool offer that carries an agent id, each of the four tools is answered as not
offered, both for the list and for a call.
Counter-example: two subagents patching the same tree with no guidance on its rules.

A tool call that was already applied (same tool-use id) is not applied again; it returns the
result of the first application.

Success: answering the same `tasks` call twice leaves one revision per changed task, not two.

### `tree`

- `action: "start"` with `title` and `description` creates a tree and selects it. A missing or
  blank `description` is refused with an error that asks for the purpose in one or two
  sentences. An `id` in the input is refused. A tree beyond the limit is refused.
- `action: "select"` with `id` selects an existing tree. An unknown `id` is refused.
- The result names the selected tree and lists every tree's `id` and `title`.

Success: `start` without `description` returns an error and creates nothing.
Counter-example: a tree whose purpose is empty, so the pane has nothing to show at its top.

### `tasks`

- Input: `tasks`, a non-empty batch of patches, and an optional `tree` (default: the selected
  tree). The call selects the tree it writes to.
- With no tree to write to, it is refused with an error that says to start one.
- The batch is applied by [Applying a batch of patches](#applying-a-batch-of-patches).
- The result gives the tree's `id`, its progress and its status.
- The result also carries a change summary for the [card](timeline-display.md#card): the tree's
  title; its progress before and after; the number of tasks the batch changed; and, for the
  first six of them, the title, note, status, `done`, and progress before and after. A batch
  that changes nothing carries no summary.

Success: a batch that completes one leaf and adds one returns a summary with a count of 2 and
both tasks; the same batch sent again under a new tool-use id returns no summary.

### `pull`

Read-only. For a tree (default: the selected one) it returns the number of leaves in each
status, a `next` value, and up to `limit` (default 12) candidate leaves.

| `next` | When | Candidates |
|---|---|---|
| `work` | some leaf is `active` or `pending` | those leaves, `active` before `pending` |
| `recheck-blocked` | otherwise, some leaf is `blocked` | the blocked leaves |
| `paused` | otherwise, some leaf is `paused` | none |
| `done` | otherwise, the tree has a leaf | none |
| `plan` | the tree has no leaf, or there is no tree | none |

Success: a tree with one `blocked` and one `paused` leaf returns `recheck-blocked` with the
blocked leaf only; a tree whose only tasks are retired returns `plan`.
Counter-example: suggesting a paused leaf as the next work.

### `read`

Read-only.

- Without arguments: the selected tree in full (each task with its status, progress, and whether
  it is a group or a leaf) and the list of all trees. With no tree, an empty list and no tree.
- `tree`: reads that tree without selecting it.
- `task`: that task's fields and history, looked up in `tree` or else in the selected tree.
- `status` (`unfinished` or one status) and `limit` (1–50, default 12): matching leaves only.
- `task` together with `status` or `limit` is refused.

Success: `read` with `tree` set to another tree's id leaves the selected tree unchanged.

## Guiding the model

### Standing instructions

The mod adds one section to the system prompt of the main conversation. Its text does not
depend on the session's trees. It tells the model: that the person reads the timeline to see
what the session is doing, so work that is not in a tree is invisible to them; to record a
request that will take more than about three tool calls before the first other tool call, by
adding tasks to the tree whose goal it continues or by starting a tree, with the purpose in one
or two sentences, for another goal; that this holds for a follow-up request in the middle of a
session and for investigation and operations work as much as for building, and is skipped only
for a request that needs no more tool calls than that, such as a question answered without
research or a change of one or two steps; to group work by deliverable and split large
steps; to update leaves at meaningful checkpoints with a note that says what changed; to call
`pull` before a final answer on planned work and continue eligible work; to record delegated
work and its result itself.

Success: the composed system prompt has exactly one section whose id starts with `timeline:`,
and its text is the same before and after a tree is created.
Counter-example: putting the current tree into that section, which would change the sent prompt
every turn.

### State at the start of a turn

When the person submits a prompt and the session has a tree, the mod attaches the current state
as context beside the prompt: the selected tree's id; every tree's id, title, status and number
of unfinished leaves; and, for the selected tree, its first 12 unfinished leaves (with `id`,
`parent`, `title`, `status`, `done` when not `[0, 1]`, and the note cut to 160 characters)
together with the groups above them.

When the session has a tree and no tree has an unfinished leaf, the context also tells the model
what to do with the prompt it accompanies: when the prompt asks for work of more than about
three tool calls, record it before the first other tool call, by adding tasks to the tree whose
goal the prompt continues or by starting a tree for another goal; skip this only for a request
that needs no more tool calls than that. A tree with no task, or whose tasks are all `done` or
`retired`, has no unfinished leaf. While any tree has an unfinished leaf, the context carries no
such sentence.

With no tree, there is no state to attach, and the mod attaches one sentence instead: when the
prompt asks for work of more than about three tool calls, start a tree before the first other
tool call; skip this only for a request that needs no more tool calls than that.

Success: a prompt submitted in a session with a tree of two unfinished leaves carries a context
block naming both, without the sentence about finished trees; in a session whose only tree has
every leaf `done`, the block carries that sentence; in a session with no tree, the prompt
carries the sentence about starting a tree and no state.
Counter-example: a turn after compaction in which the model starts a second tree for the same
goal because it no longer sees the first.
Counter-example: a session whose trees are all finished, in which the person keeps asking for
follow-up work and the model records none of it because the state it was given only says that
everything is done.
Counter-example: a session with no tree whose earlier turns show work done without the
timeline, in which the model goes on working that way because nothing beside the prompt tells
it otherwise.

### Reminder

The mod counts the model requests of the main conversation since the last successful `tasks`
or `tree` call. The count runs across turns: a new turn does not start it again. Subagent
requests are not counted.

Once the count has reached the [configured number](#settings), the first response that asks for
tools, none of them `tasks` or `tree`, has one reminder to save progress to the tree attached to
its tool results, and the count starts again. A response that asks for no tool, or that calls
`tasks` or `tree`, carries no reminder and does not start the count again; a `tasks` or `tree`
call that succeeds starts it again, so no reminder follows it.

The count is not stored: a session that is started again or resumed counts from zero.

Success: with the setting at 3, a third request that asks for a tool other than `tasks` and
`tree`, with no successful `tasks` or `tree` call before it, is followed by a tool result that
carries the reminder; a successful `tasks` or `tree` call before it prevents the reminder.
Success: with the setting at 3, two turns of two requests each, every request asking for a
tool other than `tasks` and `tree`, carry the reminder in the second turn.
Counter-example: a run of short turns that ask for tools other than `tasks` and `tree`, each
turn below the configured number, in which the reminder never appears however long the run is.

### Built-in task tools

When the session's tool list contains `TodoWrite`, `TaskCreate`, `TaskUpdate`, `TaskList` or
`TaskGet`, the mod removes them, unless the setting to keep them is on. If Claude Code keeps a
tool the mod removed, the mod does nothing further about it.

Success: given a tool list that contains `TodoWrite` and `Bash`, the mod's answer contains
`Bash` and not `TodoWrite`; with the setting on, it contains both.

These tools were not present in the environment this was specified in, so the effect in a
session that has them was not observed.

### Not prompting to continue

The mod never adds a message of its own when a turn ends with work left. Continuing is asked for
only in the standing instructions.

## Settings

Five fields, shown in `/config`:

| Field | Values | Default |
|---|---|---|
| Language of the interface | `en`, `ja` | `en` |
| Keep built-in task tools | on, off | off |
| Open the pane automatically | on, off | on |
| Requests before a reminder | a positive integer | 24 |
| Animate while working | on, off | on |

Two more fields, for reports, are in [timeline: reports](timeline-reports.md#settings).

The language field changes [interface text](timeline-look.md#language) only. The mod never
tells the model which language to write task text in.

## Verification

Requirements here are checked with `claude plugin test` and `claude plugin validate`: the task
computations as pure functions, the tools and hooks through the test kit.

## Not built

- A person changing tasks from the interface: discussions, priorities, pause and continue
  requests.
- Importing and exporting a tree.
- Instructions for subagents (a system prompt hook is not raised for them).
- Messages between sessions.

## Rejected

- A reduced task model (four statuses, one tree, no weights): notes and history are what a
  returning person reads, and weights are what makes progress meaningful.
- Leaving the built-in task tools in place: the record would split between two places.
- Making the tree's purpose optional: a session whose model left it out would show no purpose.
- Working only in interactive sessions, or in every session: a long `-p` run should appear in
  the session list, and a child session duplicates its parent's record.
- Prompting once to continue when a turn ends with work left: it would push on when the model
  stopped to ask the person something.
- Letting subagents use the tools: they cannot be given the rules, and their writes would
  collide.
- Requiring the task-text language from a setting: tasks would be written in a language other
  than the conversation's.
- Including timed reports in this piece of work, or never building them: the trail with notes
  was tried first. The trail has since left the pane's main view
  ([display, Rejected](timeline-display.md#rejected)), and reports are specified in
  [timeline: reports](timeline-reports.md).
- Attaching nothing beside the prompt in a session with no tree, and leaving the start of a
  tree to the standing instructions: once a session's earlier turns show work done without the
  timeline, the model keeps working that way. Measured with Claude Opus 5.5 on a follow-up
  request in such a session: 0 of 3 runs recorded the work with the standing instructions alone,
  however firmly worded, and 3 of 3 with the sentence beside the prompt.
- Recording only "substantive multi-step work": the model judged most follow-up requests not to
  qualify. A count of tool calls is something it can estimate before starting.
- Starting the reminder's count again at each turn, as the Harness does: in a run of short turns
  the count never reaches the configured number, and follow-up work after the trees are finished
  goes unrecorded.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change, or
because it carries the Harness behaviour over as it is:

- The wording of the standing instructions, the reminder and the tool descriptions.
- The reminder being attached to a tool result, and the count restarting after it.
- A successful `tree` call starting the count again, like a successful `tasks` call.
- What the state at the start of a turn holds (12 leaves, notes cut to 160 characters), and the
  wording of the sentences about finished trees and about a session with no tree.
- Model-facing text being English only.
