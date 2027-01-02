# Alias Quick Switcher

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/mnaoumov) [![GitHub release](https://img.shields.io/github/v/release/mnaoumov/obsidian-alias-quick-switcher)](https://github.com/mnaoumov/obsidian-alias-quick-switcher/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27alias-quick-switcher%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/alias-quick-switcher) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/mnaoumov/obsidian-alias-quick-switcher?label=Obsidian)](https://github.com/mnaoumov/obsidian-alias-quick-switcher/blob/main/manifest.json) [![Coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/mnaoumov/obsidian-alias-quick-switcher)

Quick switcher that resolves aliases in every path segment, folder notes included.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-alias-quick-switcher/blob/HEAD/images/films/alias-path.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/mnaoumov/obsidian-alias-quick-switcher/HEAD/images/films/alias-path.png"><img src="images/films/alias-path.gif" alt="Type Alpha/Delta/Echo, the folder by its alias and the note by its alias, and the switcher finds Alpha/Bravo/Charlie and opens it" width="600"></picture></a>

<!-- markdownlint-enable MD033 -->

- Mix names and aliases in one path: `Alpha/Delta/Echo` finds `Alpha/Bravo/Charlie.md`, which Obsidian's own switcher cannot.
- Folder aliases: a folder answers to the alias on its folder note, read from your existing [`folder-notes`](https://github.com/LostPaul/obsidian-folder-notes) setup.
- Every row says why it matched: the path as you typed it, the real path under it, and a marker for each alias, title or link text used.
- Find a note by its properties (the YAML frontmatter at the top of the note), in core Search's syntax: `[isoCode:uk]`, in the switcher and in a `[[` link.
- Real names still rank first, so by default the matches you get today keep their order, and Obsidian's own switcher is left alone unless you turn on `Replace the built-in Quick switcher`, which makes `Mod+O` open this one.

## Quick start

1. Install the plugin from [the official Community Plugins repository](https://community.obsidian.md/plugins/alias-quick-switcher) and enable it. It asks to install [`Advanced Metadata Cache`](https://community.obsidian.md/plugins/advanced-metadata-cache), which it needs, in one click.
2. Give the `Alias Quick Switcher: Open quick switcher` command a hotkey, or turn on `Replace the built-in Quick switcher` in its settings so `Mod+O` opens it, or run it from the Command Palette.
3. Type a path, using an alias for any folder or note in it: the real note opens.

The documentation is an interactive demo vault, with buttons that set up each walkthrough for you. You can open it by:

1. [Browsing it online](https://mnaoumov.dev/obsidian-alias-quick-switcher/), with nothing installed.
2. Running the `Alias Quick Switcher: Open demo vault` command, on desktop.
3. Downloading `alias-quick-switcher-demo-vault.zip` from the [Releases](https://github.com/mnaoumov/obsidian-alias-quick-switcher/releases).

## Feature tour

### Aliases in every segment

Obsidian's switcher matches your query against a note's path or against one of its aliases, never a mix of the two, so `Echo` finds the note aliased `Echo` and `Alpha/Bravo/Echo` finds nothing. This switcher matches segment by segment, and each segment may be a real name or an alias. A partial path works too, and segments are separated by `/` or by spaces.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-alias-quick-switcher/blob/HEAD/images/screenshots/screenshot-desktop-2.png"><img src="images/screenshots/screenshot-desktop-2.png" alt="Alpha/Delta/Echo finds Alpha/Bravo/Charlie — and says so" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Matching](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/matching/)

### Folder aliases

A folder has no properties, so its alias lives on its folder note, and no other switcher reads it. If your folder notes all share one name, those aliases are the only way to reach them by name. The plugin reads which note belongs to a folder from the live settings of the `Folder notes` plugin, so nothing is copied into its own settings.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-alias-quick-switcher/blob/HEAD/images/screenshots/screenshot-desktop-3.png"><img src="images/screenshots/screenshot-desktop-3.png" alt="A folder answers to its folder note’s alias" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Matching](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/matching/)

### Titles and link texts

Turn on the Titles module of `Advanced Metadata Cache` and a `title` property becomes another name a note answers to, ranked like an alias, and so do the names it builds from parts such as `lastName` and `firstName`. A note is also found by the text of the links pointing at it, such as `[[Bravo|Alpha]]`, ranked below aliases and titles, and a person by that plugin's common aliases, such as `Alexander, Alex, Sasha`, by default ranked below everything written. Each row carries Obsidian's own property icons, so you can tell which kind of name matched.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-alias-quick-switcher/blob/HEAD/images/screenshots/screenshot-desktop-5.png"><img src="images/screenshots/screenshot-desktop-5.png" alt="An alias and a title, each with its own marker" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Extra names](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/extra-names/), [Link texts](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/link-texts/)

### Properties

Type a term in core Search's syntax, such as `[isoCode:uk]`, to list the notes whose property holds that value, with the values that property already holds offered as you type; after `[[`, the same term picks a note and inserts an ordinary link to it. Write `-[draft:true]` into the `Default filters` setting and the switcher stops listing the drafts, counting them in a last row that shows them when picked, until a query names the property itself, as `[draft:true]` does; `-[endDate < today]` in `Default filters that list last` keeps the notes whose `endDate` has passed in the list, below all the others. The filters work in this plugin only, and in `[[` once you turn on `Default filters in links`: to keep notes out of Obsidian's own search, graph and quick switcher, use the `Soft` mode of [`Advanced Exclude`](https://community.obsidian.md/plugins/advanced-exclude), which does not reach this one.

More: [Properties](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/properties/), [Default filters](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/default-filters/)

### Ranking and refining

By default a match made of real names ranks above one that needed an alias, so the switcher never reorders the results you already get; turn on `Rank notes you use first` to put the notes you open recently and often above old ones that fit the query better, and to start the empty switcher with the notes you opened last. A word starting with `-` leaves out the notes it appears in, and emoji in names are skipped while your query has none. The `Add alias...` command adds an alias to the open note.

More: [Matching](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/matching/), [Algorithms](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/algorithms/)

## Documentation

- [Documentation](https://mnaoumov.dev/obsidian-alias-quick-switcher/): the demo vault as a website, one guide per feature.
- [Settings](https://mnaoumov.dev/obsidian-alias-quick-switcher/guides/settings/): what is matched, what counts as a name, the matching algorithm and the ranking.
- [Debugging](https://mnaoumov.dev/obsidian-lib/guides/debugging/): debug messages for this plugin (id: `alias-quick-switcher`) are hidden by default.
- [Changelog](https://github.com/mnaoumov/obsidian-alias-quick-switcher/blob/HEAD/CHANGELOG.md)
- [Contributing](https://github.com/mnaoumov/obsidian-alias-quick-switcher/blob/HEAD/CONTRIBUTING.md)
- [Beta versions](https://github.com/mnaoumov/obsidian-alias-quick-switcher/releases): install the latest beta with [BRAT](https://community.obsidian.md/plugins/obsidian42-brat), by clicking [Install via BRAT](https://intradeus.github.io/http-protocol-redirector?r=obsidian://brat?plugin=https://github.com/mnaoumov/obsidian-alias-quick-switcher).

## See also

[My other Obsidian resources](https://mnaoumov.dev/obsidian/)

| Plugin | Features | How `Alias Quick Switcher` differs |
| --- | --- | --- |
| [`Another Quick Switcher`](https://community.obsidian.md/plugins/obsidian-another-quick-switcher) | Configurable switchers; filename/alias matches; literal folder-path text | Different matching: aliases can represent folders and appear after folder segments |
| [`Emoji Insensitive Search`](https://community.obsidian.md/plugins/emoji-insensitive-search) | Re-ranks the built-in switcher and link suggestions; ignores emoji in names and aliases when the query has none | Different approach: a separate switcher rather than a re-ranking of the built-in one, with the same emoji skipping; adds aliases in folder segments |
| [`Fuzzy Chinese Pinyin`](https://community.obsidian.md/plugins/fuzzy-chinese-pinyin) | Pinyin file, command, heading and template search; path and tag terms; `linkText` property for headings and blocks | Different matching: aliases and titles in every path segment rather than pinyin readings of names |
| [`Lemons Search`](https://community.obsidian.md/plugins/lemons-search) | Fuzzy finder; preview; separate path and name/alias searches | Different matching: combines paths and aliases segment by segment |
| [`Omnisearch`](https://community.obsidian.md/plugins/omnisearch) | Ranked full-text search; notes, PDFs and images | Different target: file paths and aliases rather than document contents |
| [`Quick Switcher++`](https://community.obsidian.md/plugins/darlal-switcher-plus) | Extended switcher modes; headings, symbols, tabs and commands; property titles | Narrower switcher focus: alias-aware matching in every path segment |
| [`the-switcher`](https://community.obsidian.md/plugins/the-switcher) | Go to file by name, alias or folder; `Folder/name` queries; excluded words and quoted phrases; find and replace in files | Same goal for the file half: an alias may also stand for a folder, through its folder note; omits text search and replace |
| [`Vault Spotlight`](https://community.obsidian.md/plugins/vault-spotlight) | Launcher for notes, commands, headings and folders; tag and property filters; saved searches; actions on results | Narrower: a switcher only; adds aliases and titles in every path segment |

Last searched for similar plugins on 2026-11-27.

## Support

<!-- markdownlint-disable MD033 -->

<a href="https://www.buymeacoffee.com/mnaoumov" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="60" width="217"></a>

<!-- markdownlint-enable MD033 -->

### Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-alias-quick-switcher/issues/new/choose), not as blank issues.

To report a bug from inside Obsidian, run the `Alias Quick Switcher: Report a bug` command. It opens the bug form with the plugin version, the Obsidian version and your operating system already filled in. `Alias Quick Switcher: Request a feature` opens the feature request form with the plugin version filled in, and `Alias Quick Switcher: Start a discussion` opens a new question in the repository's Discussions.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-alias-quick-switcher/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [Michael Naumov](https://github.com/mnaoumov/)
