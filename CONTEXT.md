# Glossary

Words that can be read two ways and have one meaning in this repository.

| Term | What it is | Do not call it |
|---|---|---|
| mod | A Claude Code plugin whose behaviour comes from a hooks module (function hooks). One folder under `plugins/`. | extension, add-on |
| session | One Claude Code conversation, identified by its session id (the name of its transcript file). A `/clear` ends one session and starts another; `--resume` continues the same one. | window, process |
| child session | A session started from inside another session; it carries the environment variable `CLAUDE_CODE_CHILD_SESSION`. | subagent |
| subagent | An agent started with the Agent tool inside a session. It shares that session's id. | child session |
| tree | A task tree: one goal, its purpose, and the tasks under it. A session can hold several. The pane draws it under the heading Tasks. | todo list |
| main conversation | The session's own model loop, as opposed to a subagent's. | main agent, thread |
| live | Of a session: its process is still there, judged by its stored file (no ended mark, a recent write). | running, active |
| running | A session state: a turn of the main conversation is in progress. | live, active |
| blocked | A task state: the work waits for something outside the agent's control. | awaiting (that is for session states) |
| awaiting input | A session state: the turn has ended and the session waits for the person's prompt. | blocked, idle |
| awaiting permission | A session state: a permission dialog is open and the turn cannot go on until the person answers. | blocked |
| recent changes | The newest changes of a tree's leaves, shown newest first under the heading Recent. A task's own revisions, with their notes, are its history. | trail, log, timeline |
| report | A summary of one period of a session (15 minutes or 1 hour), made from that period's task changes by a model call. | log, digest |
| new change | A change of a leaf made after the person's last prompt in that session. | unread |
| works | Of the mod in a session: it registers its tools, guides the model, draws and stores. It does not work in a child session. | active, enabled |
