# timeline: reports

Timed summaries of what a session did, so that a person coming back after a while can read
what happened in order without reading every task update. The tree says how the work stands;
reports say what happened when. The data they are made from is in
[timeline: task tree](timeline-task-tree.md), where they are kept in
[timeline: storage](timeline-storage.md), and the rules every view shares in
[timeline: look](timeline-look.md). Terms are in the [glossary](../../CONTEXT.md).

## Report

A report covers one period of one session, all its trees together, and holds:

- its level: a 15-minute report or a 1-hour report;
- the start and end of the period. Periods are aligned to the clock: a 15-minute period starts
  at :00, :15, :30 or :45, a 1-hour period on the hour;
- a summary: a `headline`, one sentence of at most 120 characters that names the main result
  of the period, and three lists of short sentences: `progress` (1 to 4), `uncertainties`
  (0 to 5) and `userActions` (0 to 5), each sentence at most 600 characters;
- the number of task changes in the period, and for a 1-hour report the 15-minute reports it
  was made from.

A task change, here, is any revision of a leaf whose time is in the period, the one that
created it included.

## When reports are made

Reports are made only in a session where the mod [works](timeline-task-tree.md#where-the-mod-works),
while its process is alive, and only when the setting `reports` is on.

- **15-minute report**: within about a minute after a period ends, if the period has at least
  one task change. A period without a task change gets no report and costs nothing.
- **1-hour report**: after an hour ends and its last 15-minute report is made, if the hour has
  at least one 15-minute report. With exactly one, the 1-hour report takes that report's summary
  without calling a model. With more, it is one model call over those reports' summaries.
- **Catching up**: when a session starts or is resumed, periods that ended while its process
  was away and have task changes but no report are reported then, the newest eight 15-minute
  periods at most; older ones stay without a report.
- A period is reported once. A call that fails, or whose answer cannot be read as a summary, is
  tried once more at the next check; after a second failure the period is marked failed and is
  not tried again.

Success: with reports on, a session with three task changes at 10:05 and none until 10:40 has,
at 10:16, one 15-minute report for 10:00–10:15, and makes no model call for 10:15–10:30. At
11:01 it has a 1-hour report for 10:00–11:00.
Counter-example: a report for every 15 minutes of a session that sat idle overnight: dozens of
calls and dozens of empty rows for nothing that happened.

## How a summary is made

One call of `$.model.complete` per report, with the model the setting `reportModel` names.

- **Input for a 15-minute report**: the period's task changes in time order, grouped by the
  title of their tree: for each, the time, the task's title, its status after the change, its
  `done` figures and the note. Nothing else: no conversation, no tree description, no earlier
  report.
- **Input for a 1-hour report**: the summaries of its 15-minute reports with their periods.
- **Instructions**, in substance:
  - `headline` is one short sentence, at most 40 characters in Japanese or 12 words in
    English, that names the main result of the period in plain words, as a person would tell a
    colleague. It quotes no task title and holds no clock time, no count such as `2/3`, no id
    and no hash.
  - `progress` says what was accomplished or decided in the period, the most important first,
    from the changes and notes only. It gives the result, not the status transition ("merged
    the fix into main", not "the task became done"), quotes no task title, and holds no clock
    time and no count such as `2/3`. It does not restate the goal, and reports nothing as done
    or not done unless a change in the period says so.
  - `uncertainties` holds open questions and unverified points the notes themselves state;
    `userActions` holds what the notes say is waiting for the person. Each is empty when the
    notes state none.
  - No comment on the record itself or on what it lacks, and no guessing.
  - The answer is JSON only, in the language the notes are written in.
  - The request ends, after the record, by asking for that language once more. Asked for in
    the instructions alone, one of 20 periods of a real session was answered in English for
    Japanese notes (its task titles began with English words); with the closing line, none.
- An answer is accepted when it parses as the headline and the three lists within the limits
  above. Items past a list's limit are dropped, and a headline past its limit is cut to it; a
  missing or empty `headline`, or an empty `progress`, is a failure.
- A report stored before the headline existed has none: wherever a headline is shown, its first
  `progress` sentence stands in.

The conversation is not sent. So a report is only as good as the notes on the task updates,
which the [guidance to the model](timeline-task-tree.md#guiding-the-model) asks for.

Success: for a period whose only change is a task marked done with the note "224 tests pass",
the summary's `progress` mentions that task and the 224 tests, and `uncertainties` and
`userActions` are empty.
Counter-example: a list that shows the first `progress` sentence of each report. Measured on a
real session, that sentence was most often the status transition of a task, with its whole
title quoted ("'Implement the reports and check them on a real screen' went from active to
2/3"), and the result was in the sentences the list did not show.
Counter-example: sending the tree's description as well. Measured on a real session, summaries
then repeated stale statements from the description as open problems ("the tool description
still has the old criterion") for periods in which that problem was already fixed.

## Cost

Measured on this mod's own development session with the model `haiku`: 15 periods took 15,435
input and 10,828 output tokens together, about $0.0004 a call; five 1-hour reports took 5,733
input and 5,012 output tokens, about $0.0006 a call. At most four 15-minute reports and one 1-hour report are made
per hour, and none while nothing changes. The calls count toward the session's cost total as
any `$.model.complete` call does.

## Settings

| Setting | Type | Default | Meaning |
|---|---|---|---|
| `reports` | boolean | `true` | Make reports. Off: no model call is made for reports, and stored reports stay readable. |
| `reportModel` | string | `haiku` | The model alias or id the summaries are made with. |

Success: with `reports` off, a session with task changes makes no `$.model.complete` call, and
the Reports tab shows the reports made before it was turned off.

## Reports tab

The pane has a third tab, between the two it had: This session, Reports,
[All sessions](timeline-sessions.md#session-list), with the digits 1, 2 and 3.

```
now 02:31

02:00–03:00
 ▌02:30  Compared the reference and the mod, and published a mock

   no activity 1h45m (00:30–02:15)

00:00–01:00  Studied the reference's screens and wrote up the case
 ▌00:30  Wrote up the cases of proceeding without evidence
 ▌00:15  Had the reference's screen code read

23:00–00:00  Merged the remaining fixes and pushed to GitHub
 ▌00:00  Found that the reference has no screen like the trail
 ▌23:45  Created the private repository and pushed main

 1 This session    2 Reports    3 All sessions
```

Newest first, time running down:

1. The current time, dimmed.
2. **Hour rows**: one for each clock hour that has a 15-minute report, with a blank row above
   it: the hour's range in bold and, when its 1-hour report exists, that report's headline,
   dimmed and cut to the row with an ellipsis. Pressing an hour row that has a report shows
   that report.
3. **15-minute reports** under their hour, newest first, one row each: a rule `▌`, the period's
   end time dimmed, and the headline, cut to the row with an ellipsis. The rule is what makes
   the reports of an hour read as a list under their hour row; every report has it. Pressing
   the row shows that report.
4. **Gaps**: where 15 minutes or more lie between one report's start and the end of the next
   older one, or between the newest report's end and now, one dimmed row, with a blank row
   above and below it, says `no activity`, how long, and from when to when. A gap is one row
   however long it is; rows are not spent in proportion to time. An hour row is not repeated
   after a gap inside its hour.
5. The rule of a report made after the person's last prompt is in the new-change colour; the
   rule of any other report is dimmed.
6. A failed period is one dimmed row with its time and the label `report failed`.

Without any report the tab says that there is none yet and that the first comes after the
first 15-minute period with a task change. With `reports` off it says so, and names the
setting, above whatever reports are stored.

In the narrow placement the tab shows the newest three 15-minute reports, each drawn as above,
and the tabs.

Success: for reports ending 00:15, 00:30 and 02:30 and the time 02:31, the tab has, top to
bottom, the row for 02:00–03:00, the 02:30 report, one row `no activity 1h45m (00:30–02:15)`,
the row for 00:00–01:00, and the reports of 00:30 and 00:15; no row for 01:00–02:00.
Counter-example: reports without a rule, their time on one row and two rows of text under it:
with ten reports the tab was a wall of text in which neither the reports nor the hour rows
could be told apart.
Counter-example: a time ruler with one row per five minutes, as the reference draws in pixels.
Tried in a mock on a four-hour session, it took 56 rows, 21 of them for one idle stretch; the
form above took 31.

## Report details

Pressing a report replaces the tab's content, with a back control as in
[task details](timeline-display.md#operations):

1. `15 min report` or `1 h report`, and the period at the right.
2. The headline, in bold, whole and wrapped; then the number of task changes (`1 change`,
   `12 changes`), dimmed.
3. `Progress`, `Open questions` (`uncertainties`) and `Things you can do` (`userActions`): every
   sentence whole and wrapped, one list item each; a section whose list is empty is left out
   with its heading.
4. For a 15-minute report, `Tasks`: each task that changed in the period, once, in the order of
   its first change: its icon, title and status label as they stand now. Pressing one shows its
   task details; back returns to the report.
5. For a 1-hour report, `Included reports`: its 15-minute reports, newest first, each as its end
   time and headline on one row. Pressing one shows that report; back returns
   to the 1-hour report.

No sentence of the report itself is cut. The rows that lead to another view (a task, an
included report) keep to their row, as such rows do elsewhere.

Success: for a 15-minute report with two `progress` sentences, no uncertainty and one user
action, covering changes of two tasks, the details show `Progress` with two items, no
`Open questions` heading, `Things you can do` with one item, and two task rows.

## Not built

- Reports made from the conversation (`$.model.fork`). Measured at $0.009 to $0.024 a call on
  conversations of 32,000 to 67,000 tokens, growing with the conversation, and the cost once
  the prompt cache has lapsed was not measured.
- A setting for the period, and levels above one hour.
- Reports of another session, opened from the session list.
- Comments on a report, and anything sent to the model from the tab.
- Deleting reports apart from the session's file.

## Rejected

- A report for every period, activity or not: see the counter-example under
  [When reports are made](#when-reports-are-made).
- Stored records for idle periods, as the reference keeps: the gaps can be drawn from the
  reports on either side.
- Asking for the summary in the interface language: tasks and notes are written in the
  language of the work, and a summary in another language reads as a translation of them.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- The wording of the instructions sent to the model, within what
  [How a summary is made](#how-a-summary-is-made) states.
- How often the mod checks whether a period has ended.
- The token cap of a call.
