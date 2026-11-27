# timeline: display

What a person sees of the `timeline` mod: a bar above the prompt, a pane, a card under each task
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
| New change | `●` | `claude` |
| Session awaiting permission | `?` | `warning`, bold |
| Session awaiting input | `❯` | `suggestion` |
| Session running | `▶` | `suggestion` |
| Session with every task done | `✓` | `success` |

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
| Trail | `Trail` | `経緯` |
| Plan | `Plan` | `計画` |
| New | `new` | `新着` |
| This session | `This session` | `このセッション` |
| All sessions | `All sessions` | `全セッション` |
| Others | `others` | `ほか` |

Success: with the language set to `ja`, the pane's section headings read `作業中`, `待ち`, `経緯`,
`計画`; with `en`, `active`, `blocked`, `Trail`, `Plan`.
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

## New changes

A [new change](../../CONTEXT.md) is a revision of a leaf made after the person's last prompt in
that session. Submitting a prompt makes every earlier change not new.

Success: two leaf updates during a turn show as two new changes; after the next prompt is
submitted, none shows as new.
Counter-example: marking by whether the pane was open, which the mod cannot know was looked at.

## Bar

A session with a tree draws one row above the prompt.

```
▶ Retry on expiry 2/3   Auth overhaul         ● new 2   ! blocked 1   others: ? 1  ❯ 2   ━━━━━━─── 52%
```

- Left: the first active leaf's icon, title and `done` (when not `[0, 1]`), then the tree's
  title dimmed. With no active leaf: the tree's status icon and the tree's title.
- Right, each part only when its count is above zero: new changes; blocked leaves; other
  [live sessions](timeline-sessions.md#live-sessions) awaiting permission and awaiting input,
  as two counts, re-read as the [session list](timeline-sessions.md#session-list) is. Then the tree's progress bar
  and percentage, always.
- When the row is too narrow, the left side is truncated; the right side is kept whole.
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
Auth overhaul                                1h 24m   52%
Stop users being logged out when the access token expires.
Add refresh, and migrate existing tokens.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────────
✓ done 5   ▶ active 1   · pending 4   ! blocked 1

active
▌ Retry on expiry                                      2/3
▌ Token refresh
▌ Cap at 3 retries. Backoff still to do

blocked
▌ Issue production key
▌ Waiting for infra approval

Trail                                               new 2
● 14:32  ▶ Retry on expiry                       1/3 → 2/3
           Cap at 3 retries. Backoff still to do
● 14:20  ✓ Refresh API                                done
           12 existing tests pass. Expiry set to 15 min
  14:05  ! Issue production key                    blocked
           Waiting for infra approval. Request sent

Plan                                             11 tasks
▸ 4 branches

1: This session   2: All sessions
```

1. **Header**: the tree's title; the time since the tree was created; the percentage.
2. **Purpose**: the tree's description, at most two rows, the rest cut with an ellipsis.
3. **Bar and counts**: the progress bar across the pane; then the number of leaves that are
   done, active, pending and blocked, each with icon and label, and paused when above zero. This
   row is the legend for the icons.
4. **Active**: each active leaf, in tree order, as a block with a rule at its left in the active
   colour: title and `done`; its parent's title; its note.
5. **Blocked**: each blocked leaf the same way, rule and note in the blocked colour.
6. **Trail**: revisions of leaves, newest first, as many as fit, the rest reached by scrolling.
   Each has the time, the icon of the status after the change, and the title; at the right, the
   status label when the status changed, otherwise `done` before and after when `done` changed,
   otherwise nothing; under it the note. New changes carry the new-change icon, and the heading
   shows their number when above zero.
7. **Plan**: closed at first, as one row with the number of non-retired top-level tasks. The
   heading shows the number of leaves.
8. **Tabs**: This session, [All sessions](timeline-sessions.md#session-list).

A section with nothing to show (no blocked leaf, no revision) is left out with its heading.

Success: for a tree with a description, an active leaf with a note, and three leaf revisions,
the drawn pane has the description above the bar, the note inside the active block, and three
trail entries in descending time order.
Counter-example: the plan tree first and the trail as one line per change at the bottom; the
person would have to open task details to learn what happened.

### This session, narrow

When Claude Code places the pane inline above the prompt, it shows the header, the bar and
counts, the active blocks, the blocked blocks and the tabs, and nothing else.

Success: mounted with an inline placement, the pane contains the tabs and no trail or plan
section.
Counter-example: the docked layout scrolled inside half the terminal's height.

### Operations

All operations read; none changes a task.

- **Plan**: pressing the plan row opens the tree. A group with an active or blocked leaf
  anywhere below it is open; the others are closed and show their number of children. Each group
  row shows a small bar and percentage, and toggles when pressed. Leaves show icon, title and
  `done`. Retired tasks are not shown.
- **Task details**: pressing a leaf or a trail entry shows that task: title, status,
  description, note, details, and its revisions newest first. A back control returns.
- **Trees**: when the session has more than one tree, the header lists them and pressing one
  shows it. This changes what the pane shows, never the tree the model has selected.
- **Tabs**: pressing a tab, or its digit while the pane holds the keyboard, switches the view.

Success: pressing a closed group's row shows its children; pressing it again hides them.

## Card

A successful `tasks` call that carries a
[change summary](timeline-task-tree.md#tasks) is drawn under its tool row as a block with a rule
at its left in the active colour:

```
▌ Auth overhaul                                41% → 52%
▌ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────────
▌ ✓ Refresh API  12 existing tests pass             done
▌ ▶ Retry on expiry  Cap at 3 retries                2/3
```

The tree's title; the percentage before and after (one figure when they are equal); the progress
bar; then one row per task in the summary: icon, title, note dimmed, and at the right `done`
when it is not `[0, 1]`, otherwise the status label. When the batch changed more tasks than the
summary lists, a last row gives how many more.

A failed call, a call without a summary, and the expanded transcript view keep Claude Code's own
row.

Success: for a call whose summary lists two tasks of two changed, the card has the title row,
the bar and two task rows; for a summary listing six of eight, a seventh row says two more.

## Review by a person

Tests check what each view contains. Whether it reads well is judged once, by a person, when the
implementation is complete: they run the mod in their own terminal and look at the docked pane,
the narrow pane, the bar, the card, and the session list with at least two sessions live. If the
storage requirements could not be tested automatically, they also check
[resume and deletion](timeline-storage.md#verification) then. Changes they ask for are made
after that review.

## Not built

- Changing a task, or sending anything to another session, from the pane.
- A reports view.

## Rejected

- The plan first and a one-line trail last: it serves checking progress, not remembering.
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
