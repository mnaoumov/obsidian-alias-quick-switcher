import type { PluginSettingsTabBaseConstructorParams } from '@mnaoumov/obsidian-lib/plugin/plugin-settings-tab';
import type { SettingDefinitionItem } from 'obsidian';

import { appendCodeBlock } from '@mnaoumov/obsidian-lib/html-element';
import { PluginSettingsTabBase } from '@mnaoumov/obsidian-lib/plugin/plugin-settings-tab';
import { noop } from '@mnaoumov/typescript-lib/function';

import type { SwitcherReplacementComponent } from '../switcher/switcher-replacement-component.ts';
import type { PluginSettings } from './plugin-settings.ts';

import { RankingMode } from '../matching/ranking.ts';
import { SegmentMatchMode } from '../matching/segment-matcher.ts';

interface PluginSettingsTabConstructorParams extends PluginSettingsTabBaseConstructorParams<PluginSettings> {
  readonly switcherReplacementComponent: SwitcherReplacementSettingTextProvider;
}

type SwitcherReplacementSettingTextProvider = Pick<SwitcherReplacementComponent, 'getSettingDescription' | 'getSettingName'>;

export class PluginSettingsTab extends PluginSettingsTabBase<PluginSettings> {
  private readonly switcherReplacementComponent: SwitcherReplacementSettingTextProvider;

  public constructor(params: PluginSettingsTabConstructorParams) {
    super(params);
    this.switcherReplacementComponent = params.switcherReplacementComponent;
  }

