import type { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type {
  App as AppOriginal,
  Plugin,
  SettingGroup
} from 'obsidian';
import type { MockInstance } from 'vitest';

import { PluginSettingsTabBase } from '@mnaoumov/obsidian-lib/plugin/plugin-settings-tab';
import { SettingEx } from '@mnaoumov/obsidian-lib/setting-ex';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettings } from './plugin-settings.ts';

import { PluginSettingsTab } from './plugin-settings-tab.ts';

interface BindOptionsExtension {
  readonly componentToPluginSettingsValueConverter?: (uiValue: string) => unknown;
  readonly onChanged?: (newValue: unknown, oldValue: unknown) => void;
  readonly pluginSettingsToComponentValueConverter?: (pluginSettingsValue: string) => unknown;
}

/**
 * Every settings key the tab is expected to expose. Kept as a list rather than one `it` per key so that
 * adding a setting without a row - or a row without a setting - fails loudly on the count assertion too.
 */
const EXPECTED_BOUND_KEYS: (keyof PluginSettings)[] = [
  'defaultFilters',
  'excludedPathPatterns',
  'listLastFilters',
  'rankingMode',
  'recentFilesBoostCount',
  'segmentMatchMode',
  'shouldApplyDefaultFiltersToLinks',
  'shouldIncludeFolders',
  'shouldIncludeNonMarkdownFiles',
  'shouldMatchLinkTexts',
  'shouldRankUsedNotesFirst',
  'shouldReplaceQuickSwitcher'
];

describe('PluginSettingsTab', () => {
  let app: AppOriginal;
  let bindSpy: MockInstance<PluginSettingsTab['bind']>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = App.createConfigured__().asOriginalType__();

    // `PluginSettingsTabBase.bind` duck-types components via a strict-proxy property probe
    // that the real test-mocks components throw on, so neutralize only `bind`'s return value
    // while keeping the real base + real `SettingEx` + real rendered components. The stub also
    // drives the source-provided option callbacks (converters / onChanged) the way the real
    // `bind` would, so those closures stay exercised.
    bindSpy = vi.spyOn(PluginSettingsTabBase.prototype, 'bind').mockImplementation((params) => {
      const paramsExtension = castTo<BindOptionsExtension>(params);
      paramsExtension.onChanged?.(undefined, undefined);
      paramsExtension.componentToPluginSettingsValueConverter?.('test (converted)');
      paramsExtension.pluginSettingsToComponentValueConverter?.('test');
      return params.valueComponent;
    });
  });

  function createTab(): PluginSettingsTab {
    const plugin = strictProxy<Plugin>({
      app,
      manifest: { id: 'test-plugin' }
    });

    const pluginSettingsComponent = strictProxy<PluginSettingsComponentBase<PluginSettings>>({
      defaultSettings: castTo<PluginSettings>({}),
      on: castTo<PluginSettingsComponentBase<PluginSettings>['on']>(vi.fn(() => ({
        asyncEventSource: { offref: vi.fn() }
      }))),
      settings: castTo<PluginSettings>({}),
      settingsState: castTo<PluginSettingsComponentBase<PluginSettings>['settingsState']>({
        effectiveValues: {},
        inputValues: {},
        validationMessages: {}
      })
    });

    const switcherReplacementComponent = {
      getSettingDescription: (): DocumentFragment =>
        createFragment((fragment) => {
          fragment.appendText('Quick switcher description');
        }),
      getSettingName: (): string => 'Replace the built-in Quick switcher'
    };

    return new PluginSettingsTab({
      plugin,
      pluginSettingsComponent,
      switcherReplacementComponent
    });
  }

  /**
   * Invokes every declared row's `render` callback the way Obsidian does when the tab is opened, so the
   * bindings are still exercised now that the rows are declarative.
   *
   * @param tab - The settings tab.
   */
  function callDisplay(tab: PluginSettingsTab): void {
    for (const definition of tab.getSettingDefinitions()) {
      if ('render' in definition) {
        definition.render(new SettingEx(tab.containerEl), castTo<SettingGroup>(null));
      }
    }
  }

  function getBoundKeys(): unknown[] {
    return bindSpy.mock.calls.map((call): unknown => call[0].propertyName);
  }

  it('should create an instance', () => {
    const tab = createTab();
    expect(tab).toBeInstanceOf(PluginSettingsTab);
  });

  it('should render setting elements in containerEl', () => {
    const tab = createTab();
    callDisplay(tab);
    expect(tab.containerEl.children.length).toBeGreaterThan(0);
  });

  it('should declare one row per setting, plus the one pointing at where the title properties live', () => {
    const tab = createTab();
    expect(tab.getSettingDefinitions()).toHaveLength(EXPECTED_BOUND_KEYS.length + 1);
  });

  /*
   * The title properties used to be a text field here. They belong to `Advanced Metadata Cache` now, so the row
   * that replaced the field must SEND the user there rather than offer a second place to type `title`.
   */
  it('should point at Advanced Metadata Cache for the title properties, and offer no field for them', () => {
    const tab = createTab();
    const titleRow = tab.getSettingDefinitions().find((definition) => 'name' in definition && definition.name === 'Title properties');
    const desc = titleRow && 'desc' in titleRow ? titleRow.desc : undefined;
    expect(desc).toBeInstanceOf(DocumentFragment);
    expect(castTo<DocumentFragment>(desc).querySelector('code')?.textContent).toBe('Advanced Metadata Cache');

    callDisplay(tab);
    expect(getBoundKeys()).not.toContain('proposedTitlePropertyName');
  });

  it('should name the replacement setting with the replacement component text', () => {
    const tab = createTab();
    const definition = tab.getSettingDefinitions().at(-1);
    expect(definition).toMatchObject({ name: 'Replace the built-in Quick switcher' });
  });

  it('should bind every setting exactly once', () => {
    const tab = createTab();
    callDisplay(tab);
    expect(getBoundKeys().sort()).toEqual([...EXPECTED_BOUND_KEYS].sort());
  });
});
