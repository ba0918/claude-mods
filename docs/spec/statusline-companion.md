# statusline-companion

What the `statusline-companion` mod adds to the status line that the `claude-statusline` command
prints. The command runs once per update and then exits, so it cannot count a time down every
second, and it reaches neither the network nor a credential. The mod does those parts: it
redraws the time left on the prompt cache, inserts the weekly Fable allowance, and warns when
that allowance is missing from the usage response. Repository-wide rules are in
[Repository conventions](repository-conventions.md).

The command marks the places the mod works on. The form of the markers is specified in the
command's repository, in
[Mod markers](https://github.com/ba0918/claude-statusline/blob/main/docs/spec/mod-markers.md);
the names used below (the cache marker, the slot marker, the warning-row marker) are the ones
defined there. The formats and colours the mod must match are in
[Status line rendering](https://github.com/ba0918/claude-statusline/blob/main/docs/spec/status-line-rendering.md)
of the same repository.

The mod rewrites the `text` of the `StatusLine` component. What was observed in a running
session of Claude Code 2.1.332 and what was not is told apart in [Not observed](#not-observed).

## When the mod acts

- The mod changes only a `text` that holds at least one marker it accepts. Any other `text`,
  and a `text` that is absent, is passed on unchanged, so a status line of another command is
  never touched.
- The mod sends no request before it has seen a slot marker in the session.
- When the text holds no SGR sequence, the command ran with colour off; everything the mod
  inserts is then written without colour and without a meter, as the command writes it.
- Width is counted as the command counts it (Display width in the rendering specification): a
  character whose East Asian Width is W, F or A is 2 cells, and SGR sequences and markers are
  none. A terminal that draws the ambiguous characters (`│`, `▀`, `★`, `·`) in one cell shows
  a line narrower than the count, so the mod leaves a detail out a little before the row is
  full, as the command does: the budget line `★  Opus 5 1M · high │ 5h … │ 7d …` counts 74
  cells and fills 58 there, and the Fable allowance with its time counts 32 and fills 25.

Success: in a session whose `statusLine` command is not `claude-statusline`, the status line is
byte for byte what it is without the mod, and no request to the usage endpoint is sent.
Counter-example: a warning row added under the status line of a command that printed no marker.

## Which markers are accepted

Values the command prints next to its markers (the project, branch, worktree and model names)
come from outside it, and one of them could hold the bytes of a marker. The mod therefore
accepts a marker only where the agreement puts it, and never draws text taken from a marker.

- Only markers named `claude-statusline/1` are read. A marker of another version is passed on
  as it is; Claude Code drops it.
- A cache marker is accepted when its opening half holds 1 to 12 decimal digits and nothing
  else after `cache-exp=`, its closing half follows on the same line, and the text between the
  two holds no escape character.
- A slot marker is accepted when it is the last thing on its line. Only the first such line is
  used.
- A warning-row marker is accepted when it is the first thing on the last line.
- A marker that is not accepted is passed on as it is.

Success: a branch named with the bytes of a slot marker in the middle of the place line gets no
Fable allowance inserted after it; the budget line still gets it.
Counter-example: text between the halves of a cache marker copied into what the mod draws.

## Cache countdown

The mod replaces the text between the halves of each accepted cache marker with the time from
now to the marker's epoch second, and keeps the colour codes around it.

- At 300 seconds or more the time is written as the command writes a time to an epoch second
  (`46m`, `1h05m`).
- Below 300 seconds it is written with seconds: `4m12s`, and below one minute `42s`. The seconds
  after minutes are two digits.
- At 0 seconds or less it is `now`, which is what the command writes.
- When the load line with the seconds form is wider than `columns`, the mod writes minutes only
  (`4m`) on that drawing, which is never wider than what the command printed. A line that is
  still too wide is cut by Claude Code at the row's edge.
- The mod asks Claude Code to draw the status line again whenever the text it would write
  differs from the text it last wrote: once a second below 300 seconds, once a minute above.
  The countdown asks for nothing while no cache marker is on screen.

Success: with a marker 400 seconds ahead the line shows `6m`; 101 seconds later it shows
`4m59s`, and one second after that `4m58s`, without the command having run again. After the
epoch second has passed it shows `now` and no further drawing is asked for.
Counter-example: a drawing asked for every second while the line shows `46m`.

## Fable allowance

The weekly allowance of the Fable model is not in the input Claude Code gives the command. The
mod reads it from the usage endpoint and inserts it at the accepted slot marker.

### Fetching

- The request is `GET https://api.anthropic.com/api/oauth/usage` with the header
  `anthropic-beta: oauth-2025-04-20`. The credential is added by Claude Code:
  the mod passes the handle of `$.session.authorize()` to `$.http.fetch` and never holds the
  token. The endpoint is not a documented API.
- The allowance is the element of `limits` whose `kind` is `weekly_scoped` and whose
  `scope.model.display_name` is `Fable`, with a number `percent` and an ISO 8601 `resets_at`.
- The result of the last request is kept in the mod's store, which every session of the same
  user reads: the time of the request, and either the allowance, or that the response held
  none.
- A session sends a request when the kept result is 5 minutes old or older, or when there is
  none. It checks once after the first slot marker and then every minute. Two sessions that
  check at the same moment may both send one.
- A drawing never waits for a request. It draws what is kept; when a request of this session
  brings a result that changes the status line, the mod asks for a drawing, so the result shows
  without waiting for the command to run again.
- A request fails when `$.session.authorize()` gives no handle, when the request is refused or
  does not answer with status 200, or when the body is not JSON with a `limits` array. A failed
  request leaves the kept result as it is.

Success: with three sessions open for an hour, the usage endpoint receives about 12 requests,
not 36.
Counter-example: a status line that appears a second late because the drawing waited for the
response.

### Drawing

The allowance is drawn like the command's `7d` segment: the separator, the label `Fable`
dimmed, the rate meter for a window of 604,800 seconds, the percentage in the rate level
colour, and the time to `resets_at` dimmed.

```
★  Opus 5.5 1M · high │ 5h ▀▀▀▀▀▀ 5% 50m │ 7d ▀▀▀▀▀▀ 58% 3d09h │ Fable ▀▀▀▀▀▀ 39% 5d21h
```

- When the kept result is 10 minutes old or older, the percentage is dimmed and followed by
  `?` (`39%?`); the meter and the time stay.
- When the budget line with the allowance is wider than `columns`, the time to `resets_at` is
  left out; when it is still wider, the allowance is not drawn.
- Nothing is drawn when no allowance is kept, and when the budget line has no accepted slot
  marker (the command drops it from a line it had to cut).

Success: a kept allowance of 39 % resetting in 5 days and 21 hours, requested 2 minutes ago, is
drawn as above after the `7d` segment; requested 11 minutes ago it shows `39%?` dimmed.
Counter-example: an allowance that pushes the `7d` segment off the row's edge.

## Warning

When the last request succeeded and its response held no Fable allowance, the mod writes
`usage.limits.Fable` in the warning row, in the row's yellow.

- When the last line starts with an accepted warning-row marker, the mod appends a space and
  the words to that line.
- Otherwise the mod adds a last line: `❗`, a space and the words.
- A failed request gives no warning; the allowance turns stale instead.

Claude Code cuts the answer at `maxRows` lines from the top, so where fewer rows are to spare
than the status line has, the warning row is the one that is lost.

Success: with a response whose `limits` has no `weekly_scoped` element for Fable and a command
that printed three lines, the status line has a fourth line `❗ usage.limits.Fable`; with a
command that printed its own warning row `❗ cost.total_cost_usd`, that row reads
`❗ cost.total_cost_usd usage.limits.Fable` and no line is added.
Counter-example: a warning shown because the network was down.

## Not built

- The command itself, and anything it prints: the mod only rewrites the marked places.
- Counting down the times to the rate windows' resets: they stay as the command printed them.
- Settings: the 5 and 10 minutes, the 300 seconds, the model whose allowance is shown.
- A lock that keeps two sessions from requesting at the same moment.
- A warning that the endpoint or the credential failed.

## Rejected

- `cold` once the cache marker's time has passed: the marker wraps the time only, so the line
  would read `warm cold`; the command writes `now` for the same state.
- Letting the seconds form push the load line past the row's edge: Claude Code would cut the
  elapsed time at the end of the line for three cells of seconds.
- Asking for a drawing every second at all times: with one status line it took about twice the
  processor time of an idle session (0.84 s against 0.44 s in 60 s, one measurement each).
- Guessing the command's warning row from the `❗` character, and the budget line from its
  position: the markers say which they are.
- The command requesting the allowance: decided in the command's specification.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- The mod's store as the place of the kept result, instead of a file.
- The words `usage.limits.Fable`.
- Checking the age of the kept result once a minute.
- The 12 digits accepted in a cache marker.

## Not observed

Observed in a running session with a prototype: the command is given `COLUMNS` equal to the
terminal's columns (160) while `columns` is 156; `maxRows` is 5 and an answer of six lines
loses its sixth; a line wider than the row is cut with `…`, also in the middle of coloured
full-width text; a value one session writes to the store is read by another running session
within seconds, in 1 ms; a drawing asked for once a second arrives once a second. Observed by
the command's author with another prototype: markers are not drawn without a mod, the text
between a pair of markers can be replaced, a fourth line can be added in fullscreen, and the
usage request answers with a Fable element.

Observed with the mod itself and the built command, in terminals 160, 84 and 60 columns wide:
the countdown reading `5m`, then `4m50s` and counting every second, `58s` below a minute and
`now` at the epoch second, after which it stayed; the Fable allowance of the real usage response
after the `7d` segment, left out at 84 columns, where the line would not fit; the command's own
warning row drawn unchanged; a budget line the command had cut drawn without the allowance.

Not observed:

- The warning, the stale allowance, and a drawing asked for when a request brings a new result:
  these are covered by tests only.
- A response without a Fable element, a refused request, and a session without a first-party
  credential.
- With colour off, a branch name that ends in the bytes of a slot marker makes the place line
  the first line ending in one, and the allowance would be inserted there.
- `maxRows` below the number of lines the command printed.
- A status line drawn with colour off.
