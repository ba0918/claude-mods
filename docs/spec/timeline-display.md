# timeline: display

What a person sees of the `timeline` mod: a bar above the prompt, a pane, a card for each task
update, and a list of the live sessions. Its purpose is that someone returning to a session
after a while can tell at a glance what it is doing, why, and what happened meanwhile, and can
see the same for their other sessions, in the [session list](timeline-sessions.md). The data comes from
[timeline: task tree](timeline-task-tree.md) and [timeline: storage](timeline-storage.md). Terms
are in the [glossary](../../CONTEXT.md).

The examples below show arrangement, not exact spacing or wording. What is fixed is stated in the
text and in [Icons, colours and labels](#icons-colours-and-labels). "The tree" means the
session's selected tree unless the pane is [showing another one](#operations).

## Icons, colours and labels

| Meaning | Icon | Colour (theme key) |
|---|---|---|
| Task done | `✓` | `success` |
| Task active | `▶` | `suggestion` |
| Task pending | `·` | dimmed |
| Task blocked | `!` | `warning`, bold |
| Task paused | `‖` | `inactive` |
| Task retired | `×` | dimmed |
| New change | `●`, and `▌` at the left of a trail entry | `claude` |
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
| Now | `Now` | `いま` |
| Trail | `Trail` | `経緯` |
| Plan | `Plan` | `計画` |
| New | `new` | `新着` |
| This session | `This session` | `このセッション` |
| All sessions | `All sessions` | `全セッション` |
| Others | `others` | `ほか` |
| Running | `running` | `実行中` |
| Awaiting input | `awaiting input` | `入力待ち` |
| Awaiting permission | `awaiting permission` | `許可待ち` |
| Every task done | `all done` | `全タスク完了` |
| Tasks added | `tasks added` | `件のタスクを追加` |
| Started (a trail entry for a task that became active) | `started` | `開始` |
| Trees | `Trees` | `ツリー` |

Success: with the language set to `ja`, the pane's section headings read `いま`, `経緯`, `計画`;
with `en`, `Now`, `Trail`, `Plan`.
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

Success: in a trail with titles of different lengths, one of them longer than the row, every
change text ends at the same cell and the long title ends with `…`.
Counter-example: the value drawn directly after its title, so the column is ragged and has to be
searched for on every row.

Where a row shows a task's value at its right, in the bar, the Now section, the plan and the
card alike: a task that is done, blocked or paused shows its status label; any other task shows
its `done` figures (`n/m`) when they are not `[0, 1]`, and nothing otherwise.

## New changes

A [new change](../../CONTEXT.md) is a revision of a leaf made after the person's last prompt in
that session. Submitting a prompt makes every earlier change not new.

Success: two leaf updates during a turn show as two new changes; after the next prompt is
submitted, none shows as new.
Counter-example: marking by whether the pane was open, which the mod cannot know was looked at.

## Motion

While a turn of the main conversation is in progress, and the setting to animate is on:

- the icon of every active leaf, in the bar, the Now section and the plan, is replaced by the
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

## Bar

A session with a tree draws one row above the prompt.

```
⠹ Retry on expiry 1/3 · 2 more · Auth overhaul        ● new 3   ! blocked 1   others: ? 1  ❯ 2   ━━━━━━─── 52%
```

- Left: the first active leaf's icon, title and `done` figures; when more leaves are active, how
  many more; then the tree's title. With no active leaf: the tree's status icon and title. The
  left side is cut to the room left of the right side.
- Right, each part only when its number is above zero: new changes; blocked leaves; other
  [live sessions](timeline-sessions.md#live-sessions) awaiting permission and awaiting input, as
  two numbers, re-read as the [session list](timeline-sessions.md#session-list) is. Then the
  tree's progress bar and percentage, always. The right side is never cut.
- A session without a tree draws nothing. A session whose
  [storage is unavailable](timeline-storage.md#files) draws one line saying so.

Success: with another live session awaiting permission, the bar shows `others: ? 1`; with none
awaiting permission or input, the bar has no `others` part.
Counter-example: a bar that shows only progress, so a person must open the pane to learn that
another session has stopped.

## Pane

### Opening

- `/timeline` opens the pane at any terminal width.
- When the session's first tree is created, or a session starts or is resumed with a stored
  tree, and the setting to open automatically is on, the mod opens the pane without being asked.
  Claude Code places such a pane only from 144 columns; below that it stays closed until
  `/timeline`.

Success: with the setting off, creating the first tree opens no pane, and `/timeline` opens it.

### This session, docked

Docked beside the transcript, the pane shows, top to bottom:

```
 ▶ running                                            2m
Auth overhaul
Stop users being logged out when the access token expires.
Add refresh, and migrate existing tokens.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────────  52%
✓ done 4   ▶ active 2   · pending 4   ! blocked 1

── Now ─────────────────────────────────────────────────
⠹ Retry on expiry                                    2/3
  Cap at 3 retries. Backoff still to do
⠹ Error display
! Issue production key                           blocked
  Waiting for infra approval

── Trail ───────────────────────────────────── new 2 ──
▌14:32 ▶ Retry on expiry                       1/3 → 2/3
▌        Cap at 3 retries. Backoff still to do
▌14:20 ✓ Refresh API                                done
▌        12 existing tests pass. Expiry set to 15 min
 14:05 ! Issue production key                    blocked
         Waiting for infra approval. Request sent
 13:48  + 11 tasks added

── Plan ─────────────────────────────────── 11 tasks ──
▸ 4 branches

 1 This session    2 All sessions
```

1. **State**: the [session state](timeline-sessions.md#session-state) as a badge in inverse
   colours, its icon and label; at the right, the time since the tree was created.
2. **Title and purpose**: the tree's title; then its description, at most two rows, the rest cut
   with an ellipsis.
3. **Bar and counts**: the progress bar with the percentage at its right; then the number of
   leaves that are done, active, pending and blocked, each with icon and label, and paused when
   above zero. This row is the legend for the icons.
4. **Now**: each active leaf, in tree order: icon, title, and at the right its `done` figures;
   under it its note, when it has one. Then each blocked leaf in the blocked colour: icon,
   title, the label `blocked` at the right, and its note under it. The parent's title is not shown here.
5. **Trail**: what changed, newest first, as many entries as fit, the rest reached by scrolling.
   - An entry is one revision of a leaf that changed its status or its `done`: the time, the
     icon of the status after the change, and the title; at the right, what happened: when the
     status changed, `started` for a task that became active and the status label otherwise;
     when only `done` changed, `done` before and after. Under it the note.
   - An entry says what happened then, not how the task stands now. So that an old `started`
     is not read as a task still running, every entry that is not its task's latest is drawn
     dimmed, icon and right value included.
   - A revision that only created a task, or changed neither status nor `done`, is not an entry.
     The tasks one batch created are one entry together: the time and how many were added.
   - New changes carry the new-change rule `▌` at their left, on the entry and on its note, and
     the heading shows the label `new` and their number when above zero.
6. **Plan**: closed at first, as one row with the number of non-retired top-level tasks. The
   heading shows the number of leaves.
7. **Tabs**: This session, [All sessions](timeline-sessions.md#session-list); the one shown is in
   inverse colours.

A section heading is a horizontal rule across the pane with the section's label in it, and a
number at its right when the section has one. A section with nothing to show (no active or
blocked leaf, no entry) is left out with its heading.

Success: for a tree with a description, an active leaf with a note, three leaf revisions that
changed status, and five tasks created in one batch, the drawn pane has the state badge above
the title, the note under the active leaf, three trail entries in descending time order followed
by one entry saying five tasks were added, and no entry per created task.
Counter-example: seven `pending` entries in the trail for seven tasks that were only planned;
the trail is for what happened.

### This session, narrow

When Claude Code places the pane inline above the prompt, it shows the state badge, the title,
the bar and counts, the Now section and the tabs, and nothing else.

Success: mounted with an inline placement, the pane contains the tabs and no trail or plan
section.
Counter-example: the docked layout scrolled inside half the terminal's height.

### Operations

All operations read; none changes a task.

- **Plan**: pressing the plan row opens the tree, for example:

  ```
  ✓ Survey                                            done
  ▾ Token refresh                             ━━━━━───  60%
  │ ✓ Refresh API                                     done
  │ ⠹ Retry on expiry                                  2/3
  └ ⠹ Error display
  ▸ Migration  3                              ────────   0%
  ! Issue production key                           blocked
  ```

  A group with an active or blocked leaf
  anywhere below it is open; the others are closed and show their number of children. Each group
  row shows a small bar and percentage at the right, and toggles when pressed. Leaves show icon
  and title, and their value at the right.
  Children are drawn under their group behind a guide line (`│`, and `└` for the last). Retired
  tasks are not shown.
- **Task details**: pressing a leaf in the Now section or the plan, or a trail entry, shows that
  task: its icon and title with its status label at the right, and beside the label its `done`
  figures when it is not done, blocked or paused and they are not `[0, 1]`; then its
  description, note and details; then its revisions newest first, each laid out as a trail
  entry is, without dimming and without the new-change rule. A back control returns.

  Only one back control is on screen at a time, and it goes one step back: from task details to
  the view they were opened from, from the tree list to the tree that was shown, and from
  another session's view to the session list.
- **Trees**: when the session has more than one tree, the state row shows which one is drawn
  and how many there are (`2/3`, counted in the order the trees were created), left of the time.
  Pressing it replaces the pane's content with the tree list:

  ```
  ── Trees ──────────────────────────────────────── 3 ──
  ▶ Merge and release v0.4.0                    0%    now
  ✓ Review of the trial branch                100%  23m ago
  ✓ Revise the check criteria                 100%   1h ago
  ```

  One row per tree, the most recently changed first: the tree's status icon, its title, its
  percentage and the time since its last task change. Pressing a row shows that tree and
  leaves the list; a back control leaves it without changing the tree. With one tree, the state
  row shows no count and there is no list. Showing a tree changes what the pane shows, never
  the tree the model has selected. When the model selects or starts a tree, the pane shows
  that tree again.
- **Tabs**: pressing a tab, or its digit while the pane holds the keyboard, switches the view.

Success: pressing a closed group's row shows its children; pressing it again hides them.

## Card

A successful `tasks` call that carries a
[change summary](timeline-task-tree.md#tasks) is drawn in place of its tool row as a block with a
rule at its left in the active colour:

```
▌ Auth overhaul                                41% → 52%
▌ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────────
▌ ✓ Refresh API  12 existing tests pass             done
▌ ▶ Retry on expiry  Cap at 3 retries                2/3
```

The tree's title; the percentage before and after (one figure when they are equal); the progress
bar; then one row per task in the summary: icon, title, note dimmed, and its value at the right. When the batch changed more tasks than the summary lists, a last
row gives how many more. The card is not animated.

A failed call, a call without a summary, and the expanded transcript view keep Claude Code's own
row.

Success: for a call whose summary lists two tasks of two changed, the card has the title row,
the bar and two task rows; for a summary listing six of eight, a seventh row says two more.

## Review by a person

Tests check what each view contains. Whether it reads well is judged once, by a person, when the
implementation is complete: they run the mod in their own terminal and look at the docked pane,
the narrow pane, the bar, the card, the motion while a turn runs, and the session list with at
least two sessions live. If the
storage requirements could not be tested automatically, they also check
[resume and deletion](timeline-storage.md#verification) then. Changes they ask for are made
after that review.

## Not built

- Changing a task, or sending anything to another session, from the pane.
- A reports view.

## Rejected

- The plan first and a one-line trail last: it serves checking progress, not remembering.
- The titles of all trees side by side above the title, each one pressable: nothing showed they
  were choices, and thirty trees would not fit. Previous and next controls were left out too:
  the list is as quick for two trees and quicker for many.
- A trail entry for every created task: planning seven tasks filled the trail with seven
  `pending` lines and hid what had happened.
- Three rows per active leaf (title, parent, note): three active leaves took nine rows.
- Showing `1/1` for a finished task: the label says it better.
- The status label `active` at the right of a trail entry: after the task finished, the old
  entry still said `active` beside a tree at 100%, and read as work still running.
- Values drawn directly after their titles: the columns were ragged.
- Animating more than the working icon and the bar (new changes fading in, a blinking badge):
  motion is kept for the one fact that something is running now.
- Not marking new changes: a returning person would have to find the place by the clock.
- Opening the pane only on `/timeline`: its existence would go unnoticed.
- Showing the docked content scrolled when narrow: only its top would be visible.
- A narrow pane without tabs: the session list could not be reached from a narrow terminal.
- Only opening and closing branches, or no operation at all: long notes and results could not be
  read on screen.
- `‖` for both a paused task and a session awaiting input, or a wholly separate icon set for
  sessions: one icon had two meanings in the first, and the second adds icons to learn.
- A bar without other sessions' counts: a stopped session would go unnoticed until the pane is
  opened.
- Showing derived changes of groups in the trail: one update would appear two or three times.
- Reviewing each view as it is built: one review was preferred.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- How many active and blocked blocks are shown before the rest is summarised as a number.
- The pane's requested width, and the width of the small bars.
- The wording of texts beyond the label table, and the form of relative times.

The bar, the card, the icons and colours, and the labels follow the prototypes the person looked
at in a real terminal before this was written.
