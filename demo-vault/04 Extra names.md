# Extra names

An alias is not the only place a note keeps a name. Plenty of vaults carry a display title in their properties (the YAML frontmatter at the top of the note) — `title`, most often, written there by a template or by another plugin — and that name is invisible to every switcher, including this one, until something says which property to read.

That something is the **Titles** module of **`Advanced Metadata Cache`**, the plugin this switcher depends on. Turn it on and every property in its list — `title` by default — becomes another name the note answers to, in every segment of a path, ranked and rendered exactly as an alias is. Leave it off and only `aliases` is consulted, which is what Obsidian itself considers an alias. The list lives in that plugin rather than in this one so that every plugin reading titles agrees on it, and you type `title` in one place.

## The fixture already carries one

`Alpha/Bravo/Charlie.md` has both kinds of extra name on it:

- `aliases: [Echo]` — the alias the rest of this vault uses.
- `title: India` — an ordinary property, which nothing reads as a name yet.

So `Alpha/Delta/Echo` finds the note today and `Alpha/Delta/India` finds nothing, even though both are names the note is carrying.

## Turn it on

```codescript-toolkit-button
---
caption: Read the title property as a name
---
await require('/demoSetup.ts').setTitlesModuleEnabled(app, true);
```

Manual equivalent: turn the **Titles** module on in **Settings -> Community plugins -> `Advanced Metadata Cache`**. Its property list already says `title`.

Now try the query the note was unreachable by:

```codescript-toolkit-button
---
caption: Search Alpha/Delta/India
---
require('/demoSetup.ts').openSwitcherWithQuery(app, 'Alpha/Delta/India');
```

One row comes back: **Alpha/Delta/India** over `Alpha/Bravo/Charlie`. Two different kinds of name got it there — `Delta` is the folder's alias, `India` is the note's `title` — and the row says so.

## What the markers tell you

The row carries two markers on its right, in the order the names appear in the path:

- an **arrow**, Obsidian's own icon for the `aliases` property, for `Delta`;
- a **text glyph**, Obsidian's icon for a text property, for `India`.

Hover a marker on the desktop, or touch and hold it for a second on a phone, and the tooltip names what matched: `Alias` for the first, and the property's own key — `title` — for the second. One glyph stands for every property you could configure, so the tooltip is what tells you which one answered.

That distinction is the only thing separating a property from an alias. Everything else about the match is identical: `Alpha/Delta/India` ranks where `Alpha/Delta/Echo` ranks, and under the default `Tiered` ranking both still sit below a result matched by real names alone. Type `Alpha/Bravo/Charlie` and watch the plain path row keep its place.

## Names built from name parts

A note about a person can keep the first name and the last name in properties of their own, `firstName: Romeo` and `lastName: Quebec`. The same module joins them into names by its **Name patterns** setting, one pattern per line: with `lastName, firstName` and `firstName, lastName` there, the note is found by `Quebec Romeo` and by `Romeo Quebec`, though neither is written in it.

Such a name ranks as an alias does. Its marker is the text glyph again, and the tooltip says `Name from properties`.

## Short names, written once for the whole vault

People get called by other forms of their name, and writing each form into each person's `aliases` is work that never ends. The module's **Common aliases** setting, in `Advanced Metadata Cache` 2.22.0 or later, holds groups of words that mean one name, one group per line: with `Romeo, Ron` there, `Ron Quebec` finds the note above too.

Such a name is a guess, because the note does not say that this Romeo is ever called Ron. So it only helps you find the note:

- It is used only when nothing written matches: not the note's path, an alias, a title or a link text. Under the default `Tiered` ranking its row also comes below the row of every note that something written does find.
- The tooltip on its marker says `Name from common aliases`.
- It does not count in a property term, and `-Ron` does not drop the note.
- It names the note only, not its folder, so it never brings up the other notes in a person's folder.

## Turn it back off

```codescript-toolkit-button
---
caption: Consult aliases only
---
await require('/demoSetup.ts').setTitlesModuleEnabled(app, false);
```

`Alpha/Delta/India` stops finding anything and `Alpha/Delta/Echo` goes on working — the property is a name only while the module is reading it.

Add more properties to the module's list and each is read the same way, each with its own key in the tooltip. It applies to folder notes as well as notes: a folder whose folder note carries a `title` answers to it the same way `Alpha/Bravo` answers to `Delta`.

## A setting from an earlier version

An `Extra label property` you configured in an earlier version is not lost. It is kept, and offered to `Advanced Metadata Cache` (version 1.1.0 or later) the next time both are loaded; you approve it in that plugin's own dialog. If you cancel, it stays kept and is offered again next time.
