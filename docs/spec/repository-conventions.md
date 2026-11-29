# Repository conventions

What every mod in this repository shares: where a mod lives, how the repository is offered as a
marketplace, how a mod is released, its licence, and which documents exist in which languages. A mod's own behaviour is
in that mod's specification.

## Layout

```
.claude-plugin/marketplace.json
plugins/<mod>/.claude-plugin/plugin.json
plugins/<mod>/...
```

- Each mod is one plugin folder under `plugins/`, named after the `name` in its `plugin.json`.
- A mod's files stay inside its own folder. A mod does not import from another mod's folder.

Success: `claude plugin validate plugins/<mod>` reports no error for every mod folder, and a
text search of each mod's source files finds no import path that leaves the mod's folder.
Counter-example: a mod whose hooks module imports `../../other-mod/hooks/x.ts`.

## Marketplace

The repository root is a marketplace, so a mod installs with
`/plugin install <mod> --marketplace ba0918/claude-mods`.

- `.claude-plugin/marketplace.json` has `name` `claude-mods` and owner name `ba0918`.
- It lists every folder under `plugins/` that holds a `plugin.json`, each with a relative
  `source` of `./plugins/<mod>`, and lists nothing else.

Success: `claude plugin validate .` at the repository root reports no error, and the set of
`plugins[].name` equals the set of mod folder names.
Counter-example: a mod folder added under `plugins/` without an entry in `marketplace.json`.

## Releases

Claude Code decides whether an installed mod has an update by comparing version strings, not
commits: while `version` in a mod's `plugin.json` stays the same, nobody who installed the mod
receives the commits pushed after it. So a change reaches users only through a release.

- A mod's version is the `version` in `plugins/<mod>/.claude-plugin/plugin.json`, and is
  declared nowhere else. The mod's entry in `marketplace.json` has no `version`.
- Versions follow Semantic Versioning. Below 1.0.0, a new feature or a change that breaks what a
  user relied on raises the minor number, and a fix raises the patch number.
- `plugins/<mod>/CHANGELOG.md` records what a user of the mod can notice: one section per
  release, newest first, under an `Unreleased` section at the top. An entry is written in the
  commit that makes the change, says what changed and what that does to someone who has the mod
  installed, and is marked `**BREAKING**` when it breaks what a user relied on.
- A commit that changes what a user of the mod can notice is delivered by the next release.
  Until then the version stays as it is, and the change is listed under `Unreleased`.
- A release is one commit that sets the new `version`, turns `Unreleased` into the heading
  `## [<version>] - <date>`, and leaves a new empty `Unreleased` above it. The heading links to
  the comparison of the mod's previous tag with this one; a mod's first release links to its
  tag. The tag `<mod>-v<version>` is created on that commit after the mod's tests and
  `claude plugin validate` pass on it, and is pushed together with the commit.
- A pushed tag is never moved or reused. A mistake in a release is fixed by a new release.

Success: for every tag `<mod>-v<version>`, `git show <tag>:plugins/<mod>/.claude-plugin/plugin.json`
holds that version and `git show <tag>:plugins/<mod>/CHANGELOG.md` has a `## [<version>]`
heading; no entry of `plugins[]` in `marketplace.json` has a `version`; and `git diff <latest tag of the mod>..main -- plugins/<mod>` either is empty, changes
nothing a user can notice, or comes with entries under `Unreleased`.
Counter-example: a feature merged into `main` and pushed with `version` unchanged and no entry
under `Unreleased`: installed copies never receive it, and nothing records that it is waiting.

## Licence

- The repository is licensed under MIT; the text is in `LICENSE` at the root.
- A mod that contains code or prose adapted from another work keeps that work's copyright and
  permission notice in `THIRD_PARTY_NOTICES.md` inside the mod's folder, and names the source.

Success: `LICENSE` exists at the root, and each mod that adapts third-party work has a
`THIRD_PARTY_NOTICES.md` naming each source and carrying its notice. This is checked by a person
reading the files; no tool compares code against its source.
Counter-example: a mod that ports a function from an MIT project and carries no notice for it.

## Document languages

Documents are written in English. Documents a user of the mods reads are also provided in
Japanese; development documents are not.

| Document | Languages |
|---|---|
| `README.md` at the root, `plugins/<mod>/README.md` | English and Japanese |
| Everything under `docs/`, `CONTEXT.md`, `AGENTS.md`, `THIRD_PARTY_NOTICES.md`, `CHANGELOG.md`, `LICENSE` | English only |
| `<stem>.i18n.yaml` | A record, not a document; it has no language |

A document provided in both languages is a pair, kept in the form kotowari uses for translation
pairs:

- The English side has no suffix (`README.md`). The Japanese side sits beside it with the tag
  before the extension (`README.ja.md`).
- `<stem>.i18n.yaml` beside the English side maps each side's file name to the git blob hash of
  that side when the two were last confirmed to say the same thing.
- The first non-blank line after the title of each side is the switcher line: `English` and
  `日本語`, in that order on both sides, separated by ` | `, the side's own language as plain
  text and the other as a link to that side's file.

```markdown
# claude-mods

English | [日本語](README.ja.md)
```

```markdown
# claude-mods

[English](README.md) | 日本語
```

- A change to one side of a pair changes the other side and the record in the same commit,
  which is the procedure kotowari prescribes for a pair.

Success: for every pair, both sides and the record exist, each side has its switcher line, and
`git hash-object <side>` equals the hash the record holds for that side.
Counter-example: a commit that edits `README.md` and leaves `README.ja.md` and
`README.i18n.yaml` as they were.

## Agent entry point

`AGENTS.md` at the root links to `docs/README.md`, which links to every document under
`docs/spec/`.

Success: `AGENTS.md` contains a relative link to `docs/README.md`, and every file under
`docs/spec/` is the target of a link in `docs/README.md`.
Counter-example: a specification added under `docs/spec/` that `docs/README.md` does not list.

## Not built

- An automatic check that a pair's two sides agree, in CI or as a hook. The record's format is
  kept so that such a check can be added later without changing the files.
- Japanese sides for development documents.
- A Japanese side for `CHANGELOG.md`.
- An automatic check, in CI or as a hook, that a tag, the version and the changelog heading
  agree. The release is checked by running the commands under Releases by hand.

## Rejected

- Licensing under both Apache-2.0 and MIT: the adapted sources are MIT, and one licence keeps
  the notices simple.
- Adopting kotowari itself to check the pairs: whether it covers ordinary documents such as a
  README was not investigated.
- Pairs without a record file: with the format kept, a check can be added later.
- Building no repository conventions for now: a mod could then only be run with
  `--plugin-dir`, not installed.
- Putting these conventions inside the timeline specification: a second mod would have no place
  to read them from.
- Leaving `version` out of `plugin.json` so that installed copies follow the commits of `main`:
  every push would reach users, including work that is merged but not yet tried in real use.
- Declaring the version in the marketplace entry as well: Claude Code uses the `plugin.json`
  value without warning, so the second declaration could only disagree.
- One version and one tag for the whole repository: a release of one mod would look like an
  update of every mod.

## Delegated

Decided without asking because any choice keeps the behaviour above and is cheap to change:

- The README's sections and wording, and the description text in `marketplace.json`.
- `THIRD_PARTY_NOTICES.md` living inside the mod's folder rather than at the root.
