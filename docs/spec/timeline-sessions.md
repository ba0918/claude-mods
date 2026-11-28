# timeline: sessions

How the `timeline` mod knows what each session is doing and shows all of them in one list, so
that a person running several sessions sees at a glance which ones need them. The pane this list
lives in is in [timeline: display](timeline-display.md); the files it reads are in
[timeline: storage](timeline-storage.md). Terms are in the [glossary](../../CONTEXT.md). Icons
and labels are in [Icons, colours and labels](timeline-display.md#icons-colours-and-labels).
"The tree" means a session's selected tree.

## Session state

A session in which the mod works has one state, in this order of precedence:

1. **Awaiting permission**: a permission dialog for a tool call is open.
2. **Running**: a turn of the main conversation is in progress.
3. **Every task done**: no turn is in progress and the tree's status is `done`.
4. **Awaiting input**: no turn is in progress, otherwise.

The session writes its state to its stored file when the state changes.

The mod learns that a dialog has closed only when the call it was about ends or is refused, or
when the loop that asked moves on, so a long call the person allowed keeps the session at
awaiting permission until that call ends. Knowing the moment of the answer would need a hook on
every tool call, which stops Claude Code moving tools to the background. A request that a
permission hook answers without a dialog is not awaiting permission.

Success: while a permission dialog is open in a session, its stored state is awaiting
permission; when the call it was about ends, it is running; after the turn ends, awaiting input.
Another call ending meanwhile does not change it.
Counter-example: showing a session stopped at a permission dialog as running.

### Live sessions

A session that has a stored file writes the current time to it every 60 seconds, and writes an
ended mark when it ends: on exit, on `/clear`, and when `/resume` switches away from it. A
session is [live](../../CONTEXT.md) when its file has no ended mark and its last write is less
than 3 minutes old. A session that starts or is resumed with a stored file clears the mark.

Success: a session that ended normally is not live at the next read; a session whose process was
killed stops being live within 3 minutes.

## Session list

The All sessions tab lists every [live session](#live-sessions) that has a stored file, this one
included. A session without a tree has [no file](timeline-storage.md#files) and is not listed.

```
All sessions                                           3
? agentic-workflow                              18m ago
  Add review seats                      ━━━━━━── 80%
  Waiting on a decision                    ! blocked 2
❯ kotowari                                       2m ago
  Translation pair check                ━━────── 30%
  Compare headings
▶ claude-mods   this session                        now
  Auth overhaul                         ━━━━──── 52%
  Retry on expiry                          ! blocked 1
```

- The heading shows the number of sessions listed.
- Each block: the [session state](#session-state) icon; the project name (the last segment of
  the session's working directory); `this session` on the current one; the time since its last
  task change. Then the tree's title with a small bar and percentage. Then its first active
  leaf's title, or the tree's status label when none is active, and the number of blocked leaves
  when above zero.
- Order: awaiting permission, awaiting input, running, every task done; within one state, most
  recently changed first.
- The list and the bar's counts for other sessions are re-read every 10 seconds.
- Pressing a block shows that session in the [This session](timeline-display.md#this-session-docked) layout,
  read-only, with a back control to the list.
- In the [narrow](timeline-display.md#this-session-narrow) pane, each session is one row: state icon, project name,
  first active leaf's title, percentage.

Success: opened from a session that is running, with stored files for one other live session
awaiting permission and one ended session, the list has two blocks, the one awaiting permission
first.
Counter-example: listing ended sessions; resuming an old session already has `/resume`.

## Not built

- Ended sessions in the list.
- Sending anything to another session.

## Rejected

- Returning to running the moment the person answers a dialog: it needs a hook on every tool
  call, which turns off background execution and live output for all tools.
- Putting the session list off to a later piece of work: seeing parallel sessions is the main
  use.
- The list showing sessions updated in the last 24 hours, or all: the list is for what is live
  now.
- A list row that does nothing when pressed: the trail of another session should be readable
  without switching windows.
- Two session states and ordering by update time: a session stopped at a permission dialog
  would not stand out.
- Reading Claude Code's own per-process session files to tell which sessions are live: their
  form is not a documented interface.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- Two processes on one session id: the later write stands; nothing special is done.
