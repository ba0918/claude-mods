# claude-mods

English | [日本語](README.ja.md)

Mods for Claude Code: plugins whose behaviour comes from a hooks module. The repository is a
plugin marketplace, so each mod installs on its own.

## Installing a mod

At the prompt of a Claude Code terminal session:

```
/plugin install <mod> --marketplace ba0918/claude-mods
```

Answer `y` to add the marketplace, then choose a scope.

## Mods

- [agent-rows](plugins/agent-rows/README.md): the model, effort, context gauge and elapsed time
  in each row of the agent list under the prompt, in columns that line up across rows.
- [statusline-companion](plugins/statusline-companion/README.md): the time left on the prompt
  cache counted down between updates, the weekly Fable allowance and a warning when it is
  missing, in the status line of the `claude-statusline` command. It sends a request to an
  undocumented usage endpoint about every 5 minutes.
- [timeline](plugins/timeline/README.md): a task tree the model maintains for each session, shown
  in a bar above the prompt, a pane, a card for each update and a list of every live session.

## Licence

MIT. See [LICENSE](LICENSE). A mod that adapts another work carries that work's notice in its
own `THIRD_PARTY_NOTICES.md`.
