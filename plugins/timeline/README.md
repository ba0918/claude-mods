# timeline

English | [日本語](README.ja.md)

A Claude Code mod that gives each session a task tree the model maintains: the goal, its
purpose, the tasks under it, and a note for every change. When you run several sessions and come
back after a while, you can see at a glance what each one is doing, why, and what happened
meanwhile.

## Installing

At the prompt of a Claude Code terminal session:

```
/plugin install timeline --marketplace ba0918/claude-mods
```

Answer `y` to add the marketplace, then choose a scope.

## What it shows

- **The bar** above the prompt: the task in progress, the tree's title, the number of new
  changes since your last prompt, blocked tasks, how many of your other sessions are waiting for
  a permission answer (`?`) or for your prompt (`❯`), and the tree's progress.
- **The pane** (`/timeline`): whether the session is running or waiting for your input or a
  permission answer; a box with the tree's title, status, purpose, progress, and how many tasks
  are done; the tree of tasks, each with its status, and the note of each active or blocked
  task; and the five most recent changes (tasks started, resumed, finished, blocked, progress
  made). Press a group to close or open it. Press a task or a recent change to read the task's
  details: its whole title and note, when it started and finished, and every update in order,
  each with its note. When the
  session has several trees, the state row shows which one is drawn and how many there are, such
  as `2/3`; press it to open the list of trees and choose one to show. Choosing a tree changes
  only what the pane shows, not the tree the model works on. The Reports tab shows the
  session's reports, newest first (see [Reports](#reports)). The All sessions tab lists every
  live session that has a tree; press one to read its tree. The digits 1, 2 and 3 switch
  between the three tabs while the pane has the keyboard.
- **A card** in place of the tool row of each task update in the conversation: what changed and
  the progress before and after.

While the model is working on a turn, the icon of each active task turns and a bright cell
moves along the progress bar, in the bar and in the pane; they stop when the turn ends.

The pane opens by itself when the first tree is created, or when a session starts or resumes
with a stored tree, on a terminal at least 144 columns wide. Below that width, open it with
`/timeline`.

## Reports

A report is a short summary of what the session did in one period, so that you can read what
happened in order without reading every task update. After each 15-minute period (starting at
:00, :15, :30 or :45) in which a task changed, the mod asks a model, within about a minute, to
summarise the changes of that period: a one-sentence headline of the main result, what was
done, the open questions the notes state, and what the notes say is waiting for you. After each hour it combines that hour's reports into one.
A period without a task change gets no report. When a session starts or is resumed, periods
that ended while it was not running are reported then, the newest eight at most.

The model is sent only the task changes of the period (the time, the task's title, its status,
its progress and the note), never the conversation or the tree's description. So a report is
only as good as the notes the model writes on its task updates.

**Reports cost money.** Each report is one `$.model.complete` call with the model the
`Model for reports` setting names (`haiku` by default), and the calls count toward the session's
cost. Measured on this mod's own development session with `haiku`, a 15-minute report cost about
$0.0004 and an hourly one about $0.0006.
At most four 15-minute reports and one hourly report are made per hour, and none while nothing
changes. A summary that cannot be made is tried once more; after a second failure the period
shows `report failed` and is not tried again. Turn the `Make reports` setting off to make no
call; reports already made stay readable.

In the Reports tab, each hour that has reports is a row with the headline of its hourly report,
and the 15-minute reports are listed under it, one row each: a `▌` mark, the end time and the
headline. A stretch of 15 minutes or more without a report is one row, `no activity`, however
long it was. The mark is in colour on reports made after your last prompt and dimmed on the
others.
Press a report to read it whole, with the tasks that changed in it (press a task to read its
details) or, for an hourly report, the 15-minute reports it was made from.

Reports are made only in the session where the mod works, while its process runs, and are
stored in the session's file with its trees.

## How it works

The model gets four tools, `mcp__timeline__tree`, `mcp__timeline__tasks`, `mcp__timeline__pull`
and `mcp__timeline__read`, and a standing instruction to record in a tree, before starting, any
request that takes more than about three tool calls, and to keep the tree up to date. The built-in task tools (`TodoWrite` and the `Task*` tools) are taken out of the
tool list so the record stays in one place. Subagents are not given the tools; the main
conversation records what it delegates.

Each session's trees are stored in one file under the Claude Code configuration directory
(`CLAUDE_CONFIG_DIR`, or `~/.claude`), in `timeline/sessions/`. `--resume` shows the same trees;
`/clear` starts with none. Once Claude Code has deleted a session's transcript, that session's
file is deleted when another session starts. On Windows, old files are not deleted and stay in
place. Nothing is written in your working directory. In a session started from inside another
session (`CLAUDE_CODE_CHILD_SESSION` set), the mod does nothing.

## Settings

In `/config`:

| Setting | Values | Default |
|---|---|---|
| Language of the interface | `en`, `ja` | `en` |
| Keep built-in task tools | on, off | off |
| Open the pane automatically | on, off | on |
| Requests before a reminder | a positive integer | 24 |
| Animate while working | on, off | on |
| Make reports | on, off | on |
| Model for reports | a model alias or id | `haiku` |

The language changes only what the mod draws; task text is shown as the model wrote it. The
reminder asks the model to save its progress after that many requests without a task or tree
update, counted across turns. With animation off, nothing moves: active tasks keep their `▶`
icon. The two report settings are described under [Reports](#reports).

## Credits

The task model, its computations, the tool behaviour and the guidance are adapted from the
Timeline package of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
(`packages/experimental/timeline`, MIT). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Licence

MIT, as the repository: see [LICENSE](../../LICENSE).
