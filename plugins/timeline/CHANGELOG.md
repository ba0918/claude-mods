# Changelog

Changes to the timeline mod that someone who has installed it can notice. Each release is the
tag `timeline-v<version>`.

## Unreleased

## [0.2.0] - 2026-11-29

The first release.

### Added

- Each session keeps a task tree that the model maintains through four tools: the goal and its
  purpose, the tasks under it, and a note for every change. The tree is stored per session and
  comes back when the session is resumed.
- The built-in task tools (TodoWrite and the Task tools) are removed from the session's tool
  list, so the model plans in the tree. The setting `keepBuiltinTaskTools` keeps them.
- A bar above the prompt: the task in progress, the tree's title, the number of changes since
  your last prompt, blocked tasks, how many of your other sessions wait for you, and the tree's
  progress.
- A pane (`/timeline`) with three tabs. **This session** shows whether the session is running or
  waiting, the tree's progress, the tree of tasks with their status, and the five most recent
  changes; pressing a task opens its details with every update and its note. **Reports** shows
  the session's reports. **All sessions** lists every live session that has a tree.
- A card in the conversation for each task update: what changed and the progress before and
  after.
- Reports: after each 15-minute period in which a task changed, and after each hour, a model
  summarises the task changes of that period. Each summary is one model call that counts toward
  the session's cost; a period without a task change makes no call. The setting `reports` (on by
  default) turns them off, and `reportModel` (default `haiku`) chooses the model.
- Interface text in English or Japanese (setting `language`).

[0.2.0]: https://github.com/ba0918/claude-mods/releases/tag/timeline-v0.2.0
