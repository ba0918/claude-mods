# agent-rows

English | [日本語](README.ja.md)

A Claude Code mod that redraws the rows of the agent list under the prompt. When you run several
subagents, you can see at a glance which model each one runs on, how full its context is, and
whether it stopped badly. Claude Code's own row shows the agent's type, what it is doing, how long
it has run and its token count, but not the model, the effort or how much of the context window
those tokens are.

## Installing

At the prompt of a Claude Code terminal session:

```
/plugin install agent-rows --marketplace ba0918/claude-mods
```

Answer `y` to add the marketplace, then choose a scope. The mod has no settings.

## What a row shows

```
general-purpose  Review storage module            Haiku 5.5 · medium          │ ▏        4% 39.5K  │    11s
Explore          Find every caller of wrapToCel…  Opus 5.5 · high             │ ████▋   78% 156.2K │ 14m 20s
general-purpose  Run the full test suite          Sonnet 5.5 · medium stopped │ █████▌  93% 186.0K │  5m 12s
```

- **Type and task**: the agent type, dimmed, then what the agent is doing: the first line of the
  text Claude Code's own row shows (the latest progress summary, or the task's description). The
  task is the only part that is cut; when it does not fit, it ends in `…`.
- **Model and effort**: the model's name made from its id (`claude-haiku-4-5-20251001` is
  `Haiku 4.5`, `claude-opus-5[1m]` is `Opus 5 1M`), then the effort set for the agent, or the
  effort of its last request when it has none of its own. A failed agent shows `failed` in red,
  and one you stopped shows `stopped` in red.
- **Context gauge**: a bar of 6 cells, the share of the context window the agent's tokens take,
  and the token count. The bar and the percentage are green below 50%, yellow from 50% and bold
  red from 80%. When the window size is not known, the token count stands alone.
- **Elapsed time**: how long the agent has run, as `11s`, `1m 05s` or `1h 02m`. Once the agent
  has stopped, it stays at the last value shown while the agent ran, as Claude Code's own row
  does.

Every column has the same width in all rows, so a column reads straight down. Japanese and other
full-width text counts as two cells and does not shift the columns. When the terminal is too
narrow to give the task 20 cells, the elapsed time is dropped from every row, then the gauge,
then the model and effort; a row never loses a column the others keep.

Claude Code asks for each row about every five seconds and whenever the agent's state changes,
so the gauge and the elapsed time move in steps of about five seconds.

## Where it applies

- Only in a terminal session. The desktop app, editors and the mobile apps keep Claude Code's own
  rows, because the columns depend on a fixed-width grid.
- Only for subagents the main conversation started. A subagent started by another subagent keeps
  Claude Code's own row.

## Licence

MIT, as the repository: see [LICENSE](../../LICENSE).
