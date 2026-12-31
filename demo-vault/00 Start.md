# Start here

%% docs-site: vault-only %%

Welcome to the [Alias Quick Switcher](https://github.com/mnaoumov/obsidian-alias-quick-switcher/) demo vault.

%% docs-site: end %%

This plugin adds a quick switcher that resolves aliases in **every** segment of a path, not only in the note at the end of it — so a folder you renamed in your head, and a note you call something else, can both be typed the way you think of them.

**How to try it:** open [01 Matching](<./01 Matching.md>) and run the queries it lists against the fixture in `Alpha/`. Every query there is one press from the note, so you can compare this switcher with Obsidian's own without leaving the page.

This vault ships a deliberately tiny fixture — one note, one folder, one alias each, and a single `title` in one note's properties (the YAML frontmatter at the top of the note), for the one setting that reads one — because the difference this plugin makes is visible with exactly that much and gets harder to see with more.

## Requirements

This plugin requires `Advanced Metadata Cache`: it loads nothing until that plugin is installed and enabled, says why, and installs it in one click. It is required rather than optional because this switcher's whole design is a lookup index, and that plugin exists to keep the vault's metadata lookups indexed. Its Titles module is off until you turn it on. Its Link texts module is on by default, so from version 2.4.0 a note is also found by the texts of the links pointing at it; an older version leaves link texts out and everything else works as before.

## Feature

- [01 Matching](<./01 Matching.md>)
- [02 Settings](<./02 Settings.md>)
- [03 Algorithms](<./03 Algorithms.md>)
- [04 Extra names](<./04 Extra names.md>)
- [05 Properties](<./05 Properties.md>)
- [06 Link texts](<./06 Link texts.md>)
- [07 Default filters](<./07 Default filters.md>)
