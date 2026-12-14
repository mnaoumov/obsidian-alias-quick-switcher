import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { App } from 'obsidian';

import { registerAsyncEvent } from '@mnaoumov/obsidian-lib/components/async-events-component';
import { CoreCommandReplacementComponent } from '@mnaoumov/obsidian-lib/components/core-command-replacement-component';
import { InternalPluginName } from '@obsidian-typings/obsidian-public-latest/implementations';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';

import { OPEN_SWITCHER_COMMAND_ID } from './alias-quick-switcher-component.ts';

/**
 * The id of the built-in Quick switcher's command, whose default hotkey is `Mod+O`.
 */
export const BUILT_IN_SWITCHER_COMMAND_ID = 'switcher:open';

interface SwitcherReplacementComponentConstructorParams {
  readonly app: App;
  readonly pluginId: string;
  readonly pluginName: string;
  readonly pluginNoticeComponent: PluginNoticeComponent;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

/**
 * Lets this plugin's `Open quick switcher` command take over the built-in Quick switcher's `switcher:open` while the
 * `Replace the built-in Quick switcher` setting is on, so every hotkey on the built-in command (`Mod+O` unless the
 * user rebound it), the empty-tab "Go to file" link and the mobile toolbar open this switcher instead.
 *
 * The built-in's ribbon button is left as it is: the core plugin wires its own bound `onOpen` into the button, and
 * hiding it would rewrite the user's ribbon layout, which outlives the setting.
 */
export class SwitcherReplacementComponent extends CoreCommandReplacementComponent {
  private readonly pluginSettingsComponent: PluginSettingsComponent;

  public constructor(params: SwitcherReplacementComponentConstructorParams) {
    super({
      app: params.app,
      corePluginId: InternalPluginName.Switcher,
      featureName: 'Quick switcher',
      isEnabledProvider: (): boolean => params.pluginSettingsComponent.settings.shouldReplaceQuickSwitcher,
      pluginId: params.pluginId,
      pluginName: params.pluginName,
      pluginNoticeComponent: params.pluginNoticeComponent,
      pluginSettingsComponentProvider: (): PluginSettingsComponent => params.pluginSettingsComponent,
      replacementId: 'quick-switcher',
      replacements: [{ coreCommandId: BUILT_IN_SWITCHER_COMMAND_ID, pluginCommandId: OPEN_SWITCHER_COMMAND_ID }],
      turnOn: (): Promise<void> =>
        params.pluginSettingsComponent.editAndSave((settings) => {
          settings.shouldReplaceQuickSwitcher = true;
        })
    });
    this.pluginSettingsComponent = params.pluginSettingsComponent;
  }

  public override onload(): void {
    super.onload();
    // Every save and load, whether from the settings tab, the offer or a synced `data.json`, re-reads the setting.
    registerAsyncEvent(
      this,
      this.pluginSettingsComponent.on('saveSettings', () => {
        this.refresh();
      })
    );
    registerAsyncEvent(
      this,
      this.pluginSettingsComponent.on('loadSettings', () => {
        this.refresh();
      })
    );
  }
}
