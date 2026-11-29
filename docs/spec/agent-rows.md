# agent-rows

What the `agent-rows` mod draws in the rows of the agent list under the prompt, so that a person
who runs several subagents sees at a glance which model each one runs on, how full its context
is, and whether it stopped badly. Claude Code's own row shows the agent's type, what it is
doing, how long it has run and its token count; it does not show the model, the effort or how
much of the context window the tokens are. Repository-wide rules are in
[Repository conventions](repository-conventions.md).

The mod replaces the `body` of the `AgentRow` component. What was observed in a running session
of Claude Code 2.1.332 and what was only read from the type definitions is told apart in
[Not observed](#not-observed).

## Which rows the mod draws

The mod draws a row when all of these hold; otherwise it passes the row on unchanged and Claude
Code draws its own.

- The row has `columns`, the measured width of its body. A surface that does not measure it (the
  desktop app, an editor, a phone) keeps its own row: the columns below depend on a fixed-width
  grid.
- The agent has no `parentId`. A subagent started by another subagent was never seen drawn in
  the list, so how wide its row is could not be observed.

Success: with the mod loaded in a terminal session, every row of a subagent the main
conversation started has the form below. An agent started by a subagent keeps the row it has
without the mod.
Counter-example: replacing the body on a surface that gives no `columns`, where the padding
would be drawn in a proportional font and line up with nothing.

## The row

One row has four groups, in this order, the last three aligned to the right edge:

```
general-purpose  Review storage module            Haiku 5.5 · medium          │ ▏        4% 39.5K  │    11s
Explore          Find every caller of wrapToCel…  Opus 5.5 · high             │ ████▋   78% 156.2K │ 14m 20s
general-purpose  Run the full test suite          Sonnet 5.5 · medium stopped │ █████▌  93% 186.0K │  5m 12s
```

1. **Type and task.** The agent's `type`, dimmed, then two spaces, then the first line of its
   `label` (the words Claude Code's own row shows: the latest progress summary, or the task's
   description). The task is the only part that is cut: when it does not fit, it ends in `…`.
2. **Model and effort.** The model's name, ` · `, the effort.
   - The name is made from the model id: `claude-` and a trailing date are removed, the family
     is capitalised, the remaining hyphens become dots, and a trailing `[1m]` becomes ` 1M`.
     `claude-haiku-4-5-20251001` is `Haiku 4.5`; `claude-opus-5[1m]` is `Opus 5 1M`. An id that
     does not start with `claude-` is shown as it is.
   - The effort is the agent's `effort`; when the agent has none, the effort of its last request
     (`lastRequest.effort`). When there is neither, the name stands alone. When there is no
     model, the group is empty.
   - When `taskStatus` is `failed`, the word `failed` follows in red; when it is `killed`, the
     word `stopped`, which is what Claude Code's own row calls it.
3. **Context gauge.** A bar of 6 cells, the percentage right-aligned in 4 cells, the token
   count dimmed.
   - The percentage is `tokenCount / contextWindowSize`, between 0 and 100, rounded to a whole
     number. The colour follows the number shown.
   - The bar fills in eighths of a cell over a darker track.
   - The bar and the percentage are green below 50, yellow from 50, and bold red from 80.
   - The token count is `39.5K` from 1,000 and `1.2M` from 1,000,000; nothing while it is 0.
   - Without `contextWindowSize` the bar and the percentage are left out and the token count
     stands alone.
4. **Elapsed time.** The time since `startTime`, dimmed: `11s`, `1m 05s`, `1h 02m`. While
   `taskStatus` is neither `pending` nor `running`, it stands still at the value it had when the
   mod last drew the agent as running (or first drew it, if it never did): the agent carries no
   end time, and Claude Code's own row stops counting too.

The groups are separated by a dimmed ` │ `, except type-and-task from model-and-effort, which
are separated by at least two spaces.

Claude Code asks for a row again about every five seconds and when the agent's state changes, so
the gauge and the elapsed time move in steps of about five seconds.

The body uses only SGR colour and intensity codes and never the code that resets everything. A
colour ends with the code that restores the default colour. Dim and bold have one ending code
between them, so where the mod ends a dimmed part it also ends a bold that Claude Code put on the
row; a selected row was still seen brighter than the others.

Control characters are removed from the type and the task: the task is a model's text, and the
body passes escape sequences through. A group that is empty in every row is left out together
with its separator.

Success: a row of a running `claude-sonnet-5-5` agent with 44,756 of 1,000,000 tokens, no
`effort` of its own and a last request at `medium` shows `Sonnet 5.5 · medium`, a bar with one
partial cell, ` 4%` and `44.8K`. A row whose `taskStatus` is `killed` shows `stopped` in red, and
its elapsed time is the same at every later drawing.
Counter-example: showing `claude-sonnet-5-5 · undefined`, or an elapsed time that still counts
up on a row whose agent was stopped.

## Columns

Every column has the same width in all rows the mod draws, so that the eye reads down a column.

- The widths are computed from the agents that have a row on screen: those of `$.agent.list()`
  whose id is in the row's `rowIds`, that have no `parentId`, and whose `status` is not
  `completed`. A finished subagent stays in `rowIds` for tens of seconds after its row is gone;
  counting it would leave padding for a row nobody sees.
- Width is counted in terminal cells: a full-width character is two.
- Each of the type, the model-and-effort group, the token count and the elapsed time is as wide
  as its widest value among those agents. The task takes what is left of `columns`.
- When the task would get fewer than 20 cells, groups are dropped for every row at once, in this
  order: the elapsed time, the context gauge, the model and effort. A group is never dropped for
  one row only.
- Claude Code asks for one row at a time, and a change in one agent (a longer token count, a
  `failed`) can change a width that every row uses. When the widths the mod computes differ from
  the ones it last used, it asks Claude Code to draw the rows again, so that no row keeps the old
  widths until its next turn.
- The row has no trailing spaces.

Success: with three agents whose types are `general-purpose`, `Explore` and `general-purpose`,
the task of every row starts in the same cell, and so do the model, the bar and the elapsed
time; a task written in Japanese shifts nothing. When one of the three finishes and its row
disappears, the next drawing computes the widths from the remaining two. When one agent is
stopped and its row gains `stopped`, the other rows are aligned with it within a second.
Counter-example: a row that drops its gauge because its own task is long while the rows above
and below keep theirs.

## Not built

- Rows of subagents started by other subagents, and rows on surfaces that give no `columns`.
- Settings: which groups to show, the thresholds of the colours, the width of the bar.
- A faster clock than Claude Code's own five seconds for the elapsed time.
- The cost of each agent, and a trend of its token count, both of which the row is given.

## Rejected

- The order of the removed status line (task, gauge, model): it had a name column that the mod
  API does not fill for an ordinary subagent, and it showed neither the type nor the elapsed
  time that Claude Code's own row shows.
- The gauge and the model first, the task last: what the agent is doing moves to the right,
  away from where Claude Code's own row has it.
- Computing the widths from every id in `rowIds`: finished agents stay in it after their rows
  are gone.
- Showing a row as failed by searching the status text for words such as `error` or `cancel`,
  as the removed status line did: `taskStatus` now names the outcome.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- The exact colour values, and the width of the bar (6 cells).
- The 20 cells below which a group is dropped.
- The format of the elapsed time beyond one hour.

## Not observed

Observed in a running session: the replaced body with its colours and the bar's background; three
rows with aligned columns, one of them with a Japanese task; `$.agent.list()` called from the
hook (1 to 4 ms); a `label` that differs from the description; a `killed` row, which stays in the
list for about 30 seconds and which Claude Code's own row shows as `stopped` with a time that no
longer grows; a finished agent that stays in `rowIds`; a nested agent, which is asked for and not
drawn. With the mod itself: when the elapsed time of two rows grew from two cells to three, all
three rows had the new widths in the same screen capture; a stopped row showed `stopped` and a
time that stayed the same; in a terminal 100 columns wide the task was cut with `…` and the
columns stayed aligned; a selected row was brighter than the others.

Written from the type definitions or from the removed status line, not observed:

- A row whose `taskStatus` is `failed`.
- A teammate's row, and an agent that has a `name`.
- A `label` of several lines.
- A model id with a date or with `[1m]`.
- A surface that gives no `columns`.
- A terminal so narrow that a group is dropped.
