# timeline: storage

Where the `timeline` mod keeps a session's trees, what happens to them when a session is
resumed or cleared, and when the files are deleted. The trees themselves are in
[timeline: task tree](timeline-task-tree.md). Terms are in the [glossary](../../CONTEXT.md).

## Files

State is stored per session, in one JSON file named by the session id, in a folder of the mod's
own under the user's Claude Code configuration directory: the directory `CLAUDE_CONFIG_DIR`
names when it is set, otherwise `~/.claude`. Nothing is written in the working directory.

A file is created when the session's first tree is created, not before. It holds the trees with
their tasks and histories, the [reports](timeline-reports.md#report) and the periods marked
failed, the selected tree, the transcript path Claude Code reported for the
session, the session's working directory, the time of the person's last prompt, and the
[session state](timeline-sessions.md#session-state), time of last write and ended mark that
[live sessions](timeline-sessions.md#live-sessions) defines.

Claude Code writes a session's transcript only once its first turn has ended. So each time a
turn ends, the session records in its file whether the transcript exists at the reported path;
once recorded as seen, that stays recorded.

- `--resume` continues with the same session id: the trees are loaded from the file and shown
  as they were.
- A `/clear` starts another session id: that session has no tree. The earlier file stays.
- Switching to another session with `/resume` loads that session's file.
- A file that cannot be read or parsed is left as it is. The mod tells the model, as context at
  the next prompt, that timeline storage is unavailable and that it should continue ordinary
  work without creating a replacement tree; the tools return an error; and the session is
  left out of the pane and the session list.

Success: after a session with a tree exits and is resumed with `--resume`, `read` returns the
same tree; every path the mod wrote during the session is under the configuration directory;
with a stored file that is not valid JSON, `read` returns an error and the file's bytes are
unchanged.
Counter-example: keeping the trees only in memory, which loses them on resume (a resumed session
does not get its in-memory mod state back).

## Deleting old files

At session start the mod deletes, among the files of other sessions:

- a file whose recorded transcript existed at some time and no longer exists;
- a file whose recorded transcript was never seen to exist, once its last write of any kind
  (the 60-second write included) is more than 30 days old.

So a session's file disappears when Claude Code deletes that session's transcript. The mod has
no retention setting of its own. The file of a
[live session](timeline-sessions.md#live-sessions) is never deleted. A file that cannot
be read or parsed is never deleted either.

Success: with a stored file whose transcript path points to a file that was recorded as seen and
is now absent, the next session start removes it; a file whose transcript still exists stays.
Counter-example: deleting the file of a session whose transcript has not been written yet
because its first turn has not ended.

## Verification

Checked by a `claude plugin test` test whose own hooks answer the file events in memory. Whether
the kit lets a test answer those events was not confirmed; if it does not, resume and deletion
are checked once by a person with a real session, at the same time as
[the review of the display](timeline-display.md#review-by-a-person).

## Rejected

- Storing in the working directory: it mixes into commits and other projects could not read it.
- Storing in the mod's key-value store: it is capped at 4 MiB for all sessions together.
- Keeping files forever, or a retention period of the mod's own: the files should live as long
  as the conversation they belong to.
- Carrying a `/clear` over to the same tree: a cleared conversation usually starts other work.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- Field names, the folder name and the JSON layout of the stored file.
