# Settings

Open **Settings -> Community plugins -> `Alias Quick Switcher`** to see the settings tab. Each option below lists the setting key stored in the plugin's `data.json`.

## Opening the switcher

- `shouldReplaceQuickSwitcher`
  - shown as **Replace the built-in Quick switcher**. Off by default, so installing this plugin leaves Obsidian's own switcher exactly as it was. On, the built-in's `Quick switcher: Open quick switcher` command opens this switcher instead: `Mod+O` and any other hotkey you gave it, the **Go to file** link on an empty tab, and the mobile toolbar button. The built-in command leaves the Command Palette, so it is not listed twice, but stays in **Settings -> Hotkeys** with your hotkey on it. The built-in's own ribbon button keeps opening the built-in switcher; hide it from the ribbon's right-click menu if you want only this one.
  - while the built-in **Quick switcher** core plugin is on and this setting is off, the plugin asks once which you prefer: replace the built-in, disable it, or keep both.

## What is matched

- `shouldIncludeFolders`
  - offer folders as results too, opening the folder note when one is picked. On by default: if your folder notes all share one name, the built-in switcher cannot reach any of them by name, and their aliases are the only handle you have. A folder with no folder note is never offered.
- `shouldIncludeNonMarkdownFiles`
  - offer files that are not markdown notes, the way Obsidian's own switcher does when asked.
- `excludedPathPatterns`
  - paths matching any of these are never offered. Matched case-insensitively against the whole vault-relative path, so a pattern can exclude a folder or a single note. An entry takes one of three forms: a plain path (`Archive`), which matches that path and everything inside it; a glob (`*.pdf`, `Archive/**/Draft*`), where `*` stays within a folder, `**` crosses folders, a glob with no `/` matches a name at any depth and a trailing `/` matches folders only; or a regular expression written `/pattern/flags`, whose flags are honoured. Escape a literal `*`, `?` or `[` in a path with `\`.
- `defaultFilters`
  - shown as **Default filters**. Property terms every query is held to without typing them, one per line: `-[draft:true]` hides the notes with `draft: true`. Empty by default. A query that names the property turns that line off, and the last row of the list says how many notes are hidden and shows them when picked. Demonstrated in [07 Default filters](<./07 Default filters.md>).
- `listLastFilters`
  - shown as **Default filters that list last**. The same kind of filter, one per line, but a note that fails one is listed below all the others instead of being hidden: `-[endDate < today]` puts the notes whose `endDate` has passed last. Empty by default. Demonstrated in [07 Default filters](<./07 Default filters.md>).
- `shouldApplyDefaultFiltersToLinks`
  - shown as **Default filters in links**. Off by default. On, both kinds of default filters also hold for the notes a property term in a link offers, such as `[[[isoCode:uk]`.

## What counts as a name

- Title properties, the properties (the YAML frontmatter at the top of the note) read as a note's title, are not a setting of this plugin. They belong to the **Titles** module of **`Advanced Metadata Cache`**, the plugin this switcher depends on, so every plugin that reads titles agrees on which properties they are and you type `title` in one place. Turn the module on in **Settings -> Community plugins -> `Advanced Metadata Cache`**; its property list defaults to `title`. Demonstrated, on a note this vault already ships, in [04 Extra names](<./04 Extra names.md>).
  - a name read from a title property ranks and renders exactly as an alias does — the only difference is the marker on the row. An alias gets Obsidian's alias arrow; a property gets its text glyph, with the property's key as the tooltip, so a `title` is never reported to you as an alias. Hover a marker on the desktop, or touch and hold it for a second on a phone. A row reached through both an alias and a property carries both markers, in the order those names appear in the path.
  - names that module builds from a note's name parts, such as `lastName` and `firstName`, count as well. Its **Name patterns** setting says in which orders. Such a row has the text glyph too, with `Name from properties` as the tooltip.
  - its **Common aliases** setting, words that mean one name such as `Alexander, Alex, Sasha`, finds a person by a form the note does not hold. That is a guess, so under `Tiered` ranking it comes below everything written, and its tooltip says `Name from common aliases`.
- `shouldMatchLinkTexts`
  - also find a file by the text that links to it are written with: `[Kilo](Charlie.md)` makes `Charlie` findable as `Kilo`, and `![Whiteboard](Sketch.png)` makes the image findable as `Whiteboard` once non-markdown files are offered. On by default. A link-text hit ranks below every alias and title hit, and carries a link marker. The texts come from the **Link texts** module of **`Advanced Metadata Cache`**, which is on by default too. Demonstrated in [06 Link texts](<./06 Link texts.md>).
- `proposedTitlePropertyName`
  - not a setting you edit. Earlier versions of this plugin had an `extraLabelPropertyName` setting of their own; a value you had configured there is kept under this key, and offered to `Advanced Metadata Cache` once a version of it that accepts settings from other plugins is installed. You approve it in that plugin's own dialog, and only then is this key cleared. Empty on a fresh install, since there is nothing to hand over.

## Algorithms

Both of these are explained, and demonstrated, in [03 Algorithms](<./03 Algorithms.md>).

- `segmentMatchMode`
  - how one segment of your query is tested against one name. `Substring` needs the typed text to appear as one unbroken run; `Fuzzy` only needs the characters in order, the way Obsidian's own search works.
- `rankingMode`
  - which order results come back in. `Tiered` puts real names before aliases; `LinkPicker` ranks purely by how well the query matched and treats an alias as just another name.

## Ranking

- `shouldRankUsedNotesFirst`
  - shown as **Rank notes you use first**. Off by default. On, the notes you open recently and often come above notes whose names fit the query better, whichever `rankingMode` you chose, and with nothing typed the notes you opened last are listed first. Demonstrated, with the exact rules, in [03 Algorithms](<./03 Algorithms.md>).
  - counting starts when you turn it on. The record stays in Obsidian's local storage on this device, never in the vault or in `data.json`, and nothing is recorded while the setting is off.
- `recentFilesBoostCount`
  - how many recently-opened files rank above the rest when scores are otherwise tied. Set it to zero to turn the recency tiebreak off entirely.

Under the default `Tiered` ranking, real names always outrank aliases — that is what keeps this switcher from reordering the results you already get from the built-in one. `LinkPicker` deliberately trades that guarantee away; see [03 Algorithms](<./03 Algorithms.md>).
