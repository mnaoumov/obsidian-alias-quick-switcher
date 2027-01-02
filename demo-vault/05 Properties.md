# Properties

A code such as a language's ISO code is one of a note's properties (the YAML frontmatter at the top of the note), not a name for it. Turning it into an alias just to find the note clutters every place that shows aliases. This switcher can find a note by a property instead, using core Search's own property syntax.

## The fixture

The `Reference/` folder holds two notes:

- `Reference/Ukrainian.md`, with `isoCode: uk`.
- `Reference/English.md`, with `isoCode: en`.

## Find a note by its code

```codescript-toolkit-button
---
caption: Search [isoCode:uk]
---
require('/demoSetup.ts').openSwitcherWithQuery(app, '[isoCode:uk]');
```

One row comes back: `Reference/Ukrainian`, the one note whose `isoCode` holds `uk`. Path text beside the term narrows the list further, as in `[isoCode:uk] Reference`.

Delete `uk` and type `u` instead. While you type a value, the values `isoCode` already holds across the vault are offered above the notes. Pick one to complete the term.

## Every note that has the property

```codescript-toolkit-button
---
caption: Search [isoCode]
---
require('/demoSetup.ts').openSwitcherWithQuery(app, '[isoCode]');
```

Both notes come back, because a term with no value asks only that the property is there.

## Either value

```codescript-toolkit-button
---
caption: Search [isoCode:uk OR en]
---
require('/demoSetup.ts').openSwitcherWithQuery(app, '[isoCode:uk OR en]');
```

`OR`, parentheses, double quotes for a whole word or a value with spaces (`[city:"San Miguel de Allende"]`), and `/regex/` all work the way they do in core Search.

## Every term

| Term | Finds notes where |
| --- | --- |
| `[isoCode:uk]` | `isoCode` contains `uk`: `uk`, `UKR` |
| `[isoCode:"uk"]` | `isoCode` holds the whole word `uk`, not `UKR` |
| `[city:"San Miguel de Allende"]` | a value with spaces, quoted |
| `["birth place":Kyiv]` | a key with a space, `:` or `]` in it, quoted (an unquoted key with a space works too) |
| `[quote:"say \"hi\""]` | a value with a quote in it, escaped with `\` |
| `[langs:uk]` | any element of a list holds `uk` |
| `[location:Київ]` | a link value points to a note whose name, alias or title is `Київ` |
| `[isoCode]` | the property is there |
| `[empty:null]` | the property is there and empty |
| `[status:Draft OR Published]` | either value; parentheses group |
| `[status:Draft] OR [isoCode:uk]` | either term; two terms side by side must both hold |
| `[isoCode:/^uk$/]` | a regular expression, for a key or a value |
| `[status] -[status:Draft]` | `-` before a term: the term does not hold |

Matching is case-insensitive, and an unquoted key or value matches part of a word, as in core Search. Every row of this table was checked against core Search in a real Obsidian, and the plugin's test suite repeats that check on every run. There are two differences. One is link values: core Search matches only a link's raw text (`[location:Kyiv]` finds `[[Kyiv City]]`), while this plugin also matches the names of the note the link points to. The other is dates, below. Like core Search, a term does not look inside a nested property such as `address: { city: Lviv }`. One thing core Search has is not supported here: parentheses around whole terms.

## Compare dates

Core Search looks for text only, so it cannot say that a date has passed. Here a term without a `:` can compare a property with a day:

```codescript-toolkit-button
---
caption: Search [endDate < today]
---
require('/demoSetup.ts').openSwitcherWithQuery(app, '[endDate < today]');
```

`Leases/Office lease` comes back, whose `endDate` is `2019-12-31`. `Leases/Office lease renewed`, which runs until 2099, does not.

- The comparisons are `<`, `<=`, `>` and `>=`, to `today` or to a day written as `2026-01-31`.
- Whole days are compared, in your time zone. The time in a value such as `2026-01-31T10:00` does not count.
- A list matches when any of its dates does, a link to a daily note counts as the date the note is named by, even before that note exists, and a value that is no date never matches.
- `[endDate:<today]`, with a `:`, still looks for the text `<today`, as in core Search. For a property whose name reads like a comparison, quote the name: `["endDate < today"]`.

## On every query

A term you would type every time, such as `-[draft:true]`, can be a default filter: see [07 Default filters](<./07 Default filters.md>).

## In a link

In any note, type `[[` and then the term, as in `[[[isoCode:uk]`, and pick `Ukrainian`. An ordinary link, `[[Ukrainian]]`, is inserted in your usual link format. The term itself never reaches the note, so the link keeps working in a vault without this plugin.
