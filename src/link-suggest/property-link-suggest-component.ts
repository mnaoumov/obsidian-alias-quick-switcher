import type { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type {
  App,
  EditorSuggest
} from 'obsidian';

import { ComponentEx } from '@mnaoumov/obsidian-lib/components/component-ex';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';

import type { LabelIndexComponent } from '../label-index/label-index-component.ts';
import type { PluginSettings } from '../settings/plugin-settings.ts';
import type { DefaultFilterSettings } from './property-link-suggest.ts';

import { PropertyLinkSuggest } from './property-link-suggest.ts';

interface PropertyLinkSuggestComponentConstructorParams {
  readonly app: App;
  readonly labelIndexComponent: LabelIndexComponent;
  readonly pluginSettingsComponent: PluginSettingsComponentBase<PluginSettings>;
}

/**
 * Puts {@link PropertyLinkSuggest} in front of the built-in `[[` suggester.
 *
 * `Plugin.registerEditorSuggest` would append it, behind the built-in one that triggers on every `[[`, so it
 * would never be asked. It goes FIRST instead, which takes nothing from the built-in: it declines every link
 * text that does not open with a property term, and the manager then asks the built-in as before.
 */
export class PropertyLinkSuggestComponent extends ComponentEx {
  private readonly app: App;
  private readonly labelIndexComponent: LabelIndexComponent;
  private readonly pluginSettingsComponent: PluginSettingsComponentBase<PluginSettings>;

  public constructor(params: PropertyLinkSuggestComponentConstructorParams) {
    super();
    this.app = params.app;
    this.labelIndexComponent = params.labelIndexComponent;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
  }

  public override onload(): void {
    super.onload();

    const suggest = new PropertyLinkSuggest({
      app: this.app,
      getDefaultFilterSettings: (): DefaultFilterSettings => {
        const { settings } = this.pluginSettingsComponent;
        return settings.shouldApplyDefaultFiltersToLinks ? settings : { defaultFilters: [], listLastFilters: [] };
      },
      labelIndex: this.labelIndexComponent.labelIndex,
      // The same once-per-session re-read the switcher does on opening, so a link target's title properties
      // are the ones `Advanced Metadata Cache` holds now.
      onSessionStart: (): void => {
        this.labelIndexComponent.refresh();
      }
    });
    // Obsidian's editor-suggest manager, typed by `obsidian-typings`. Measured on a real Obsidian 1.14:
    // `addSuggest` APPENDS to `suggests`, and the manager offers each keystroke to the suggesters in order and
    // stops at the first that triggers.
    const { suggests } = this.app.workspace.editorSuggest;
    suggests.unshift(castTo<EditorSuggest<unknown>>(suggest));

    this.register(() => {
      suggest.close();
      suggests.remove(castTo<EditorSuggest<unknown>>(suggest));
    });
  }
}
