# Plan: repository conventions and the timeline mod

## Goal

The repository installs as the `claude-mods` marketplace, and its first mod, `timeline`, gives
every session a task tree the model maintains, shown in a bar, a pane, a card and a list of all
live sessions, so a person running several sessions sees what each is doing and why.

## Specification

Every step rests on one or more of these. Read the sections a step links before starting it.

- [Repository conventions](../spec/repository-conventions.md)
- [timeline: task tree](../spec/timeline-task-tree.md)
- [timeline: storage](../spec/timeline-storage.md)
- [timeline: display](../spec/timeline-display.md)
- [timeline: sessions](../spec/timeline-sessions.md)
- The glossary, [CONTEXT.md](../../CONTEXT.md). Its terms (session, child session, subagent,
  tree, main conversation, live, running, blocked, awaiting input, awaiting permission, trail,
  new change, works) are used here with exactly those meanings.

Every "Not built" section in those files is binding. Building anything listed there, or anything
the specifications do not ask for, is out of scope.

## Approach and why

### Order

The person decided that the repository conventions are built first and the mod after. Inside the
mod the order follows the dependencies: the pure task model first (everything else reads it),
then the tool logic over it, then storage, then the hooks that bind the session, the tools and
the guidance, then session state, and the views last, because each view only reads what the
earlier steps produce. The bar needs other sessions' counts, so reading other sessions' files
comes before the bar.

### How the code is shaped

The mod is one plugin folder, `plugins/timeline/`. Decisions and computations are pure
functions in their own files and are tested directly; the hooks module only wires events to
them. This keeps nearly every requirement testable without the engine, and leaves the engine
tests (through the test kit) for what only the engine can show: which events are answered and
how.

Proposed layout (file names and the split are left to the implementer; the separation of pure
logic from hooks is not):

```
plugins/timeline/
  .claude-plugin/plugin.json      manifest, userConfig, "types"
  hooks/hooks.json                { "modules": ["./register.tsx"] }
  hooks/register.tsx              on(...) wiring only
  hooks/model/...                 pure: task model, tools, guidance texts, stored-file format,
                                  liveness, deletion choice, session state, session list
  hooks/view/...                  pure: labels, icons, colours, percentages, bar shares,
                                  and the view trees (functions taking the element table)
  hooks/session/...               functions taking `$`: binding a session, file I/O, timers
  types/index.d.ts                state contract for `$.state`
  tests/...                       *.test.ts and *.test.tsx
  THIRD_PARTY_NOTICES.md
  README.md, README.ja.md, README.i18n.yaml
```

A `tsconfig.json` at the mod's top level that extends `./.claude-plugin/types/tsconfig.json` is
allowed, as the reference describes; the engine writes and git-ignores `.claude-plugin/types/`
itself, so never commit that folder.

### Platform facts the steps rely on

Claude Code 2.1.332; the mods API is early access. The authority is the type declaration file.
Copies of the reference, the types and examples are in the main checkout's
`.agents/scratch/plugin-authoring/` (from the worktree: `../../scratch/plugin-authoring/`):
`reference.md`, `types/claude-code.d.ts` (about 29,500 lines: search it, do not read it whole),
and `examples/` (`pane.tsx`, `band.tsx`, `tool-call.ts`, `pane.test.tsx`, `menu.test.tsx`, and
their state contracts). That folder is not tracked and is read-only for this work. If it is
missing, the same declarations are laid into `plugins/timeline/.claude-plugin/types/` whenever an
interactive session loads the mod with `claude --plugin-dir plugins/timeline`, and the
`plugin-authoring` skill, where installed, carries the reference. A visual prototype the person
accepted is at the main checkout's `.agents/scratch/design-prototype/hooks/register.tsx`; its
layout and colours are the model for the views, but its icons are older than the icon table in
the display specification, which wins.

Facts established by reading the types and by throwaway probes:

- A mod is `.claude-plugin/plugin.json`, `hooks/hooks.json` naming one module, and that module
  exporting `register: Register = (on, options) => {...}`. `options` holds the `userConfig`
  values (string, number, boolean or string list; a string field may list `options`, shown as a
  picker in `/config`). A change of option reloads the module.
- The module has no Node and no DOM: no `require`, no `node:` modules, no `Buffer`, no
  `process`. It has `crypto.randomUUID`, `crypto.subtle`, TextEncoder/TextDecoder, URL,
  structuredClone, AbortController. It may import only its own files by relative path and
  `claude-code`; npm packages are refused by validate, so input validation is written by hand.
  `import()` is not allowed.
- `claude plugin validate` refuses a function that receives `$` unless it is declared at the top
  level of a file (a function declaration or a `const` bound to one) or imported from a file of
  the mod. Never define such a helper inside `register`.
- `$.env.get` takes the variable name as a string literal only (`$.env.get("HOME")`); validate
  lists the names read.
- Time and timers come from `$.clock` (`now`, `every`, `after`). `$.clock.every` timers stop at a
  hot reload, and `session.start` does not fire again after one.
- Files: `$.fs.read`, `write` (creates folders; one write or read is capped at 4 MiB), `list`
  (entries with `name`, `kind`, `size`, `mtimeMs`), `exists`, `stat`. There is no delete.
  `$.process.run(argv)` runs a host command without a shell (CLI only).
- `$.state` holds named values for the session, survives a hot reload, and a read while drawing
  subscribes the drawing, so a later write redraws it. It is **empty after `--resume`** (same
  session id). Files and `$.store` survive. A render hook may not write state. A state contract
  file must export at least one type at its top level and declare
  `declare module 'claude-code' { interface PluginState { 'timeline': {...} } }`; it is named in
  `plugin.json` as `"types": "./types/index.d.ts"`. `export {}` alone is refused.
- Sessions: `session.start` fires once when the process's session is ready and is awaited before
  the first prompt; `$.tool.register` and `$.command.register` reject before it. `session.end`
  carries `reason` (`clear`, `resume`, `prompt_input_exit`, `other`, …). After `/clear` no
  `session.start` fires for the new session id. `classic.SessionStart` carries `source`
  (`startup`, `resume`, `clear`, `compact`, `fork`), `session_id` and `transcript_path`;
  `classic.UserPromptSubmit` and `classic.Stop` carry `session_id` and `transcript_path`. The
  transcript file did not exist at session start and existed at the first Stop.
  `$.session.id()` and `$.session.cwd()` read the current session.
- Tools: `$.tool.register({ name, description, inputSchema, isDeferred: false })` lists the tool
  as `mcp__timeline__<name>` with its schema in the first request's tool list (not behind tool
  search). It is served by `on('tool.run', { tool: 'mcp__timeline__<name>' }, ...)` returning
  `{ result }` (a string result is fine) or `{ deny: text }`, which is the call's error.
  `e.tool_use_id` identifies the call. `tool.offer` asks per tool and loop, with `for` (`list` or
  `call`) and `agentId` present for a subagent's loop; `{ isOffered: false }` hides the tool or
  refuses that call. A `tool.list` hook decides the session's tool pool:
  `const listed = await next(e)` resolves `{ value }`, and the hook returns
  `{ value: filtered }`.
- A hook on `tool.call` or `tool.run` that may match a tool (a hook with no tool matcher matches
  every tool) turns off, for that tool, moving it to the background, its live output and Code
  Mode's wait. So the mod hooks `tool.call` and `tool.run` only with its own four tools' names,
  and never with a hook that could match another tool.
- `tool.run` input carries `tool_use_id` and `agentId`; in a test, `$.tool.call(...)` drops a
  given `tool_use_id` and mints its own, while `$.tool.run({ tool, tool_use_id, ... })` keeps it.
