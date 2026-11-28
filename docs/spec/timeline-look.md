# timeline: look

The rules every view of the `timeline` mod shares: icons, colours and labels, the language,
how rows with a value at their right are laid out, which changes are new, and what moves. The
views themselves, the bar, the pane and the card, are in [timeline: display](timeline-display.md);
the session list is in [timeline: sessions](timeline-sessions.md). Terms are in the
[glossary](../../CONTEXT.md).

## Icons, colours and labels

| Meaning | Icon | Colour (theme key) |
|---|---|---|
| Task done | `✓` | `success` |
| Task active | `▶` | `suggestion` |
| Task pending | `·` | dimmed |
| Task blocked | `!` | `warning`, bold |
| Task paused | `‖` | `inactive` |
| Task retired | `×` | dimmed |
| New change | `●`, `▌` at the left of a row under Recent, and the colour of a new report's rule | `claude` |
| Session awaiting permission | `?` | `warning`, bold |
| Session awaiting input | `❯` | `suggestion` |
| Session running | `▶` | `suggestion` |
| Session with every task done | `✓` | `success` |
| Working (animated, see [Motion](#motion)) | `⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏` in turn | `suggestion` |

- Colours are theme keys, never fixed values, so they follow the person's theme.
- Among the task icons, and among the session icons, no two are the same, so no state is told
  apart by colour alone. `▶` and `✓` are shared between a task and a session because they mean
  the same thing at both levels.
- `·` is used only as the pending icon, never as a separator.

| Label | `en` | `ja` |
|---|---|---|
| Done | `done` | `完了` |
| Active | `active` | `作業中` |
| Pending | `pending` | `未着手` |
| Blocked | `blocked` | `待ち` |
| Paused | `paused` | `一時停止` |
| Retired | `retired` | `取りやめ` |
| Tasks | `Tasks` | `タスク` |
| Recent | `Recent` | `最近の変更` |
| Tasks done (in the overview, after `n/m`) | `tasks done` | `タスク完了` |
| Now (the note of a task neither done nor blocked) | `Now` | `いまの状況` |
| Result (the note of a done task) | `Result` | `結果` |
| Blocked on (the note of a blocked task) | `Blocked on` | `待っている理由` |
| New | `new` | `新着` |
| This session | `This session` | `このセッション` |
| All sessions | `All sessions` | `全セッション` |
| Others | `others` | `ほか` |
| Running | `running` | `実行中` |
| Awaiting input | `awaiting input` | `入力待ち` |
| Awaiting permission | `awaiting permission` | `許可待ち` |
| Every task done | `all done` | `全タスク完了` |
| Started (a pending task became active) | `started` | `開始` |
| Resumed (any other task became active) | `resumed` | `再開` |
| Note (a revision that changed only the note) | `note` | `メモの更新` |
| Trees | `Trees` | `ツリー` |
| Reports | `Reports` | `レポート` |
| No activity (a gap between reports) | `no activity` | `活動なし` |
| Report failed | `report failed` | `レポートの作成に失敗` |
| 15-minute report | `15 min report` | `15分のレポート` |
| 1-hour report | `1 h report` | `1時間のレポート` |
| Changes (after the number, in report details) | `changes` | `件の変更` |
| Progress | `Progress` | `進捗` |
| Open questions | `Open questions` | `未確定事項` |
| Things you can do | `Things you can do` | `協力できること` |
| Included reports | `Included reports` | `含まれるレポート` |

Success: with the language set to `ja`, the pane's section headings read `タスク`, `最近の変更`;
with `en`, `Tasks`, `Recent`.
Counter-example: telling active from pending by a half-filled and an empty circle, which could
not be told apart at terminal size.

### Percentages and bars

- A percentage is the progress times 100, rounded down to a whole number. A tree or group that
  is not `done` never shows 100.
- A progress bar is one row. Its done share is the progress. The rest is divided among active,
  blocked and other unfinished leaves in proportion to the weighted unfinished part of the
  leaves in each status. The done, active and blocked shares are drawn with `━` in their
  colours, in that order; the remainder with `─`, dimmed.

Success: a tree at progress 0.9999 shows `99%`; a tree whose only leaf is pending shows a bar of
`─` only.

## Language

Every text the mod draws comes from one of two dictionaries, `en` and `ja`, chosen by the
[language setting](timeline-task-tree.md#settings). Task titles, notes and purposes are shown as
the model wrote them.

## Rows are table rows

Wherever a row has a value at its right (a status label, `done`, a time, a bar and percentage),
the row is laid out in columns, so that a section reads as a table:

- The right value ends at the right edge of the row. Within one section the right column has one
  width, so every right value ends at the same cell and every small bar starts at the same cell.
- The left text (a title, a note) takes the room that is left and is cut to it, ending with `…`
  when cut. It never wraps and never pushes the right value.
- Widths are counted in terminal cells: an East Asian wide or fullwidth character is 2 cells, a
  character the terminal gives no cell (a combining mark, a zero-width space or joiner, a
  variation selector) is 0, and any other character is 1.
- A line that belongs to the row above it (a note under a title) starts at the cell where that
  row's title starts.

Success: under Recent, with titles of different lengths, one of them longer than the row, every
change text ends at the same cell and the long title ends with `…`.
Counter-example: the value drawn directly after its title, so the column is ragged and has to be
searched for on every row.

Where a row shows a task's value at its right, in the bar and the card alike: a task that is
done, blocked or paused shows its status label; any other task shows its `done` figures (`n/m`)
when they are not `[0, 1]`, and nothing otherwise. The pane's Tasks section and task details
write the status label on every leaf, as [the pane](timeline-display.md#this-session-docked)
states.

## New changes

A [new change](../../CONTEXT.md) is a revision of a leaf made after the person's last prompt in
that session. Submitting a prompt makes every earlier change not new.

Success: two leaf updates during a turn show as two new changes; after the next prompt is
submitted, none shows as new.
Counter-example: marking by whether the pane was open, which the mod cannot know was looked at.

## Motion

While a turn of the main conversation is in progress, and the setting to animate is on:

- the icon of every active leaf, in the bar and the Tasks section, is replaced by the
  working icon, which steps through its frames;
- one brighter cell travels along the active share of the tree's progress bar, in the bar
  above the prompt and in the pane. The small bars of groups and of the session list are still.

When no turn is in progress, or the setting is off, nothing moves: active leaves show `▶` and
bars are still. Nothing else is animated, and no information is carried by motion alone: the
session state badge says the same thing in words.

Success: with a turn in progress the first active leaf's icon is one of the working frames and
differs between two drawings a few frames apart; after the turn ends it is `▶`; with the setting
off it is `▶` throughout.
Counter-example: a pane that looks the same whether the model is working or stopped.

## Rejected

- Showing `1/1` for a finished task: the label says it better.
- Values drawn directly after their titles: the columns were ragged.
- Animating more than the working icon and the bar (new changes fading in, a blinking badge):
  motion is kept for the one fact that something is running now.
- Not marking new changes: a returning person would have to find the place by the clock.
- `‖` for both a paused task and a session awaiting input, or a wholly separate icon set for
  sessions: one icon had two meanings in the first, and the second adds icons to learn.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- The wording of texts beyond the label table, and the form of relative times.
