# AGENTS.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-alias-quick-switcher/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-alias-quick-switcher/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## Overview

`Alias Quick Switcher` matches a path-shaped query segment by segment, where each segment may be satisfied by a real name **or** by an alias — the note's own aliases for the leaf, and the alias on a folder's folder note for an ancestor. Obsidian's built-in switcher scores a candidate as `max(fuzzy(query, path), fuzzy(query, alias))`, so path and aliases are separate match targets that are never combined; that is precisely the gap this plugin closes.

Measured against a real Obsidian 1.13.7 over CDP before any code was written: `Alpha/Bravo/Charlie`, `Alpha Bravo Charlie`, `Bravo Charlie` and `Echo` all match `Alpha/Bravo/Charlie.md`; `Alpha/Bravo/Echo`, `Alpha/Delta/Charlie` and `Alpha/Delta/Echo` return an empty list.

## Topic Files: Read One Before the Work It Names

This file holds only what every edit here needs. The rest is in `docs/agents/`, which the documentation site does not include. When a line below matches your work, read its file before you start:

1. **`src/matching/`, `src/note-usage/`, the order of the results, link texts or emoji in a name**: [matching-and-ranking.md](docs/agents/matching-and-ranking.md)
2. **How a row looks: its title, its second line, its flairs and icons**: [row-rendering.md](docs/agents/row-rendering.md)
3. **`src/property-query/` or `src/link-suggest/`: `[key:value]`, date comparisons, `-word`, `Default filters`**: [property-terms.md](docs/agents/property-terms.md)
4. **The handover of the retired label property, or a release that needs a newer `Advanced Metadata Cache`**: [advanced-metadata-cache.md](docs/agents/advanced-metadata-cache.md)
5. **An integration test, its vault, or the version of a seeded plugin**: [integration-tests.md](docs/agents/integration-tests.md)
6. **A `*.cross-platform.*` suite, typing or tapping in a test, or an Android run that fails**: [cross-platform-suites.md](docs/agents/cross-platform-suites.md)
7. **A screenshot, or a capture suite**: [screenshots.md](docs/agents/screenshots.md)
8. **The demo vault, or the documentation site**: [docs-site.md](docs/agents/docs-site.md)

**New text goes into a topic file, never here.** A new topic gets a line above in the same commit. AI coding tools load this whole file into every session, so it stays under 40000 characters.

## Architecture

Two headless layers, an index component, and a modal. The headless layers carry all the correctness risk and are unit-testable with no DOM and no `App`.

