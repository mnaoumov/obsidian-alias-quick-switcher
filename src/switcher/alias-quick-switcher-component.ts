import type { CommandRegistrar } from '@mnaoumov/obsidian-lib/command-registrar';
import type { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type { App } from 'obsidian';

import { ComponentEx } from '@mnaoumov/obsidian-lib/components/component-ex';

import type { LabelIndexComponent } from '../label-index/label-index-component.ts';
import type { NoteUsageComponent } from '../note-usage/note-usage-component.ts';
import type { PluginSettings } from '../settings/plugin-settings.ts';

import { AliasQuickSwitcherModal } from './alias-quick-switcher-modal.ts';

/**
 * The id this plugin registers its switcher command under, without the `<pluginId>:` prefix Obsidian adds.
 */
export const OPEN_SWITCHER_COMMAND_ID = 'open';

interface AliasQuickSwitcherComponentConstructorParams {
  readonly app: App;
  readonly commandRegistrar: CommandRegistrar;
  readonly labelIndexComponent: LabelIndexComponent;
  readonly noteUsageComponent: NoteUsageComponent;
  readonly pluginSettingsComponent: PluginSettingsComponentBase<PluginSettings>;
}

/**
 * Owns the plugin's entry point.
 *
 * There is exactly one, a plain command. While the `Replace the built-in Quick switcher` setting is off (the
 * default), the built-in and its hotkey are never patched, so the user decides which switcher their muscle memory
 * opens by assigning the hotkey themselves. Turning the setting on is the one way the built-in's `switcher:open`, and
 * every hotkey on it, comes to open this command instead; `SwitcherReplacementComponent` owns that.
 */
export class AliasQuickSwitcherComponent extends ComponentEx {
  private readonly app: App;
  private readonly commandRegistrar: CommandRegistrar;
  private readonly labelIndexComponent: LabelIndexComponent;
  private readonly noteUsageComponent: NoteUsageComponent;
  private readonly pluginSettingsComponent: PluginSettingsComponentBase<PluginSettings>;

  public constructor(params: AliasQuickSwitcherComponentConstructorParams) {
    super();
    this.app = params.app;
    this.commandRegistrar = params.commandRegistrar;
    this.labelIndexComponent = params.labelIndexComponent;
    this.noteUsageComponent = params.noteUsageComponent;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
  }

  public override onload(): void {
    super.onload();

    this.commandRegistrar.addCommand({
      callback: this.openSwitcher.bind(this),
      id: OPEN_SWITCHER_COMMAND_ID,
      name: 'Open quick switcher'
    });
  }

  private openSwitcher(): void {
    // Once per switcher session, never per keystroke: this is where the folder-note setup is re-read from
    // the installed `folder-notes` plugin, so reconfiguring it takes effect here with nothing copied into
    // this plugin's own settings.
    this.labelIndexComponent.refresh();

    new AliasQuickSwitcherModal({
      app: this.app,
      labelIndex: this.labelIndexComponent.labelIndex,
      openedPaths: this.noteUsageComponent.getOpenedPaths(),
      settings: this.pluginSettingsComponent.settings,
      usageLevels: this.noteUsageComponent.getLevels()
    }).open();
  }
}