- `$.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })` adds a
  row the model reads and the person does not see; it waits for the loop's next request and is
  sent right behind the tool results, as a `tool.call` context is.
- Guidance: `prompt.compose` is raised for the main conversation and not for a subagent; its
  hook returns `{ sections: [...composed.sections, { id: 'timeline:…', text, scope: 'session' }] }`
  around `await next(e)`. `prompt.submit` carries `text`, `command` (a slash command), `isMeta`,
  `origin` (`composer`, `bridge`, `sdk`, …) and accepts `next({ ...e, context: [...] })`.
- Turns: `turn.start` and `turn.complete` carry `agentId` for a subagent and none for the main
  conversation. `turn.step` is raised for each model request and is a streaming event: its hook
  must be an async generator (`async function* ($, e, next) { return yield* next(e) }`).
- Permission dialog: `tool.check` answering `ask` and then a `classic.PermissionRequest` whose
  answer from the rest of the chain carries no `decision` mark a dialog opening; a
  `PermissionRequest` hook beneath that answers with a `decision` (allow or deny) shows no
  dialog. `next(e)` of `classic.PermissionRequest` resolves while the dialog is still on screen,
  so reading the answer does not wait for the person. `classic.PermissionRequest` carries `tool_name` and `tool_input` but no
  `tool_use_id`. No event marks the dialog closing except `tool.run` of the allowed call, which
  the mod does not hook (the cost above); `classic.PostToolUse`, `classic.PostToolUseFailure`
  and `classic.PermissionDenied` fire when a call ends, fails or is refused, each with
  `tool_name` and `tool_input`.
- Drawing: `on('ui.render', { component }, ...)` with `const { Box, Text, Button } =
  $.ui.resolve(e)`; JSX with `h` as factory. `AbovePrompt` props carry `bodyColumns`,
  `hasSurvey` (yield with `next(e)` while true). `Pane` props carry `placement`
  (`dock` | `inline` | `widget`, treat unknown as `dock`), `bodyColumns`, `isFocused`, `scroll`;
  `$.ui.open({ id, title, columns? })` opens it and `ui.render` with `{ component: 'Pane',
  requestId: id }` draws it; a pane opened unasked docks only from 144 columns. `ToolUse` props
  carry `tool`, `tool_use_id`, `input`, `isRunning`, `isErrored`, `isExpanded` (pass through when
  true) and `output` (the stored result once resolved). A `Button` takes `key`, `label`, `plain`,
  `hotkey` (one digit or letter) and `onPress`. Box with `justifyContent="space-between"` and Text
  `wrap="truncate-end"` kept Japanese text aligned in a real terminal. Colours are theme keys
  (`success`, `suggestion`, `warning`, `inactive`, `claude`) or `dimColor`.
- `$.command.register({ name, description })` at `session.start`, served by
  `on('command.run', { command: name }, ...)` returning `{ text }`.
- Tests: `claude plugin test <folder>` runs every `*.test.ts` and `*.test.tsx` under the folder
  against the engine. The kit is imported from `claude-code/testing`: `test`, `describe`,
  `expect`, `mock.clock`, `mock.store`, `mock.env`, `mock.session` (rows appended).
  `test(name, { options }, body)` sets `userConfig` values. The body receives the engine's `$`
  (raise events with `$.session.start(...)`, `$.tool.call({ tool, ..., agentId? })`,
  `$.classic.SessionStart({ source })`, `$.ui.mount({ plugin, surface, component, props,
  requestId? })` then `find`, `findAll`, `press`, `key`) and the test's own `on`, whose hooks sit
  beneath the plugin and stand for the engine: a call on `$` is answered `{ value }`, an event by
  its own result. Beneath the test's hooks the kit answers only `$.state`, `ui.render`,
  `$.ui.invalidate` and `session.append`; every other call the mod makes (`session.id`,
  `session.cwd`, `session.machine`, `env.get`, `clock.*`, `fs.*`, `process.run`,
  `tool.register`, `command.register`, `ui.open`) throws unless the test answers it. There is no
  `mock.fs`; the types say a test's own `on('fs.read', ...)` answers with `{ value }`, which
  Step 2 confirms.

### Provisional answers

Judgments the specifications do not make. Each is what the plan chose, why, where the evidence
is, and what the person would say to overturn it.

1. **Deleting a file runs a host command.** `$.fs` has no delete, so an old file is removed with
   `$.process.run(["rm", "-f", "--", path])`. Where `$.session.machine()` reports Windows, no
   command runs and the file is left, since no removal command was checked there. Only a file
   whose name is a session id (letters, digits and hyphens, then `.json`) is considered. A failed
   or impossible removal leaves the file; the next session start tries again. Why: it is the only
   removal the API offers. Evidence: the `fs` noun in `types/claude-code.d.ts` (methods read,
   write, list, exists, stat, ancestors) and the `process` noun beside it. Overturn: "do not run
   commands from the mod; leave old files until Claude Code offers a delete", or "delete old files
   on Windows too", which needs a removal checked on a Windows machine.
