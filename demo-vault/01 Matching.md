# Matching

The fixture in this vault is one note in one folder:

- `Alpha/Bravo/Charlie.md`
  - aliased **Echo**, and carrying **India** as the `title` in its properties (the YAML frontmatter at the top of the note).
- `Alpha/Bravo/Bravo.md`
  - the folder note for `Alpha/Bravo`, aliased **Delta**.

That gives the folder `Bravo` a second name, **Delta**, and the note `Charlie` a second name, **Echo**. The `title` is not a name yet — a property becomes one only when you point the plugin at it, which is what [04 Extra names](<./04 Extra names.md>) is about.

## What Obsidian already does

Open Obsidian's own quick switcher (`Ctrl/Cmd + O`) and try these. All four find the note:

- `Alpha/Bravo/Charlie`
- `Alpha Bravo Charlie`
- `Bravo Charlie`
- `Echo`

Now try these three. All three find **nothing**:

- `Alpha/Bravo/Echo`
- `Alpha/Delta/Charlie`
- `Alpha/Delta/Echo`

The built-in matches your query against the path **or** against an alias, and never against a mixture of the two. So the moment a query carries both path context and an alias, the match is lost — and a folder's alias is never consulted at all, because a folder is not something the built-in can match.

## What this plugin does

Run the command below and try the same seven queries. All seven find the note.

```codescript-toolkit-button
---
caption: Open quick switcher
---
require('/demoSetup.ts').runCommand(app, 'open');
```

Manual equivalent: run the Command Palette entry `Alias Quick Switcher: Open quick switcher`, or give it a hotkey of your own.

Each segment of your query is matched against the real name **or** any alias of whatever sits at that position — the folder's folder note for an ancestor, the note itself for the last segment. Segments are separated by `/` or by spaces, and a partial path is enough, so `Delta/Echo` works too.

## How a row reads

A row is the same row Obsidian's own switcher draws, because it is built from the same pieces: what matched on top, the real path underneath when the two differ, and the alias marker on the right when an alias was involved.

- Type `Echo` and you get **Echo** over `Alpha/Bravo/Charlie` — character for character what the built-in shows you, because this is the one match the built-in also makes.
- Type `Alpha/Delta/Echo` and you get **Alpha/Delta/Echo** over `Alpha/Bravo/Charlie`. This is the row nothing else can draw: `Delta` is a *folder's* alias, and the top line is showing you that the folder answered to it.
- Type `Alpha/Bravo/Charlie` and you get one line, no marker. Nothing about the match differs from the path, so there is nothing to explain.

The bold runs are the characters your query actually covered, so a partial query like `Alp/Del/Ech` shows you exactly which letters landed where.

## Ranking

A result matched entirely by real names ranks above one that needed an alias. Type `Alpha/Bravo/Charlie` and the plain path match still comes first; the alias renderings only ever appear below it. So turning this switcher on never reshuffles the results you are already used to.

## Obsidian's own switcher is left alone

This plugin registers one command and patches nothing. `Ctrl/Cmd + O` keeps opening Obsidian's built-in switcher, so you can hold both and decide which one your hotkey opens.

## Leave notes out

A word that starts with `-` leaves out every note it appears in: in its path, its name, an alias, a title or a link text. `Charlie -Archive` finds `Charlie` anywhere but in `Archive`, and `-Archive` alone lists the recent notes outside it. The word is matched as a plain, case-insensitive part of the text, whatever the match mode, and `-Alpha/Bravo` leaves out a folder path. A lone `-` does nothing, so the list does not jump while you type the word after it.

## Emoji

Emoji in names, aliases and titles are skipped while your query has none, so `cal` finds `📅 Calendar` as if it started with `Calendar`. The row still shows the name with its emoji. Type an emoji yourself and names are matched as written.

## Add an alias

Run `Alias Quick Switcher: Add alias...` on any open note, in an editor or in Reading view, or pick **Add alias...** from a note's menu in the file explorer. Type the alias and it is added to the note's `aliases` property. When text is selected in the note's editor, the prompt starts with that text. An empty value, the note's own name and an alias the note already has are refused.

## Folder notes

A folder has no properties of its own, so its aliases live on its **folder note** — the note that describes the folder. This vault uses the default convention, `Alpha/Bravo/Bravo.md`, but the plugin does not assume it: if the [Folder notes](https://github.com/LostPaul/obsidian-folder-notes) plugin is installed, its live configuration decides which note belongs to a folder, including a custom name and whether the note sits inside the folder or beside it. Nothing is copied into this plugin's settings, so reconfiguring that plugin needs no migration here.

A note can also be found by a property rather than by a name, as in `[isoCode:uk]`. That is what [05 Properties](<./05 Properties.md>) is about.
