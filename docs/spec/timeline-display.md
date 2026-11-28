# timeline: display

What a person sees of the `timeline` mod: a bar above the prompt, a pane, a card for each task
update, and a list of the live sessions. Its purpose is that someone returning to a session
after a while can tell at a glance what it is doing, why, and what happened meanwhile, and can
see the same for their other sessions, in the [session list](timeline-sessions.md). The data comes from
[timeline: task tree](timeline-task-tree.md) and [timeline: storage](timeline-storage.md). The
rules every view shares, from icons and labels to motion, are in [timeline: look](timeline-look.md).
Terms are in the [glossary](../../CONTEXT.md).

The examples below show arrangement, not exact spacing or wording. What is fixed is stated in the
text and in [Icons, colours and labels](timeline-look.md#icons-colours-and-labels). "The tree" means the
session's selected tree unless the pane is [showing another one](#operations).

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
 ▶ running                                           2/3
╭──────────────────────────────────────────────────────╮
│ Auth overhaul                                 active │
│ Stop users being logged out when the access token    │
│ expires. Add refresh, and migrate existing tokens.   │
│ ━━━━━━━━━━━━━━━━━━────────────────────────────── 38% │
│ 2/7 tasks done  18m  blocked 1                       │
╰──────────────────────────────────────────────────────╯
── Tasks ─────────────────────────────────────── 7 ──
✓ Survey                                            done
▾ Token refresh                             ━━━━━───  60%
│ ✓ Refresh API                                     done
│ ⠹ Retry on expiry                           active 2/3
│   Cap at 3 retries. Backoff still to do
└ ⠹ Error display                                 active
▾ Migration                                 ────────   0%
│ · Write the migration                          pending
└ · Dry run on staging                           pending
! Issue production key                           blocked
  Waiting for infra approval

── Recent ───────────────────────────────────── new 2 ──
▌14:32 ▶ Retry on expiry                       1/3 → 2/3
▌14:20 ✓ Refresh API                                done
 14:05 ! Issue production key                    blocked

 1 This session    2 Reports    3 All sessions
```

1. **State**: the [session state](timeline-sessions.md#session-state) as a badge in inverse
   colours, its icon and label; at the right, with more than one tree, which tree is drawn and
   how many there are.
2. **Overview**: inside one border, so that it reads as a block apart from the tasks:
   - the tree's title, and at its right the tree's status label in that status's colour;
   - its description, at most two rows, the rest cut with an ellipsis;
   - the progress bar with the percentage at its right;
   - how many leaves are done of how many, the time since the tree was created, and the number
     of blocked leaves in the blocked colour when above zero.
3. **Tasks**: the tree, every group open at first. The heading shows the number of leaves.
   - A group row: the turn mark, the title, and a small bar and percentage at the right. It
     toggles when pressed; closed, it shows its number of children.
   - A leaf row: icon and title, and at the right its status label, followed by its `done`
     figures when it is not done and they are not `[0, 1]`. The status is always written out,
     never left to the icon alone.
   - An active or blocked leaf with a note has the note on the row under it, one row, cut with
     an ellipsis. An active leaf's title is bold; a blocked leaf's row and note are in the
     blocked colour; a done leaf's row is dimmed. No other leaf shows its note here.
   - Children are drawn under their group behind a guide line (`│`, and `└` for the last).
     Retired tasks are not shown.
4. **Recent**: the five newest changes, newest first, one row each, without notes.
   - A change is one revision of a leaf that changed its status or its `done`: the time, the
     icon of the status after the change, and the title; at the right, what happened: when the
     status changed, `started` for a pending task that became active, `resumed` for any other
     task that became active, and the status label otherwise; when only `done` changed, `done`
     before and after.
   - A row says what happened then, not how the task stands now. So that an old `started` is
     not read as a task still running, every row that is not its task's latest is drawn dimmed.
   - A revision that only created a task, or changed neither status nor `done`, is not a change.
   - New changes carry the new-change rule `▌` at their left, and the heading shows the label
     `new` and their number when above zero. The number counts every new change, also those
     older than the five shown.
5. **Tabs**: This session, [Reports](timeline-reports.md#reports-tab),
   [All sessions](timeline-sessions.md#session-list); the one shown is in inverse colours.

A section heading is a horizontal rule across the pane with the section's label in it, and a
number at its right when the section has one. A section with nothing to show is left out with
its heading. The number of rows follows the number of tasks, not the number of updates.

Success: for a tree with a description, two groups, an active leaf with a note, a done leaf with
a note, and eight leaf revisions that changed status, the drawn pane has the overview inside a
border with the done count in it, both groups open, the note under the active leaf and none
under the done leaf, a status label at the right of every leaf row, and five rows under Recent in
descending time order.
Counter-example: every update listed with its note under the heading, newest first. Measured on
a real session's tree of ten tasks, that list grew from 44 rows after 20 updates to 70 after 39,
while the tasks stayed the same.

### This session, narrow

When Claude Code places the pane inline above the prompt, it shows the state row, the overview
without its description, the active and blocked leaves as the Tasks section draws them (without
guide lines or groups), and the tabs, and nothing else.

Success: mounted with an inline placement, the pane contains the tabs, no pending or done leaf,
and no Recent section.
Counter-example: the docked layout scrolled inside half the terminal's height.

### Operations

All operations read; none changes a task.

- **Groups**: pressing a group row closes it; pressing it again opens it.
- **Task details**: pressing a leaf, or a row under Recent, shows that task:

  ```
   [ Back ]

  ✓ Cut long titles in the task details heading      done
  Tidy the display
  started 22:49  done 23:22  33m  7 updates

  ── Result ─────────────────────────────────────────────
  Approved in review and merged. 224 tests pass on main.
  The worktree and the branch are removed.

  ── History ────────────────────────────────────────────
  22:48 · pending
  22:49 ▶ started  1m
          Handed to the same implementer, after the split.
  22:51 ! blocked  3m
          The implementer stopped when the session restarted
          and could not be resumed. Needs a go-ahead.
  22:54 ▶ resumed  3m
          A new implementer is started.
  23:22 ✓ done     22m
          Approved in review and merged. 224 tests pass on
          main. The worktree and the branch are removed.
  ```

  1. Its icon and whole title, wrapped, never cut; at the right of the first row its status
     label, with its `done` figures when it is not done and they are not `[0, 1]`.
  2. The tree's title, dimmed.
  3. When it first became active (when it was created, if it never did); for a done task when
     it was done and the time between the two, for any other the time since it started; and
     its number of revisions.
  4. Its note, whole, under a heading that says what the note is: `Result` for a done task,
     `Blocked on` for a blocked one, `Now` for any other. Then its description and its details,
     each whole under its heading, each left out when empty.
  5. **History**: its revisions, oldest first, so that it reads as what happened in order. Each
     is the time, the icon of the status after it, what happened (as under Recent; the status
     label for the first; `note` for one that changed neither status nor `done`), and the time
     since the revision before it. Under it the revision's note, whole and wrapped, left out
     when it equals the note of the revision before. The task's title is not repeated; a
     revision whose title differs from the current one shows that title.

  Nothing in task details is cut: this is where a note too long for its row is read.

  A back control returns. Only one back control is on screen at a time, and it goes one step
  back: from task details to the view they were opened from, from the tree list to the tree
  that was shown, and from another session's view to the session list.
- **Trees**: when the session has more than one tree, the state row shows which one is drawn
  and how many there are (`2/3`, counted in the order the trees were created).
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

Success: pressing an open group's row hides its children; pressing it again shows them. For a
task whose note is longer than three rows of the pane, task details show the whole note.
Counter-example: a history row that repeats the task's title and cuts the note to one row, so
that opening the task tells no more than the list did.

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

## Rejected

- The trail as the main view, every update with its note, and the tree closed at the end: it
  was chosen so that the pane serves remembering, and built. In use the list grew with every
  update (see the counter-example under [This session, docked](#this-session-docked)), titles
  and notes were hard to tell apart, and the status was hard to find. The reference this mod
  follows has no such list either: its panel is the tree, and looking back is left to
  [reports](timeline-reports.md).
- A separate Now section above the tree: the same leaves appeared twice once the tree was open.
- A row of counts per status under the bar as the legend for the icons: every leaf row now
  writes its status out.
- Two rows for every task, the second with status and note, as the reference draws them: at
  one text size it doubled the rows, and a finished task's note is read in its details.
- History newest first in task details, and its notes cut to one row: opened to learn what was
  done, the view repeated the title on every row and hid the end of every long note.
- The titles of all trees side by side above the title, each one pressable: nothing showed they
  were choices, and thirty trees would not fit. Previous and next controls were left out too:
  the list is as quick for two trees and quicker for many.
- A row under Recent for every created task: planning seven tasks filled it with seven
  `pending` lines and hid what had happened.
- Three rows per active leaf (title, parent, note): three active leaves took nine rows.
- The status label `active` at the right of a row under Recent: after the task finished, the
  old row still said `active` beside a tree at 100%, and read as work still running.
- Opening the pane only on `/timeline`: its existence would go unnoticed.
- Showing the docked content scrolled when narrow: only its top would be visible.
- A narrow pane without tabs: the session list could not be reached from a narrow terminal.
- Only opening and closing branches, or no operation at all: long notes and results could not be
  read on screen.
- A bar without other sessions' counts: a stopped session would go unnoticed until the pane is
  opened.
- Showing derived changes of groups under Recent: one update would appear two or three times.
- Reviewing each view as it is built: one review was preferred.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- The border's style.
- The pane's requested width, and the width of the small bars.

The bar, the card, the icons and colours, and the labels follow the prototypes the person looked
at in a real terminal before this was written.