2. **The removal itself is checked by the person; the choice of files is tested.** A test can
   show which files the rule picks; it cannot show a file gone without asserting the mod's
   internal command, which the specification does not declare. So the choice is a pure function
   under test, and the removal joins the person's check that
   [the storage verification](../spec/timeline-storage.md#verification) already provides for.
   Evidence: the deletion rule in [Deleting old files](../spec/timeline-storage.md#deleting-old-files)
   names no mechanism. Overturn: "pin the command in a test".
3. **The stored file's size limit is a refusal.** One write or read is capped at 4 MiB, and 30
   trees of 500 tasks with 4000-character details can exceed it. A `tree` or `tasks` call whose
   resulting file would exceed 4 MiB of UTF-8 JSON is refused with an error that says the
   session's timeline storage is full, and nothing changes. Why: it keeps "applied whole or not
   at all" and never leaves a file the mod cannot read back. Evidence: the `fs.read` and
   `fs.write` docs in the types ("over 4 MiB rejects"). Overturn: "split the file" or "drop old
   history instead".
4. **The configuration directory.** `$.env.get("CLAUDE_CONFIG_DIR")` when non-empty, otherwise
   `$.env.get("HOME")` then `$.env.get("USERPROFILE")` followed by `/.claude`. The mod's folder
   is `<configuration directory>/timeline/sessions/`, one `<session id>.json` each. When no
   directory can be found, the session behaves as when storage is unavailable. Evidence:
   [Files](../spec/timeline-storage.md#files) (directory rule; folder name delegated);
   `$.process.hookEnv()`'s `CLAUDE_PLUGIN_DATA` was not used because a `--plugin-dir` copy and an
   installed copy would get different folders and split the session list. Overturn: "use the
   plugin data folder".
5. **Binding a session does not wait for `session.start`.** A top-level helper keyed on
   `$.session.id()` runs at every entry point the mod uses (`session.start`,
   `classic.SessionStart`, `classic.Stop`, `prompt.submit`, `turn.start`, `turn.complete`, the
   tool hooks, the timers), never from `ui.render`, which may not write state: a render draws
   from whatever is bound and nothing before that. When the id differs from the one bound, it
   closes the old binding (ended mark when that session has a file), then binds the new id:
   child-session gate, load of the file (which clears the ended mark and sets the state to
   awaiting input, or every task done, since no turn runs at a bind), deletion of old files, the
   opening of the pane, and, if not already done in this module environment, the registration
   of the four tools and `/timeline` (registering again replaces) and the timers (a module
   variable is right for "done here", since a reload, an option change included, makes a fresh
   environment and stops the old timers). Why: after `/clear` no `session.start` fires,
   `$.state` is empty after `--resume`, and timers stop at a hot reload.
   Evidence: the platform facts above. Overturn: none expected; it is the only way the
   specified resume and clear behaviour can hold.
6. **Old-file deletion runs at each bind of a new session id**: process start, `--resume`,
   `/clear` and `/resume`. Evidence: [Deleting old files](../spec/timeline-storage.md#deleting-old-files)
   says "at session start", and each of these starts a session in the glossary's sense.
   Overturn: "only at process start".
7. **Awaiting permission ends when the call that asked ends, with no hook on other tools.** The
   state becomes awaiting permission at a `classic.PermissionRequest` whose answer from the rest
   of the chain carries no `decision` (main conversation or subagent: either dialog stops the
   session); a request a hook beneath answers opens no dialog and changes nothing. The mod remembers each open request by tool name
   and input, since the request event has no `tool_use_id`, and by the loop that asked (the
   classic hook input's `agent_id`; absent for the main conversation). A request closes at the
   `classic.PostToolUse`, `classic.PostToolUseFailure` or `classic.PermissionDenied` of the same
   loop whose tool name and input match it; a call that does not match leaves the state as it
   is. A loop's own next `turn.step` and its `turn.complete` (their `agentId`; absent for the
   main conversation) close that loop's open requests, in case an input was rewritten after it
   was asked for; another loop's events leave them open. Why: a `tool.run` hook that could match any tool would
   turn off, for every tool, moving it to the background, its live output and Code Mode's wait
   (the platform facts above), and the sessions specification's counter-example rules out
   showing a session at a dialog as running because another call ended. Consequence: the success
   line of [Session state](../spec/timeline-sessions.md#session-state) ("after the person
   answers, it is running") holds once the allowed call ends, not when the person answers; a
   long call the person allowed shows as awaiting permission until it ends. Evidence: the
   `tool.run` remarks in the types ("a hook that may match a tool, even one that only passes
   `next(e)` on, turns off for that tool … the move to the background, a served call's live
   output"); `PermissionRequestHookInput` has no `tool_use_id`. Overturn: "hook `tool.run` for
   all tools so the state is running as soon as the person allows", accepting that cost.
8. **The reminder is an appended row, not a tool-result context.** When the count reaches the
   setting at a main-conversation request whose response contains a tool use (seen in the
   `turn.step` chunks passing through), the mod calls `$.session.append` with a `user` row,
   which the engine sends right behind that tool's result. A request that is the turn's final
   answer appends nothing; the next turn restarts the count anyway. Why: attaching `context` at
   `tool.call` needs a `tool.call` hook matching every tool, which turns off backgrounding, live
   output and Code Mode's wait for every tool (the platform facts above). Evidence: the
   `session.append` section of `reference.md` ("sent right behind tool results, as a
   `tool.call` context is"). Overturn: "attach it to the tool result itself".
9. **Which prompt counts as the person's.** A `prompt.submit` with no `command`, not `isMeta`,
   and `origin.kind` of `composer`, `bridge` or `sdk` is the person's prompt. It sets the time of
   the last prompt (which ends "new") and is the prompt the turn-start state context is attached
   to. Evidence:
   [New changes](../spec/timeline-display.md#new-changes) and
   [State at the start of a turn](../spec/timeline-task-tree.md#state-at-the-start-of-a-turn)
   say "the person submits a prompt"; the `PromptOrigin` type lists the kinds. Overturn: "a
   scheduled or notification prompt also ends new".
10. **Idempotency is kept in `$.state`, not in the file.** The results of applied `tree` and
    `tasks` calls are remembered by tool-use id (the last 200) in session state. A repeat after a
    `--resume` is not guarded. Why: the file's contents are listed in
    [Files](../spec/timeline-storage.md#files) and receipts are not among them; a model does not
    repeat a tool-use id across a resume. Overturn: "persist the receipts too".
11. **What a `tasks` call "changed".** The summary counts and lists the tasks a patch changed
    (any recorded field) and the tasks retired through `subtree`; groups whose derived status or
    progress moved are not counted. Why: the success line counts 2 for one completed leaf and one
    added, which only holds without the parent group. Evidence:
    [`tasks`](../spec/timeline-task-tree.md#tasks); the Harness `receipts.ts` counts the same way.
    Overturn: "count the derived groups too".
12. **What enters the trail.** Every revision made by a patch or by `subtree` retirement (each
    revision records whether it was derived); derived group revisions never. Evidence:
    [Pane](../spec/timeline-display.md#this-session-docked) item 6 and the rejection of showing
    derived changes in [Rejected](../spec/timeline-display.md#rejected). Overturn: "only
    revisions of tasks that are leaves now".
13. **"Time since its last task change"** in the session list is the newest revision time over
    all of that session's trees, and the same time orders blocks within one state. Evidence:
    [Session list](../spec/timeline-sessions.md#session-list). Overturn: "only the selected
    tree's".
14. **Storage unavailable in the pane.** The pane is not opened unasked; `/timeline` opens it,
    and its This session tab shows the same one line as the bar; All sessions still works and
    lists other sessions. Evidence: [Files](../spec/timeline-storage.md#files) ("left out of the
    pane and the session list") and [Bar](../spec/timeline-display.md#bar). Overturn: "show
    nothing at all in the pane".
15. **Card data comes from the tool's result.** The `tasks` result is JSON text the model reads,
    holding the tree id, progress, status and the change summary; the card parses
    `ToolUse` `props.output` (a string, or an object holding the text, whichever the engine
    gives) and draws Claude Code's own row when it cannot. Why: `$.state` is gone after a resume
    and the transcript keeps the result. Evidence: `ToolUse.output` in the types ("the stored
    result once the call has resolved"). Overturn: "keep summaries in the stored file".
16. **A reminder setting that is not a positive integer counts as 24.** Evidence:
    [Settings](../spec/timeline-task-tree.md#settings) gives the domain and the default, not the
    handling of a bad value. Overturn: "refuse to load the mod".
17. **No command, no tool in a child session.** `/timeline` is not registered there either.
    Evidence: [Where the mod works](../spec/timeline-task-tree.md#where-the-mod-works) ("draws
    nothing"). Overturn: "keep `/timeline` so the person can see the parent's list".
18. **Settings field keys**: `language` (string, `options` `en` and `ja`, default `en`),
    `keepBuiltinTaskTools` (boolean, default false), `openPaneAutomatically` (boolean, default
    true), `requestsBeforeReminder` (number, default 24), each with a title and description in
    English. Evidence: [Settings](../spec/timeline-task-tree.md#settings). Overturn: different
    names, before the first release only.
19. **Root licence holder.** `LICENSE` reads "Copyright (c) 2026 ba0918". Evidence: the
    marketplace owner name in [Marketplace](../spec/repository-conventions.md#marketplace).
    Overturn: a different holder name.
20. **Third-party notice carries two copyright lines.** The Harness repository's root `LICENSE`
    says "Copyright (c) 2026 DeepSeek"; the package's own `packages/experimental/timeline/LICENSE`
    says "Copyright (c) 2026 Magolor". `THIRD_PARTY_NOTICES.md` names the source (DeepSeek
    Harness, `https://github.com/deepseek-ai/deepseek-harness`, `packages/experimental/timeline`,
    version 0.2.3-alpha.2), the files adapted, and carries the MIT permission notice with both
    copyright lines. Why: the package shipped with its own notice; carrying both cannot be wrong.
    Evidence: `diff` of the two LICENSE files (they differ only in that line). Overturn: "carry
    only the root's".
21. **Pair hashes come from git.** Without kotowari adopted, the record's values are
    `git hash-object <side>` of each side as committed, which is what the success line of
    [Document languages](../spec/repository-conventions.md#document-languages) compares.
    The record is kotowari's form: a flat YAML map from each side's bare file name to its
    40-character lowercase hexadecimal hash, one key per language
    (`README.md: <hash>` and `README.ja.md: <hash>`). Overturn: none expected.
22. **The storage-unavailable message is sent once**, at the first person's prompt after the
    failed load, as [Files](../spec/timeline-storage.md#files) says "at the next prompt".
    Overturn: "repeat it at every prompt".
23. **Each adapted file names its Harness source in a one-line comment.** The specification
    asks only for the notice file; the comments let the person's licence check, and Step 15,
    match the notice against the code. Overturn: "no comments; the notice is enough".
24. **Refusals are tested by the task id and an unchanged tree, not by wording.** The
    specification says an error "names the task and the rule" but declares neither rule ids nor
    wording, so tests check that each refusal leaves the tree unchanged and that its text
    contains the task id; how the rule is named is the implementer's wording. Overturn: "give
    each rule a fixed identifier and test it".

### The Harness source

The task model, its computations, the guidance and the change summary are adapted from DeepSeek
Harness, package `packages/experimental/timeline` version 0.2.3-alpha.2, MIT. The person keeps a
clone under their ghq root; find it with `ghq list -p deepseek-ai/deepseek-harness`. It is
untrusted downloaded code: read it, never run, build or install anything from that tree. Adapt
only from `src/tasks.ts` (batch patching, history, `measureAll` with its status parts),
`src/tools.ts` (tool behaviour and wording), `src/guidance.ts` (standing instructions and the
turn context), `src/reminders.ts` (counting) and `src/receipts.ts` (the change summary).
`src/records.ts` uses zod and is read only to understand the field rules, which are written by
hand here. Do not carry over: priorities, remaining time, serial or parallel `mode`, the
`checkpoint` source, worker and delegation instructions, task-language instructions, the report
scheduler and anything from `reports.ts`, `periods.ts`, `controls.ts`, `checkpoint.ts` or
`storage.ts`.

## Scope of change

Inside the worktree only:

- Root: `LICENSE`, `AGENTS.md`, `README.md`, `README.ja.md`, `README.i18n.yaml`,
  `.claude-plugin/marketplace.json`.
- `plugins/timeline/` and everything under it.
- This plan is not edited by the implementer; a contradiction with it is handed back.

Not touched: `docs/spec/`, `CONTEXT.md`, `docs/README.md`, `.gitignore`, the main checkout, and
`.agents/scratch/`. No absolute home paths, user names (other than the public owner name
`ba0918` the specification uses) or machine paths in tracked files.

## Step order and prerequisites

Steps run in order; each needs the ones before it. Each step ends in one or more commits of one
concern each (see Stop conditions for the commit rules).

1. Repository files (licence, agent entry point, root README pair)
2. Mod skeleton, marketplace, and the test kit spike
3. Task model
4. Tool logic
5. Stored file, liveness and deletion choice
6. Binding a session, storage I/O, the four tools
7. Guidance to the model
8. Session state
9. Labels, icons, percentages and bars
10. Reading other sessions
11. Bar
12. Card
13. Pane, This session
14. Pane, All sessions
15. Mod README pair, root README update, final checks
16. Review by a person

## Steps

### Step 1 — Repository files

Purpose: give the repository its licence, the agent entry point and the bilingual root README.
Specification: [Licence](../spec/repository-conventions.md#licence),
[Agent entry point](../spec/repository-conventions.md#agent-entry-point),
[Document languages](../spec/repository-conventions.md#document-languages),
[Delegated](../spec/repository-conventions.md#delegated).
Prerequisites: none.
May change: `LICENSE`, `AGENTS.md`, `README.md`, `README.ja.md`, `README.i18n.yaml`.
Done when:
- `LICENSE` holds the MIT text with the holder from provisional answer 19.
- `AGENTS.md` (English) links `docs/README.md` by a relative link and says nothing that
  repeats the specifications.
- `README.md` and `README.ja.md` exist with the switcher lines exactly as the specification
  shows; they say what the repository is, how a mod installs
  (`/plugin install <mod> --marketplace ba0918/claude-mods`) and the licence. No mod list yet:
  Step 15 adds it.
- `README.i18n.yaml` is in the form of provisional answer 21.
Shown by: check —
1. `test -f LICENSE && grep -q 'MIT License' LICENSE`
2. `grep -q '](docs/README.md)' AGENTS.md`
3. `tail -n +2 README.md | grep -m1 -v '^\s*$'` prints `English | [日本語](README.ja.md)`, and
   the same on `README.ja.md` prints `[English](README.md) | 日本語` (line 1 is the title).
4. After committing the pair, `git hash-object README.md` and `git hash-object README.ja.md`
   equal the values in `README.i18n.yaml`. The record and both sides go in one commit: write the
   sides, compute the hashes with `git hash-object`, write the record, commit all three.
Left to the implementer: README sections and wording.
Stop and hand back if: none.

### Step 2 — Mod skeleton, marketplace, and the test kit spike

Purpose: make the repository a marketplace listing a loadable, empty `timeline` mod, and settle
what the test kit can stand in for.
Specification: [Layout](../spec/repository-conventions.md#layout),
[Marketplace](../spec/repository-conventions.md#marketplace),
[Settings](../spec/timeline-task-tree.md#settings),
[Verification](../spec/timeline-storage.md#verification).
Prerequisites: Step 1.
May change: `.claude-plugin/marketplace.json`, `plugins/timeline/.claude-plugin/plugin.json`,
`plugins/timeline/hooks/hooks.json`, `plugins/timeline/hooks/register.tsx`,
`plugins/timeline/tsconfig.json`, `plugins/timeline/tests/` (the shared helper).
Done when:
- `marketplace.json` has `name` `claude-mods`, owner name `ba0918`, and exactly one entry,
  `timeline`, with `source` `./plugins/timeline`.
- `plugin.json` has `name` `timeline`, a version, an English description and the four
  `userConfig` fields of provisional answer 18. `register` registers nothing yet.
- Spike, not committed: a throwaway test and a throwaway hook of the mod that show (a) the test's
  own `on('fs.write' | 'fs.read' | 'fs.exists' | 'fs.list' | 'fs.stat', ...)` hooks, answering
  from an in-memory map with `{ value }`, reach the mod's `$.fs` calls, and how to answer a
  missing file so the mod's code sees a rejection; (b) a test that imports a pure module of the
  mod by relative path and raises no engine event runs; (c) `$.tool.run({ tool, tool_use_id,
  ... })` from a test reaches the mod's `tool.run` hook with that id. The throwaway files are
  deleted before the commit; the outcome is reported to the caller in one sentence each.
- Kept and committed: a shared test helper under `plugins/timeline/tests/` that installs, on a
  test's `on`, `mock.env` (with `CLAUDE_CONFIG_DIR` set), `mock.clock`, the in-memory file
  system of (a) with a way to seed and read files, and answers for `session.id` (changeable
  during a test), `session.cwd`, `session.machine`, `process.run` (recording argv),
  `tool.register`, `command.register` and `ui.open` (recording calls). Every kit test from Step
  6 on uses it. It has no test of its own; its subject is the tests.
Shown by: check —
1. `claude plugin validate plugins/timeline` reports no error.
2. `claude plugin validate .` reports no error.
3. `jq -r '.plugins[].name' .claude-plugin/marketplace.json | sort` equals
   `ls -d plugins/*/.claude-plugin/plugin.json | cut -d/ -f2 | sort`.
4. `git status --short` lists no spike file.
Left to the implementer: the version string's starting value; how the spike is written.
Stop and hand back if: `claude plugin validate .` refuses the marketplace for a reason that a
change inside the files above cannot fix; or (a), (b) or (c) fails. Every kit test of a bound
session needs the file calls answered (the kit throws on an unanswered call), so without (a)
the plan's testing approach does not hold; the caller then decides how far
[Verification](../spec/timeline-storage.md#verification)'s fallback to the person reaches.

### Step 3 — Task model

Purpose: the trees, the batch patching with every refusal and effect, progress, derived status
and history, as pure functions.
Specification: [Task model](../spec/timeline-task-tree.md#task-model),
[Applying a batch of patches](../spec/timeline-task-tree.md#applying-a-batch-of-patches),
[Progress and derived status](../spec/timeline-task-tree.md#progress-and-derived-status),
[History](../spec/timeline-task-tree.md#history),
[Licence](../spec/repository-conventions.md#licence).
Prerequisites: Step 2.
May change: `plugins/timeline/hooks/model/`, `plugins/timeline/tests/`,
`plugins/timeline/THIRD_PARTY_NOTICES.md`.
Done when: one pure function applies a batch to a tree at a given time and returns either the
new tree with its revisions or an error naming the task and the rule; another measures progress
and derived status for every task, group and the tree, with the weighted share of unfinished
leaves per status (needed by the bars in Step 9). Tasks keep insertion order. Field limits from
the task model tables are enforced (lengths, `done` bounds, positive `weight`, 500 tasks).
`THIRD_PARTY_NOTICES.md` exists as provisional answer 20 describes, and each adapted file
carries the comment of provisional answer 23 (Steps 4 and 7 add the same for what they adapt
from `tools.ts`, `receipts.ts`, `guidance.ts` and `reminders.ts`).
Shown by: test — RED → GREEN → REFACTOR, one test per behaviour:
- a batch whose second patch is invalid leaves the first unapplied and errors with a text that
  contains the task id (provisional answer 24);
- each refusal in the list leaves the tree unchanged (one test per rule: duplicate patch, new task without title,
  `completed > total`, pending with `completed > 0`, change of status/done/parent/weight without
  note, entering paused/blocked/retired without note, retired patched without status, unknown
  parent, cycle, non-retired under retired parent, status or done on a group, `subtree` without
  retired, over 500 tasks);
- `done` without `status` derives the status; `done` status sets `completed = total`;
- `subtree` retirement retires every descendant and needs only the patched task's note;
- becoming a group resets `done`; losing the last child keeps the last derived status;
- weighted progress: done weight 3 and pending weight 1 give 0.75; splitting the weight-3 task
  into two children, one done, gives 0.375; a group not done is capped at 0.9999;
- derived status precedence (done, active, blocked, paused, pending); an empty tree is 0 and
  pending;
- two updates to a leaf add two revisions in time order with their notes; a patch that changes
  no recorded field adds none; the parent group and each `subtree` descendant get a revision in
  the same write, the group's marked derived (provisional answer 12).
Left to the implementer: internal types, function names, file split.
Stop and hand back if: a Harness computation disagrees with a specification rule; the
specification wins, and if the two cannot both be read as intended, hand back.

### Step 4 — Tool logic

Purpose: input validation, results and errors of `tree`, `tasks`, `pull` and `read`, the change
summary, and the session-level limit of 30 trees, as pure functions over a session model.
Specification: [Tools](../spec/timeline-task-tree.md#tools), [`tree`](../spec/timeline-task-tree.md#tree),
[`tasks`](../spec/timeline-task-tree.md#tasks), [`pull`](../spec/timeline-task-tree.md#pull),
[`read`](../spec/timeline-task-tree.md#read), [Task model](../spec/timeline-task-tree.md#task-model).
Prerequisites: Step 3.
May change: `plugins/timeline/hooks/model/`, `plugins/timeline/tests/`,
`plugins/timeline/THIRD_PARTY_NOTICES.md`.
Done when: for each tool there is a JSON input schema (English descriptions) and a function
from (session model, input, time) to a result text and, for `tree` and `tasks`, a new session
model, or an error text. `tasks` produces the summary of provisional answer 11 and none when
nothing changed; `tree start` assigns the id (`crypto.randomUUID` or similar) and records the
creation time; `tasks` selects the tree it writes to; `read` with `tree` does not select it.
Inputs that are not the declared shape are refused with an error naming the field.
Shown by: test — one per behaviour:
- `start` without `description`, or blank, errors asking for the purpose and creates nothing; an
  `id` in `start` is refused; a 31st tree is refused; `select` of an unknown id is refused;
- `tasks` with no tree errors saying to start one;
- a batch that completes one leaf and adds one returns a summary with count 2 listing both; the
  same batch applied again returns no summary;
- a summary of eight changed tasks lists six;
- `pull`: one blocked and one paused leaf gives `recheck-blocked` with only the blocked leaf;
  only retired tasks gives `plan`; active before pending under `work`; `limit` default 12;
- `read` with another tree's id leaves the selection unchanged; `task` with `status` or `limit`
  is refused; `limit` outside 1–50 is refused; no tree gives an empty list.
Left to the implementer: the wording of descriptions and results (English); the result text's
layout, provided the `tasks` result carries the summary as JSON (provisional answer 15).
Stop and hand back if: none.

### Step 5 — Stored file, liveness and deletion choice

Purpose: the stored file's contents as pure functions: serialise, parse with validation, the
size check, whether a session is live, which other files to delete, and the session state's
precedence.
Specification: [Files](../spec/timeline-storage.md#files),
[Deleting old files](../spec/timeline-storage.md#deleting-old-files),
[Live sessions](../spec/timeline-sessions.md#live-sessions),
[Session state](../spec/timeline-sessions.md#session-state).
Prerequisites: Step 4.
May change: `plugins/timeline/hooks/model/`, `plugins/timeline/tests/`.
Done when: the file holds everything [Files](../spec/timeline-storage.md#files) lists (trees with
tasks and histories, selected tree, transcript path, whether the transcript was seen, working
directory, last prompt time, session state, last write time, ended mark); parsing rejects text
that is not JSON or not that shape; serialising reports when the text exceeds 4 MiB
(provisional answer 3); `isLive(file, now)` is true only with no ended mark and a last write less
than 3 minutes before `now`; the deletion choice, given each other file's parse result, its
transcript's existence and `now`, picks exactly the files the rule names and never a live or
unparseable one; the state function applies the precedence of the four states.
Shown by: test — one per behaviour:
- a file recorded as seen whose transcript is now absent is chosen; one whose transcript exists
  is not;
- a file never seen is chosen only after 30 days since its last write; a file never seen and
  younger is not (the counter-example of the specification);
- a live file and an unparseable file are never chosen;
- an ended file is not live; a file whose last write is 3 minutes old is not live;
- state precedence: awaiting permission over running over every task done over awaiting input;
- a round trip of serialise and parse returns the same trees; a text that is not JSON fails.
Left to the implementer: field names and JSON layout (delegated by the specification); the
folder name beyond provisional answer 4.
Stop and hand back if: none.

### Step 6 — Binding a session, storage I/O, the four tools

Purpose: wire the session lifecycle, the file I/O and the four tools to the engine.
Specification: [Where the mod works](../spec/timeline-task-tree.md#where-the-mod-works),
[Tools](../spec/timeline-task-tree.md#tools), [Files](../spec/timeline-storage.md#files),
[Deleting old files](../spec/timeline-storage.md#deleting-old-files),
[Live sessions](../spec/timeline-sessions.md#live-sessions),
[Opening](../spec/timeline-display.md#opening).
Prerequisites: Step 5.
May change: `plugins/timeline/hooks/`, `plugins/timeline/types/index.d.ts`,
`plugins/timeline/.claude-plugin/plugin.json` (the `types` field), `plugins/timeline/tests/`.
Done when:
- The binding helper of provisional answer 5 exists as a top-level function and is called from
  every entry point. With `CLAUDE_CODE_CHILD_SESSION` non-empty at bind, the session is marked
  as not working and every hook passes through: no tool, no command, no section, no drawing, no
  write.
- Working: the binding helper registers the four tools with `isDeferred: false` and
  `/timeline` (its pane behaviour arrives in Step 13; until then it answers a short text), at
  `session.start` and again in a fresh module environment. `tool.offer` answers
  `{ isOffered: false }` for the four tools whenever `agentId` is present, for `list` and for
  `call`. `tool.run` hooks on the four names serve the calls through Step 4's functions, refuse
  a repeat tool-use id by returning the first result (provisional answer 10), and write the file
  after every successful `tree` or `tasks` call.
- The file is first written when the first tree is created. The session model lives in
  `$.state` and is loaded from the file at bind; the transcript path comes from
  `classic.SessionStart`, `classic.UserPromptSubmit` or `classic.Stop`, and at each
  `classic.Stop` and each `turn.complete` of the main conversation, whatever its reason (an
  interrupted turn or one ended by an error raises no `classic.Stop`), the mod records whether
  the transcript exists (once seen, kept).
- With a file present: a write of the current time every 60 seconds (`$.clock.every`), an
  ended mark at `session.end` and when a new id is bound, and the mark cleared at bind.
- An unparseable own file is never written; the tools answer an error saying storage is
  unavailable; the model is told at the next prompt (wired in Step 7).
- At bind, Step 5's deletion choice runs over the other files and removes the chosen ones as in
  provisional answer 1.
- When the first tree is created, or a bind loads a stored tree, and `openPaneAutomatically` is
  on, `$.ui.open` is called for the pane (its drawing arrives in Step 13).
- Every path written is under the configuration directory of provisional answer 4.
Shown by: test — through the kit with Step 2's shared helper; tool calls are raised with
`$.tool.run({ tool, tool_use_id, ... })` so the id is the test's:
- with the variable unset, `session.start` registers the four tools, each `isDeferred: false`;
  with it `1`, none is registered, the `AbovePrompt` and `Pane` hooks draw nothing, and no
  `fs.write` is made during a turn (Step 7 adds the same case for `prompt.compose`);
- `isInteractive: false` (a `-p` run) still registers the tools;
- a `tool.offer` with an `agentId` answers not offered for each tool, for `list` and `call`;
- the same `tasks` call (same `tool_use_id`) run twice leaves one revision per changed task and
  returns the same result;
- resume, in a test of its own with empty state: the in-memory file system is seeded with a
  stored file (made by Step 5's serialiser), the session id answered is that file's, and after
  `session.start` and `classic.SessionStart({ source: 'resume' })`, `read` returns the stored
  tree (a mod that kept trees only in memory fails this);
- `/clear`: after a tree exists, the answered session id changes and
  `classic.SessionStart({ source: 'clear' })` is raised; `read` then returns no tree, the old
  file has the ended mark, and no file exists for the new id;
- with a stored file that is not JSON, `read` errors and the file's bytes are unchanged;
- every `fs.write` path starts with the configuration directory (`CLAUDE_CONFIG_DIR` set in
  `mock.env`), and none is under the working directory;
- after `session.end` the file has the ended mark; advancing the mock clock 60 seconds writes a
  new last-write time;
- with `openPaneAutomatically` on (the default), creating the first tree calls `ui.open` once
  with the pane's id; with it off, none;
Left to the implementer: state keys and the contract's shape; how bindings are remembered.
Stop and hand back if: the kit cannot raise `classic.SessionStart`, `session.end` or
`tool.offer` from a test, so that the subagent, clear and child-session rules have no test; or
the tools do not appear in the first request's list (validate or the kit shows them deferred);
or registered tools are gone after an option change even though the helper registers again.

### Step 7 — Guidance to the model

Purpose: the standing instructions, the state at the start of a turn, the reminder, the removal
of built-in task tools, and the storage-unavailable message.
Specification: [Standing instructions](../spec/timeline-task-tree.md#standing-instructions),
[State at the start of a turn](../spec/timeline-task-tree.md#state-at-the-start-of-a-turn),
[Reminder](../spec/timeline-task-tree.md#reminder),
[Built-in task tools](../spec/timeline-task-tree.md#built-in-task-tools),
[Not prompting to continue](../spec/timeline-task-tree.md#not-prompting-to-continue),
[Files](../spec/timeline-storage.md#files), [Settings](../spec/timeline-task-tree.md#settings).
Prerequisites: Step 6.
May change: `plugins/timeline/hooks/`, `plugins/timeline/tests/`,
`plugins/timeline/THIRD_PARTY_NOTICES.md`.
Done when:
- `prompt.compose` adds exactly one `session`-scope section with an id starting `timeline:`,
  whose English text does not depend on the trees and covers the five instructions the
  specification lists, and never names a language for task text.
- `prompt.submit` (provisional answer 9) attaches the state block when a tree exists, and none
  otherwise; when the own file was unreadable, it attaches the storage-unavailable message
  instead, once (provisional answer 22). It also records the last prompt time when the prompt is the person's.
- `turn.step` (an async generator passing the stream through) counts main-conversation requests;
  `turn.start` of the main conversation and a successful `tasks` call reset the count; at the
  setting's value, on a request whose response holds a tool use, one reminder row is appended
  (provisional answer 8) and the count restarts.
- `tool.list` removes `TodoWrite`, `TaskCreate`, `TaskUpdate`, `TaskList`, `TaskGet` unless
  `keepBuiltinTaskTools` is on.
- Nothing is appended or submitted when a turn ends.
Shown by: test — through the kit:
- the composed prompt has one section whose id starts `timeline:`, with the same text before and
  after a tree is created; with `CLAUDE_CODE_CHILD_SESSION` set to `1`, it has none;
- a prompt in a session with a tree of two unfinished leaves carries a context block naming both;
  with no tree it carries none from the mod;
- with the setting at 3, the third main-conversation request without a `tasks` call, whose
  response holds a tool use, is followed by one appended reminder row; a successful `tasks` call before it prevents it; subagent
  requests (with `agentId`) are not counted; a new turn restarts the count;
- a tool list with `TodoWrite` and `Bash` comes back with `Bash` and without `TodoWrite`; with
  the setting on, with both;
- a turn whose third request (setting at 3) is the final answer, with unfinished leaves, appends
  no row and submits no prompt, during the turn or after it ends;
- with an unreadable own file, the next person's prompt carries the storage-unavailable context.
Left to the implementer: all wording (delegated); the state block's layout within what the
specification lists.
Stop and hand back if: `$.session.append` rows do not reach the model behind tool results in
the kit or the types say otherwise, which would leave provisional answer 8 wrong.

### Step 8 — Session state

Purpose: track and store the session state.
Specification: [Session state](../spec/timeline-sessions.md#session-state),
[Live sessions](../spec/timeline-sessions.md#live-sessions).
Prerequisites: Step 7.
May change: `plugins/timeline/hooks/`, `plugins/timeline/tests/`.
Done when: `turn.start` and `turn.complete` of the main conversation, `classic.PermissionRequest`
and the events of provisional answer 7 (no `tool.run` or `tool.call` hook on any tool but the
mod's four) drive Step 5's state function, and the state is written to the
file when it changes (only when a file exists). At a bind the state is awaiting input, or every
task done, whatever the file held (provisional answer 5).
Shown by: test — through the kit: with a tree, after a main `turn.start`, a
`classic.PermissionRequest` makes the stored state awaiting permission; a `classic.PostToolUse`
of another tool leaves it so, and one of the asked call (same tool name and input) makes it
running; `turn.complete` makes it awaiting input, or every task done when
the tree is done. A `turn.start` with an `agentId` does not make it running. A seeded file whose
state is running is awaiting input after a bind.
Left to the implementer: none.
Stop and hand back if: `classic.PermissionRequest` cannot be raised in the kit, or its
`tool_name` and `tool_input` cannot be matched against those of `classic.PostToolUse`.

### Step 9 — Labels, icons, percentages and bars

Purpose: the two dictionaries, the icon and colour table, percentages and the bar shares, as
pure functions used by every view.
Specification: [Icons, colours and labels](../spec/timeline-display.md#icons-colours-and-labels),
[Percentages and bars](../spec/timeline-display.md#percentages-and-bars),
[Language](../spec/timeline-display.md#language).
Prerequisites: Step 3.
May change: `plugins/timeline/hooks/view/`, `plugins/timeline/tests/`.
Done when: every text a view draws comes from the `en` or `ja` dictionary, chosen by the
`language` setting; the label table and the icon table are encoded exactly; the percentage is
floor of progress times 100 and never 100 for a tree or group not done; the bar function gives
cell counts for done, active, blocked (each `━` in its colour, in that order) and the rest `─`
dimmed, the unfinished part divided by the weighted unfinished share per status.
Shown by: test — progress 0.9999 shows `99%`; a tree whose only leaf is pending draws only `─`;
the `ja` dictionary gives `作業中`, `待ち`, `経緯`, `計画` for active, blocked, Trail, Plan and the
`en` one `active`, `blocked`, `Trail`, `Plan`; no two task icons and no two session icons are
equal.
Left to the implementer: rounding of cell counts, so long as the cells sum to the width; the
wording beyond the label table.
Stop and hand back if: none.

### Step 10 — Reading other sessions

Purpose: read every live session's file every 10 seconds for the bar and the session list.
Specification: [Session list](../spec/timeline-sessions.md#session-list),
[Live sessions](../spec/timeline-sessions.md#live-sessions), [Bar](../spec/timeline-display.md#bar).
Prerequisites: Steps 5, 6 and 8.
May change: `plugins/timeline/hooks/`, `plugins/timeline/tests/`.
Done when: a pure function turns the parsed files into the ordered list of
[Session list](../spec/timeline-sessions.md#session-list) (live only, this session included and
marked, unparseable files left out, order by state then newest change of provisional answer 13)
and into the bar's two counts of other live sessions (awaiting permission, awaiting input); a
`$.clock.every(10_000)` timer, armed by the binding helper, lists the folder, reads the files
and puts the result in `$.state` so the views redraw.
Shown by: test — the pure function: from a running session, with one other live session
awaiting permission and one ended session, the list has two blocks, the one awaiting permission
first; the bar's counts exclude this session. Through the kit with the in-memory files: a file
added for another session appears after the mock clock advances 10 seconds.
Left to the implementer: whether `mtimeMs` from `fs.list` is used to skip files that cannot be
live before reading them.
Stop and hand back if: none.

### Step 11 — Bar

Purpose: the row above the prompt.
Specification: [Bar](../spec/timeline-display.md#bar),
[New changes](../spec/timeline-display.md#new-changes),
[Icons, colours and labels](../spec/timeline-display.md#icons-colours-and-labels).
Prerequisites: Steps 9 and 10.
May change: `plugins/timeline/hooks/`, `plugins/timeline/tests/`.
Done when: the `AbovePrompt` hook draws, sized to `bodyColumns`, the left part (first active
leaf with icon, title and `done` when not `[0, 1]`, then the tree title dimmed; or the tree's
status icon and title) truncated with `truncate-end`, and the right part kept whole: new
changes, blocked leaves, `others` with `?` and `❯` counts, each only above zero, then the bar
and percentage. No tree draws nothing; storage unavailable draws one line; `hasSurvey` yields.
Shown by: test — mounting `AbovePrompt` on the terminal and desktop surfaces: with another live
session awaiting permission the row contains `others` and `? 1`; with none awaiting, no
`others`; two leaf updates during a turn show the new-change icon `●` with the count 2 and the label
`new` (`en`), and after the next prompt none;
with no tree, no text of the mod.
Left to the implementer: spacing and the bar's width.
Stop and hand back if: none.

### Step 12 — Card

Purpose: the block under each successful `tasks` call.
Specification: [Card](../spec/timeline-display.md#card), [`tasks`](../spec/timeline-task-tree.md#tasks).
Prerequisites: Steps 4, 6 and 9.
May change: `plugins/timeline/hooks/`, `plugins/timeline/tests/`.
Done when: the `ToolUse` hook, for `mcp__timeline__tasks` only, draws the card from the summary
in `props.output` (provisional answer 15): title with percentage before and after (one when
equal), bar, one row per listed task (icon, title, note dimmed, `done` when not `[0, 1]` else the
status label), and a last row with how many more. It passes through (`next(e)`) when
`isExpanded`, `isErrored`, `isInterrupted`, `isRunning`, or no summary.
Shown by: test — the output is taken from a real `$.tool.call` of `tasks` in the same test, then
`ToolUse` is mounted with it: two of two changed gives the title row, the bar and two task rows;
six of eight gives a seventh row saying two more; with `isExpanded: true`, an errored call, and a
call without a summary, the mod draws nothing of its own.
Left to the implementer: layout details inside the block.
Stop and hand back if: none.

### Step 13 — Pane, This session

Purpose: the pane's This session view, docked and narrow, its operations, and `/timeline`.
Specification: [Opening](../spec/timeline-display.md#opening),
[This session, docked](../spec/timeline-display.md#this-session-docked),
[This session, narrow](../spec/timeline-display.md#this-session-narrow),
[Operations](../spec/timeline-display.md#operations),
[New changes](../spec/timeline-display.md#new-changes).
Prerequisites: Steps 9 to 12.
May change: `plugins/timeline/hooks/`, `plugins/timeline/types/index.d.ts`,
`plugins/timeline/tests/`.
Done when: the `Pane` hook draws the eight parts in order for `dock` (and anything not
`inline`), and for `inline` only the header, bar and counts, active and blocked blocks, and
tabs; sections with nothing to show are left out; Plan opens and toggles groups (open by default
when an active or blocked leaf is below), task details open from a leaf or a trail entry with a
back control; with more than one tree the header lists them and pressing one changes only the
view; tabs press by button and by digit hotkeys `1` and `2`. View state (tab, open groups,
details, viewed tree) lives in `$.state` and is written from `onPress`, never while drawing.
`/timeline` opens the pane at any width. With storage unavailable, the This session tab shows
only the bar's one line (provisional answer 14).
Shown by: test — mounting `Pane`: a tree with a description, an active leaf with a note and three
leaf revisions draws the description above the bar, the note in the active block, and three
trail entries newest first; `inline` contains the tabs and no trail or plan section; pressing a
closed group's row shows its children and pressing again hides them; with the language `ja` the
section headings read `作業中`, `待ち`, `経緯`, `計画`; pressing a second tree in the header leaves
the model's selected tree unchanged; with `openPaneAutomatically` off, `/timeline` opens the
pane.
Left to the implementer: how many active and blocked blocks are shown before a count
(delegated); the requested pane width; relative time form.
Stop and hand back if: none.

### Step 14 — Pane, All sessions

Purpose: the All sessions tab, the read-only view of another session, and the narrow rows.
Specification: [Session list](../spec/timeline-sessions.md#session-list),
[Icons, colours and labels](../spec/timeline-display.md#icons-colours-and-labels).
Prerequisites: Steps 10 and 13.
May change: `plugins/timeline/hooks/`, `plugins/timeline/types/index.d.ts`,
`plugins/timeline/tests/`.
Done when: the tab shows the heading with the count and one block per listed session
(state icon, project name as the last segment of the working directory, `this session` on the
current one, time since last change; tree title with small bar and percentage; first active
leaf's title or the tree's status label, and blocked count above zero); pressing a block shows
that session in the This session layout, read-only, with a back control, its new changes judged
by that session's last prompt; inline, one row per session.
Shown by: test — mounting `Pane` on the All sessions tab with the in-memory files (or with the
list given through state when the files cannot be stood in for): two live sessions in the
expected order with the awaiting-permission block first; pressing a block shows that session's
tree title and a back control; inline gives one row per session.
Left to the implementer: layout details.
Stop and hand back if: none.

### Step 15 — READMEs and final checks

Purpose: the mod's user documentation in both languages, the root README's mod list, and the
repository-wide checks.
Specification: [Document languages](../spec/repository-conventions.md#document-languages),
[Layout](../spec/repository-conventions.md#layout),
[Marketplace](../spec/repository-conventions.md#marketplace),
[Licence](../spec/repository-conventions.md#licence).
Prerequisites: Step 14.
May change: `plugins/timeline/README.md`, `plugins/timeline/README.ja.md`,
`plugins/timeline/README.i18n.yaml`, `README.md`, `README.ja.md`, `README.i18n.yaml`,
`plugins/timeline/THIRD_PARTY_NOTICES.md`.
Done when: the mod README pair says what the mod does, the install line, the settings and
`/timeline`, and credits the Harness source; the root README pair lists the mod with a link to
its README; each pair has its record committed with it.
Shown by: check —
1. Both pairs: switcher lines as in Step 1, and `git hash-object` of each side equals its record.
2. Every relative import stays in the folder. This prints nothing:
   ```
   cd plugins/timeline && rg -o --with-filename --no-line-number -r '$1' \
     "(?:from|import)\s+['\"](\.[^'\"]+)['\"]" -g '*.ts' -g '*.tsx' . |
   while IFS=: read -r f spec; do
     case "$(realpath -m --relative-to=. "$(dirname "$f")/$spec")" in ..*) echo "$f: $spec";; esac
   done
   ```
   (Any equivalent that resolves each relative specifier, `import`, `import … from` and
   `export … from` alike, against its file's folder and fails on a result outside
   `plugins/timeline/` will do.)
3. `claude plugin validate plugins/timeline`, `claude plugin validate .`, the marketplace name
   check from Step 2, and `claude plugin test plugins/timeline` all pass.
4. `THIRD_PARTY_NOTICES.md` names every Harness file the code adapts:
   `rg -o 'Harness[^\n]*src/[a-z]+\.ts' plugins/timeline/hooks` lists the files named by the
   comments of provisional answer 23, and each appears in the notice.
Left to the implementer: README sections and wording.
Stop and hand back if: none.

### Step 16 — Review by a person

Purpose: the single review the display specification asks for.
Specification: [Review by a person](../spec/timeline-display.md#review-by-a-person),
[Verification](../spec/timeline-storage.md#verification),
[Licence](../spec/repository-conventions.md#licence).
Prerequisites: Step 15.
May change: nothing in this step; changes the person asks for are made after it, in later
work.
Done when: the person has run the mod in their own terminal and given a verdict.
Shown by: external — a person runs `claude --plugin-dir plugins/timeline` (or installs from
the marketplace folder) and looks at: the docked pane (from 144 columns), the narrow pane, the
bar (including truncation on a narrow terminal), the card, and the session list with at least
two live sessions; the licence notices by reading `LICENSE` and `THIRD_PARTY_NOTICES.md`. When
the Step 2 spike showed the file system could not be stood in for, they also check: exit and
`--resume` show the same tree; a session file whose transcript was deleted is removed at the next
session start; a stored file that is not JSON stays byte-identical, `read` errors and the model
is told storage is unavailable. Always (provisional answer 2): an old file is actually removed;
and (provisional answer 7) a long-running allowed tool shows the session as awaiting
permission in another session's list until the call ends, then as running. The implementer
prepares the list of what to look at and does not judge it.
Left to the implementer: none.
Stop and hand back if: none.

## Verification map

| Specification section | Steps |
|---|---|
| Repository conventions: Layout | 2, 15 |
| Repository conventions: Marketplace | 2, 15 |
| Repository conventions: Licence | 1, 3, 15, 16 |
| Repository conventions: Document languages | 1, 15 |
| Repository conventions: Agent entry point | 1 |
| Task tree: Where the mod works | 6 |
| Task tree: Task model, Applying a batch, Progress, History | 3 |
| Task tree: Tools, `tree`, `tasks`, `pull`, `read` | 4, 6 |
| Task tree: Standing instructions, State at the start of a turn, Reminder, Built-in task tools, Not prompting to continue | 7 |
| Task tree: Settings | 2, 7, 9, 13 |
| Storage: Files | 5, 6, 7, 16 |
| Storage: Deleting old files | 5, 6, 16 |
| Display: Icons, colours and labels; Percentages and bars; Language | 9, 13 |
| Display: New changes | 7, 11, 13 |
| Display: Bar | 11, 16 |
| Display: Pane (Opening, docked, narrow, Operations) | 6, 13, 16 |
| Display: Card | 12, 16 |
| Display: Review by a person | 16 |
| Sessions: Session state | 5, 8 |
| Sessions: Live sessions | 5, 6 |
| Sessions: Session list | 10, 14, 16 |

Requirements no step can prove, returned to the caller as unverified (see the hand-back):
the English-only, five-point content of the standing instructions, reminder and tool
descriptions, and that the mod never names a language for task text; and that the four
settings appear in `/config`.

## Left to the implementer

Plan-wide: file names and the split of modules; internal type and function names; helper
extraction; wording of every text the specifications delegate; spacing and widths in views.
Never: input limits, error behaviour, what is stored, or anything a provisional answer fixes.

## Stop conditions

Beyond each step's own:

- Hand back to the caller when the specification and this plan disagree, or when a platform
  fact above proves false in a way that changes a step's behaviour (not only its code).
- Write only inside the worktree. Never touch the main checkout, `.agents/scratch/` or the
  Harness clone; never run anything from the Harness tree.
- Commits: one concern per commit; stage each path with `git add <path>`, never `git add -A` or
  `git add .`; message `<type>: <subject>` in Japanese (Conventional Commits), describing the
  resulting change and why, never the plan, its steps or a session. Never commit
  `.claude-plugin/types/`.
- Tests first: no production code without a failing test for the behaviour it adds, where the
  step's "Shown by" is a test.

## Test command

From the worktree root:

- `claude plugin test plugins/timeline` — all tests.
- `claude plugin validate plugins/timeline` — the mod as the engine reads it.
- `claude plugin validate .` — the marketplace.

## Out of scope

Everything under "Not built" in the five specifications: timed reports, changing tasks or
sending anything from the interface, import and export, instructions for subagents, messages
between sessions, ended sessions in the list, a reports view, an automatic check of pair
agreement, Japanese sides of development documents. Also any CI workflow, release or version
tagging, and changes to the specifications.
