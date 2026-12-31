# Default filters

Some notes are worth keeping and never worth finding: drafts, abandoned stories, last year's plans. They belong to the vault, so you do not delete them, but they turn up in every search, and typing `-[draft:true]` into each query gets old. A default filter is a term you type once, in the settings, and every query is held to it.

## The fixture

The `Stories/` folder holds two stories from 2016:

- `Stories/Harbour.md`, finished.
- `Stories/Harbour lights.md`, with `draft: true` in its properties (the YAML frontmatter at the top of the note).

## Hide the drafts

```code-button
---
caption: Hide the drafts by default
---
await require('/demoSetup.ts').setSetting(app, 'defaultFilters', ['-[draft:true]']);
```

Manual equivalent: type `-[draft:true]` into **Default filters** in **Settings -> Community plugins -> `Alias Quick Switcher`**.

```code-button
---
caption: Search harbour
---
require('/demoSetup.ts').openSwitcherWithQuery(app, 'harbour');
```

`Stories/Harbour` comes back, and under it a last row: **1 hidden by default filters**. Pick that row, or press `Ctrl + D` (`⌘ D` on macOS), and the draft is listed too, above the others, until you close the switcher. So a list that a filter emptied still says why, and Enter shows what is there.

## Ask for the drafts

A query that names the property itself turns the filter off:

```code-button
---
caption: Search [draft:true]
---
require('/demoSetup.ts').openSwitcherWithQuery(app, '[draft:true]');
```

| Query | Lists |
| --- | --- |
| `harbour` | the stories that are not drafts |
| `[draft:true] harbour` | the drafts only |
| `[draft] harbour` | the notes that have a `draft` property, whatever it says |
| `[draft:false] harbour` | the notes that say `draft: false`, not the ones with no `draft` property |
| `[year:2016]` | the stories of 2016 that are not drafts: `year` is another property |

Half a name is not enough: `[dra:true]` leaves the filter on.

## Write a filter

- One filter per line, in the syntax of [05 Properties](<./05 Properties.md>). A note has to satisfy every line.
- Mind the `-`. `-[draft:true]` hides the drafts, while `[draft:true]` would hide everything else.
- As in any query, part of a property's name is enough for a filter: `-[draft:true]` also hides a note with `draftOf: true`, and a query for `[draftOf:true]` turns it off. Put the name in quotes, `-["draft":true]`, to read that one property only.
- A query turns off a whole line, so put terms you want to turn off separately on lines of their own.
- Only property terms work here. To leave out a folder for good, use **Excluded paths**.

The filters also hold for the recently opened notes an empty query lists. In a link, such as `[[[year:2016]`, they hold only once you turn on **Default filters in links**, and the last row works there too.

## Default filters or `Advanced Exclude`

[`Advanced Exclude`](https://github.com/mnaoumov/obsidian-advanced-exclude) can also exclude notes by a property, in its **Soft** mode. The two do not overlap:

- Its **Soft** mode keeps such notes out of Obsidian's own features: search, graph, unlinked mentions, Bases and the built-in quick switcher. Your query cannot bring them back there. It does not reach this switcher, which still lists them.
- Default filters work in this switcher only, and any query can turn them off.

So use `Advanced Exclude` for what should stay out of sight in Obsidian, a default filter for what this switcher should not offer, and both for both.

## Put it back

```code-button
---
caption: Restore the default
---
await require('/demoSetup.ts').setSetting(app, 'defaultFilters', []);
```