  protected override getSettingDefinitionItems(): SettingDefinitionItem[] {
    return [
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('Paths matching any of these are never offered as results. Every entry matches case-insensitively, in one of three forms:');
          f.createEl('br');
          f.appendText('a plain path, such as ');
          appendCodeBlock(f, 'Archive');
          f.appendText(', which matches that path and everything inside it;');
          f.createEl('br');
          f.appendText('a glob, such as ');
          appendCodeBlock(f, '*.pdf');
          f.appendText(' or ');
          appendCodeBlock(f, 'Archive/**/Draft*');
          f.appendText(' - ');
          appendCodeBlock(f, '*');
          f.appendText(' stays within a folder, ');
          appendCodeBlock(f, '**');
          f.appendText(' crosses folders, a glob with no ');
          appendCodeBlock(f, '/');
          f.appendText(' matches a name at any depth, and a trailing ');
          appendCodeBlock(f, '/');
          f.appendText(' matches folders only;');
          f.createEl('br');
          f.appendText('a regular expression, such as ');
          appendCodeBlock(f, String.raw`/^Daily\/\d{4}/`);
          f.appendText(', whose flags are honoured.');
          f.createEl('br');
          f.appendText('To use ');
          appendCodeBlock(f, '*');
          f.appendText(', ');
          appendCodeBlock(f, '?');
          f.appendText(' or ');
          appendCodeBlock(f, '[');
          f.appendText(' literally in a path, escape it with ');
          appendCodeBlock(f, '\\');
          f.appendText('.');
        }),
        name: 'Excluded paths',
        render: (setting) => {
          setting.addMultipleText((multipleText) => {
            this.bind({ propertyName: 'excludedPathPatterns', valueComponent: multipleText });
          });
        }
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('Property terms added to every query without typing them, one filter per line. A note is listed only when it satisfies them all, so ');
          appendCodeBlock(f, '-[draft:true]');
          f.appendText(' hides the notes whose ');
          appendCodeBlock(f, 'draft');
          f.appendText(' property is ');
          appendCodeBlock(f, 'true');
          f.appendText('. Mind the ');
          appendCodeBlock(f, '-');
          f.appendText(': without it, only the drafts are listed.');
          f.createEl('br');
          f.appendText('A query that names the property itself, such as ');
          appendCodeBlock(f, '[draft:true]');
          f.appendText(', turns that line off. As in a query, part of a name is enough for a filter; ');
          appendCodeBlock(f, '-["draft":true]');
          f.appendText(' reads that one property only. The last row of the list says how many notes are hidden; pick it to show them.');
        }),
        name: 'Default filters',
        render: (setting) => {
          setting.addMultipleText((multipleText) => {
            this.bind({ propertyName: 'defaultFilters', valueComponent: multipleText });
          });
        }
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('The same kind of filter, for notes to keep in the list but below all the others: ');
          appendCodeBlock(f, '-[endDate < today]');
          f.appendText(' puts the notes whose ');
          appendCodeBlock(f, 'endDate');
          f.appendText(' has passed last, however well they match and however often you open them. A date is compared with ');
          appendCodeBlock(f, '<');
          f.appendText(', ');
          appendCodeBlock(f, '<=');
          f.appendText(', ');
          appendCodeBlock(f, '>');
          f.appendText(' or ');
          appendCodeBlock(f, '>=');
          f.appendText(', to ');
          appendCodeBlock(f, 'today');
          f.appendText(' or a day such as ');
          appendCodeBlock(f, '2026-01-31');
          f.appendText(', in the filters above too.');
          f.createEl('br');
          f.appendText('A query that names the property itself turns that line off.');
        }),
        name: 'Default filters that list last',
        render: (setting) => {
          setting.addMultipleText((multipleText) => {
            this.bind({ propertyName: 'listLastFilters', valueComponent: multipleText });
          });
        }
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('Also apply both kinds of default filters to the notes offered for a property term in a link, such as ');
          appendCodeBlock(f, '[[[isoCode:uk]');
          f.appendText('.');
        }),
        name: 'Default filters in links',
        render: (setting) => {
          setting.addToggle((toggle) => {
            this.bind({ propertyName: 'shouldApplyDefaultFiltersToLinks', valueComponent: toggle });
          });
        }
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('Notes and folder notes can also be reached by a title property, not only by an alias. Which properties count is set once, in the Titles module of ');
          appendCodeBlock(f, 'Advanced Metadata Cache');
          f.appendText(', so every plugin that reads titles agrees. A row reached through one is marked with the property\'s own icon rather than the alias one, and names the property in its tooltip.');
        }),
        name: 'Title properties',
        render: noop
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('How one segment of your query is tested against one name.');
          f.createEl('br');
          appendCodeBlock(f, 'Substring');
          f.appendText(' - the typed text must appear inside the name as one unbroken run.');
          f.createEl('br');
          appendCodeBlock(f, 'Fuzzy');
          f.appendText(' - the typed characters must appear inside the name in order, the way Obsidian\'s own search works. Finds more, including things you did not mean.');
        }),
        name: 'Segment matching',
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown.addOptions({
              /* eslint-disable perfectionist/sort-objects -- Need to keep order. */
              [SegmentMatchMode.Substring]: 'Substring',
              [SegmentMatchMode.Fuzzy]: 'Fuzzy'
              /* eslint-enable perfectionist/sort-objects -- Need to keep order. */
            });
            this.bind({ propertyName: 'segmentMatchMode', valueComponent: dropdown });
          });
        }
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('Which order results are shown in.');
          f.createEl('br');
          appendCodeBlock(f, 'Tiered');
          f.appendText(' - real names before aliases, so this switcher never reshuffles the results Obsidian\'s own already gives you.');
          f.createEl('br');
          appendCodeBlock(f, 'Link picker');
          f.appendText(' - how well the query matched decides everything and an alias is just another name, the order ');
          appendCodeBlock(f, 'Link Picker');
          f.appendText(' uses. Surfaces alias hits sooner, and gives up the guarantee above.');
        }),
        name: 'Ranking',
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown.addOptions({
              /* eslint-disable perfectionist/sort-objects -- Need to keep order. */
              [RankingMode.Tiered]: 'Tiered',
              [RankingMode.LinkPicker]: 'Link picker'
              /* eslint-enable perfectionist/sort-objects -- Need to keep order. */
            });
            this.bind({ propertyName: 'rankingMode', valueComponent: dropdown });
          });
        }
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('Put the notes you open recently and often above notes whose names fit the query better. A note whose full name you type still comes first when no other note has that name. ');
          f.appendText('Works with either ranking above. ');
          f.appendText('With nothing typed, the notes you opened last are listed before the files Obsidian counts as recent, which include every file a sync or a script creates.');
          f.createEl('br');
          f.appendText('Counting starts when you turn this on, and stays on this device. A note opened once counts for about a month.');
        }),
        name: 'Rank notes you use first',
        render: (setting) => {
          setting.addToggle((toggle) => {
            this.bind({ propertyName: 'shouldRankUsedNotesFirst', valueComponent: toggle });
          });
        }
      }),
      this.settingEx({
        desc: 'How many recently-opened files rank above the rest when scores are otherwise tied. Zero turns the recency tiebreak off.',
        name: 'Recent files tiebreak',
        render: (setting) => {
          setting.addNumber(($number) => {
            this.bind({ propertyName: 'recentFilesBoostCount', valueComponent: $number });
          });
        }
      }),
      this.settingEx({
        desc: 'Offer folders as results too, opening the folder note when one is picked. A folder with no folder note is never offered.',
        name: 'Include folders',
        render: (setting) => {
          setting.addToggle((toggle) => {
            this.bind({ propertyName: 'shouldIncludeFolders', valueComponent: toggle });
          });
        }
      }),
      this.settingEx({
        desc: 'Offer files that are not markdown notes, the way Obsidian\'s own switcher does when asked.',
        name: 'Include non-markdown files',
        render: (setting) => {
          setting.addToggle((toggle) => {
            this.bind({ propertyName: 'shouldIncludeNonMarkdownFiles', valueComponent: toggle });
          });
        }
      }),
      this.settingEx({
        desc: createFragment((f) => {
          f.appendText('Also find a file by the text that links to it are written with: ');
          appendCodeBlock(f, '[alpha](bravo.md)');
          f.appendText(' finds ');
          appendCodeBlock(f, 'bravo');
          f.appendText(' by ');
          appendCodeBlock(f, 'alpha');
          f.appendText(', and an embedded image is found by its caption. These rank below aliases and titles, and are marked with a link icon. The texts come from the Link texts module of ');
          appendCodeBlock(f, 'Advanced Metadata Cache');
          f.appendText('.');
        }),
        name: 'Match link texts',
        render: (setting) => {
          setting.addToggle((toggle) => {
            this.bind({ propertyName: 'shouldMatchLinkTexts', valueComponent: toggle });
          });
        }
      }),
      this.settingEx({
        desc: this.switcherReplacementComponent.getSettingDescription(),
        name: this.switcherReplacementComponent.getSettingName(),
        render: (setting) => {
          setting.addToggle((toggle) => {
            // The replacement re-reads the setting on every save, so the toggle needs no `onChanged`.
            this.bind({ propertyName: 'shouldReplaceQuickSwitcher', valueComponent: toggle });
          });
        }
      })
    ];
  }
}
