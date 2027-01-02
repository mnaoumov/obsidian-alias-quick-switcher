# Algorithms

Three parts of the matching are yours to choose, because the sensible answers disagree about something real rather than cosmetic. All of them live in **Settings -> Community plugins -> `Alias Quick Switcher`**, and the buttons below set them for you.

## Segment matching

`segmentMatchMode` decides how one segment of your query is tested against one name.

- `Substring` — the typed text has to appear inside the name as one unbroken run. `Alph/Brav/Charl` finds `Alpha/Bravo/Charlie`; `Brv` finds nothing. This is the rule [Link Picker](https://github.com/mnaoumov/obsidian-link-picker) uses, and it is the default: it is predictable, and it is cheap enough to run against a whole vault on every key press.
- `Fuzzy` — the typed characters only have to appear in order, the way Obsidian's own search works. `Brv` now finds `Bravo`. You find more, including things you did not mean, and every extra weak match has to be pushed back down by the ranking.

```codescript-toolkit-button
---
caption: Use substring matching
---
await require('/demoSetup.ts').setSetting(app, 'segmentMatchMode', 'Substring');
```

```codescript-toolkit-button
---
caption: Use fuzzy matching
---
await require('/demoSetup.ts').setSetting(app, 'segmentMatchMode', 'Fuzzy');
```

Try `Brv/Chrl` under each. A contiguous match still scores above a scattered one under `Fuzzy`, so turning it on never demotes a result you already had.

## Ranking

`rankingMode` decides what order the results come back in.

- `Tiered` — real names first. A result matched entirely by real names ranks above one that needed an alias, which is what guarantees this switcher never reshuffles the results Obsidian's own already gives you. The default.
- `LinkPicker` — how well the query matched decides everything, and an alias is just another name. This is the order `Link Picker` sorts by. Alias hits surface sooner, and the guarantee above is deliberately given up.

```codescript-toolkit-button
---
caption: Use tiered ranking
---
await require('/demoSetup.ts').setSetting(app, 'rankingMode', 'Tiered');
```

```codescript-toolkit-button
---
caption: Use link picker ranking
---
await require('/demoSetup.ts').setSetting(app, 'rankingMode', 'LinkPicker');
```

Type `Bravo` under each and watch where `Alpha/Bravo/Bravo` sits relative to the folder row that answers to `Delta`.

## Notes you use first

Both rankings compare names, so an old note whose name fits the query well stands above the note you work with every day whose name fits it a little less. Turn on `shouldRankUsedNotesFirst` and the notes you use come first instead.

```codescript-toolkit-button
---
caption: Rank notes you use first
---
await require('/demoSetup.ts').setSetting(app, 'shouldRankUsedNotesFirst', true);
```

This vault has an old `Reference/Report` and a `Reference/Monthly report`. Open [Monthly report](<./Reference/Monthly report.md>), so there is a use to count, come back here and search for `rep`:

```codescript-toolkit-button
---
caption: Search rep
---
require('/demoSetup.ts').openSwitcherWithQuery(app, 'rep');
```

`Monthly report` is above `Report`, although `Report` is the one that starts with what you typed. Now type the whole name:

```codescript-toolkit-button
---
caption: Search report
---
require('/demoSetup.ts').openSwitcherWithQuery(app, 'report');
```

`Report` is first again. The order is:

1. The note whose name you typed in full, when no other note has that name. Only another note's own file name counts there, not its aliases. An alias or a title typed in full works the same way, if `rankingMode` already puts its note first.
2. The notes you use, the most used first. Every opening counts, and its weight halves every week, so a daily note stays above one you opened once today. Opening a note again within an hour counts once. Notes used about equally keep the order of `rankingMode`.
3. Everything else, in the order of `rankingMode`.

A note opened once counts for about a month. It is lifted only when what you typed stands unbroken in its name, an alias or a title, so a match on its folder alone, on a link text, on a common alias or on scattered letters changes nothing. A folder is lifted by the use of its folder note.

The setting also changes the list you see before you type. Obsidian keeps one list of recent files, and every file created in the vault goes to its top, so after a sync or a script it shows files you never opened. With the setting on, the notes you opened come first, the last opened at the top, and Obsidian's list follows. The note you are in is not one of them, so the first row is the one you were in before, and Enter takes you back to it. Open [Report](<./Reference/Report.md>), come back here and look:

```codescript-toolkit-button
---
caption: Search nothing
---
require('/demoSetup.ts').openSwitcherWithQuery(app, '');
```

```codescript-toolkit-button
---
caption: Rank by the names alone
---
await require('/demoSetup.ts').setSetting(app, 'shouldRankUsedNotesFirst', false);
```

## Why they are settings at all

None of them has a right answer that holds for every vault. A vault where aliases are the real names — every folder note called `!`, say — is better served by ranking that treats an alias as an equal; a vault where aliases are occasional nicknames is better served by keeping them behind real names. A vault with years of old notes gains from ranking by use; one you look things up in by exact names does not. Rather than pick one answer and defend it, the plugin ships them all and lets the vault decide.
