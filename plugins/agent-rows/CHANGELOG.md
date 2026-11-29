# Changelog

Changes to the agent-rows mod that someone who has installed it can notice. Each release is the
tag `agent-rows-v<version>`.

## Unreleased

## [0.2.0] - 2026-11-29

### Changed

- The groups of a row now come in the order context gauge, model and effort, elapsed time, then
  type and task, all from the left; nothing is aligned to the right edge any more. In a wide
  terminal the model no longer sits far from the task, and a change in the task's length moves
  nothing else in the row.

## [0.1.0] - 2026-11-29

The first release.

### Added

- In a terminal session, each row of the agent list under the prompt for a subagent the main
  conversation started shows the agent type and its task, the model and effort, a context gauge
  (a bar, the share of the context window and the token count) and the elapsed time.
- A failed agent's row shows `failed` in red, and a stopped agent's row `stopped` in red; the
  elapsed time of an agent that has stopped no longer grows.
- The columns line up across all rows, full-width text included. When the terminal is narrow,
  the elapsed time, then the gauge, then the model and effort are dropped from every row at once.

[0.2.0]: https://github.com/ba0918/claude-mods/compare/agent-rows-v0.1.0...agent-rows-v0.2.0
[0.1.0]: https://github.com/ba0918/claude-mods/releases/tag/agent-rows-v0.1.0
