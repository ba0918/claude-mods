# statusline-companion

English | [日本語](README.ja.md)

A Claude Code mod that adds to the status line printed by the
[`claude-statusline`](https://github.com/ba0918/claude-statusline) command what the command
cannot do itself. The command runs once per update and exits, and it reaches neither the network
nor a credential. The mod counts down the time left on the prompt cache between the command's
runs, adds the weekly allowance of the Fable model, and warns when that allowance is missing from
the usage response.

The mod acts only on the output of `claude-statusline`, at the places the command marks for it.
With any other `statusLine` command, the status line is exactly what that command printed, and the
mod sends no request.

## Installing

Set `claude-statusline` as your `statusLine` command first. Then, at the prompt of a Claude Code
terminal session:

```
/plugin install statusline-companion --marketplace ba0918/claude-mods
```

Answer `y` to add the marketplace, then choose a scope. The mod has no settings.

## What it adds

```
★  Opus 5.5 1M · high │ 5h ▀▀▀▀▀▀ 5% 50m │ 7d ▀▀▀▀▀▀ 58% 3d09h │ Fable ▀▀▀▀▀▀ 39% 5d21h
📜 █▌     26% 263.7K │ 💾 93% warm 4m12s/1h │ 💰 $6.02 │ ⏳ 16m
```

- **Cache countdown**: the time after `warm` counts down without the command running again. From
  5 minutes up it reads as the command writes it (`46m`, `1h05m`); below 5 minutes it shows the
  seconds too (`4m12s`, `42s`), and once the cache has expired, `now`. When the seconds would
  make the line wider than the row, it shows minutes only (`4m`). The mod asks for a redraw
  only when what it shows would change; it looks once a minute from 5 minutes up, once a second
  below.
- **Fable allowance**: after the `7d` segment, drawn like it: the share of the week's Fable
  allowance used, a meter of that share against the time elapsed in the week, and the time to
  the reset. When the line would be wider than the row, the time is left out first, then the
  whole segment. When the last successful request is 10 minutes old or older, the percentage is
  dimmed and followed by `?` (`39%?`).
- **Warning**: when the usage response holds no Fable allowance, `usage.limits.Fable` appears in
  the command's warning row, or on a line of its own under the status line when the command
  printed no warning row. A request that fails gives no warning: the last allowance stays, and
  shows `?` once it is 10 minutes old.

With colour off in the command (`NO_COLOR`), what the mod adds has no colour and no meter either.

## The request it sends

The Fable allowance is not in what Claude Code hands the command. The mod reads it with a
`GET https://api.anthropic.com/api/oauth/usage` request, an endpoint Anthropic does not document,
so it may change or stop answering without notice. The request carries your session's Anthropic
credential, which Claude Code adds: the mod never sees the token. It is sent only after the mod
has seen the command's status line in the session, and about every 5 minutes: the result is kept
in the mod's store, which every session of yours reads, so several open sessions share one
request every 5 minutes. A session without an Anthropic login (a third-party provider, a gateway)
sends nothing and shows no allowance.

## Licence

MIT, as the repository: see [LICENSE](../../LICENSE). The width count, the time and percentage
formats and the meter are adapted from the code of `claude-statusline`; its notice is in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
