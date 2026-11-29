# Changelog

Changes to the statusline-companion mod that someone who has installed it can notice. Each release
is the tag `statusline-companion-v<version>`.

## Unreleased

## [0.1.0] - 2026-11-30

The first release.

### Added

- In the status line of the `claude-statusline` command, the time left on the prompt cache counts
  down without the command running again: in minutes from 5 minutes up, with seconds below
  (`4m12s`), `now` once it has passed, and in minutes only when the seconds would not fit the row.
- The weekly Fable allowance appears after the `7d` segment, drawn like it, read from
  `api.anthropic.com/api/oauth/usage` with the session's credential about every 5 minutes and
  shared by all sessions of the user. A result 10 minutes old or older shows its percentage
  dimmed with `?`.
- When the usage response holds no Fable allowance, `usage.limits.Fable` appears in the command's
  warning row, or on a line added under the status line.
- A status line from any other command is left exactly as printed, and no request is sent for it.

[0.1.0]: https://github.com/ba0918/claude-mods/releases/tag/statusline-companion-v0.1.0