- `src/matching/segment-matcher.ts` — a DP over (query token × path position). `/` is a hard segment boundary, whitespace a soft one; a position may absorb several whitespace-joined tokens, and positions may be skipped so a partial path matches. Returns a score **and** which label satisfied each position.
- `src/matching/ranking.ts` — the comparator that orders matched candidates, in either of the two `RankingMode`s.
- `src/note-usage/` — how much each file is used, for the opt-in `Rank notes you use first`: `note-usage.ts` is the headless decaying score and the order files were last opened in, `note-usage-component.ts` feeds it from `file-open` and `rename` and stores it with `app.saveLocalStorage`.
- `src/label-index/label-index.ts` — `folderPath → labels` and `filePath → labels`, memoized on first use. Each label is stamped with where it came from, which is what the row's flair reads.
- `src/label-index/label-index-component.ts` — the index's lifecycle: it invalidates on `metadataCache` `changed` and the vault's create/rename/delete, and once per switcher open re-reads the title properties from `Advanced Metadata Cache` and re-resolves the folder-note setup. It also follows that plugin's link-texts and common-aliases APIs across reloads: `onLinkTextsChanged` invalidates a file whose link texts moved (an edit to ANOTHER note, which no event about this file reports), and `onTitlesChanged` rechecks the titles after a settings change there.
- `src/advanced-metadata-cache.ts` — this plugin's view of the dependency's API: the id, the version range, and the four narrow consumer contracts (the two title reads, the common-alias read with the titles' change signal, the link-texts read with its change feed, the settings handover), each built from the provider's own contract entry, schemas included.
- `src/advanced-metadata-cache-api/` — a VERBATIM copy of that plugin's `api.d.ts` and `api-contract.ts`, with its `api-contract.test.ts` (import paths adjusted) so the copied guards stay at 100% coverage. Refresh all three from the provider's repository; never edit them here, and never restate a contract entry by hand as `{}`. The `api.d.ts` copy is excluded from lint in `scripts/eslint-config.ts`, because its style is the provider's. The copied `api-contract.ts` builds its schemas and guards with `@mnaoumov/typescript-lib/api-contract`, which is why that package is a dependency here (bundled) — keep it at the version the provider's own `package.json` asks for.
- `src/switcher/alias-quick-switcher-modal.ts` — `extends SuggestModal`, following `obsidian-link-picker`'s `LinkPickerModal`.
- `src/property-query/` — core Search's property terms (`[key:value]`): `property-query-parser.ts` splits a query into the terms and the path text around them, `property-filter.ts` tests a note against them and collects a key's values for completion, and `property-filter-context.ts` is the vault-backed half (frontmatter, and a link value's target names through the `LabelIndex`). The switcher filters its candidates by the terms, then runs the ordinary segment matching on the path text.
- `src/switcher/switcher-replacement-component.ts` — the `Replace the built-in Quick switcher` setting's mechanism: a `CoreCommandReplacementComponent` for `switcher:open` -> `open`, re-read on every settings save and load. It also shows the shared one-time offer (replace, disable, keep both) while the core switcher is on and the setting is off.
- `src/aliases/add-alias-command-handler.ts` — the `Add alias...` command: a `FileCommandHandler` for any markdown note (palette and single-file menu, never the multi-file menu), seeded with the selection of the editor showing that note, writing through `addAlias`. It is not a switcher entry point, so the one-command invariant below is untouched.
- `src/property-query/default-filters.ts` — the `Default filters` and `Default filters that list last` settings: the property terms every query is held to, which of them a query turns off, and the validator of both.
- `src/property-query/date-comparison.ts` — `[endDate < today]`, the one term that is not core Search's: reads it, and tests a value.
- `src/link-suggest/` — the `[[` suggester for the same terms, and the component that puts it first in Obsidian's editor-suggest list.

## Invariants that are easy to break

- **Never patch the built-in switcher, except through the one opt-in setting.** A separate command is the interaction contract with the user (decision recorded 2026-08-30). The only exception is `Replace the built-in Quick switcher` (`shouldReplaceQuickSwitcher`, OFF by default), which goes through `obsidian-lib`'s shared `CoreCommandReplacementComponent` in `src/switcher/switcher-replacement-component.ts`: while on, `app.commands.findCommand('switcher:open')` answers this plugin's `open` command, so every hotkey on the built-in (Mod+O), the empty-tab "Go to file" link and the mobile toolbar open this switcher, and `listCommands` drops the built-in from the palette. Rebinding `Ctrl+O` yourself, a second entry point, or monkey-patching `switcher.instance.onOpen` is still a takeover by the back door. The core plugin's ribbon button is deliberately left as the built-in's: it is wired to a bound `onOpen` at enable time, and hiding it would rewrite the user's ribbon layout. `src/switcher/switcher-replacement.desktop.integration.test.ts` presses a trusted Mod+O with the setting off, on, and off again.
- **`Advanced Metadata Cache` is a HARD dependency, and the title properties are ITS setting, read live.** Declared through `getPluginDependencies()`, so `onloadImpl` does not run while it is missing. The reason is not the property: this plugin's whole performance story is a lookup index, and that plugin exists to keep metadata lookups indexed — a cache for a cache (owner decision, 2026-09-09). `LabelIndexComponent.refresh()` reads `getTitlePropertyNames()` through `watchPluginApi` on every switcher open and hands the list to `LabelIndex`, which reads the VALUES off the frontmatter itself, because the flair needs to know which property each value came from. `getTitles(file)` returns bare strings, so it only adds the titles no listed property gave: the names built from name parts ([row-rendering.md](docs/agents/row-rendering.md)). The `names` index is not used either — it is eager and reverse, and this plugin needs a deferred, forward, folder-aware answer. Never reintroduce a property-name setting here: two places to type `title` is the outcome the move exists to prevent.
- **The folder-note answer comes from `@mnaoumov/obsidian-lib`, live.** `FolderNoteLocation.Auto` reads the installed `folder-notes` plugin's own settings at every use, and `LabelIndexComponent.refresh()` re-resolves it on every switcher open. Do not copy those values into this plugin's settings — a copy goes stale the moment that plugin is reconfigured, and it would need a migration to seed.
- **Real names outrank aliases — under the DEFAULT ranking.** `RankingMode.Tiered` is what makes the plugin never reorder the matches the built-in already produces, and it is the default for that reason. `RankingMode.LinkPicker` deliberately trades that guarantee for surfacing alias hits sooner. Changing which one is the default changes a promise the README makes.
- **Resolving a folder note never creates one.** A folder with no folder note is simply not offered.
- **A folder note is reachable twice on purpose** — as a file by its own name, and as its folder by the folder's name — so that both `Alpha/Bravo/Bravo` and `Delta` keep working. Only the ROWS are collapsed, by open target, after sorting.

## Performance, and why it is a first-class constraint

Measured on the vault this plugin was written for: 36,315 notes, 18,763 folders, 15,085 notes carrying `aliases`, and only 1,715 folders with a folder note. Three consequences the implementation must not undo:

- "Only scan aliased notes" is **not** a useful prefilter — 42% of notes are aliased.
- 91% of ancestor positions have exactly one label, so the segment walk usually has no branching. Anything that makes every position do folder-note work per keystroke throws that away.
- The label index memoizes on demand and is invalidated by events, so `resolveFolderNote` is called once per folder per switcher session — never per candidate per keystroke. `label-index.test.ts` asserts this by counting `resolveName` calls, and `switcher-latency.desktop-performance.integration.test.ts` measures the result at scale.

## Deviations from the standard plugin architecture

The workspace convention is that all plugins share the same architecture; intentional deviations are documented here.

- **None.**
