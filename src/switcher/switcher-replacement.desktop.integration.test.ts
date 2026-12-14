import { evalInObsidian } from 'obsidian-integration-testing';
import {
  describe,
  expect,
  it
} from 'vitest';

/*
 * The `Replace the built-in Quick switcher` setting, end to end against a real Obsidian: a TRUSTED `Mod+O` press goes
 * through Obsidian's own `HotkeyManager.onTrigger`, which resolves `switcher:open` with `app.commands.findCommand`.
 * Off (the default), that press opens the built-in switcher and never this one; on, it opens this one. The unit test
 * can only show the patch against a stub command registry; this shows it sits where Obsidian looks, on the hotkey the
 * user actually has.
 *
 * DESKTOP only: a phone has no `Mod+O`, and the mechanism is the same command lookup on both platforms.
 */

const PLUGIN_ID = 'alias-quick-switcher';

const TEST_TIMEOUT_IN_MILLISECONDS = 120_000;

/**
 * Which switcher a `Mod+O` press opened.
 */
type OpenedSwitcher = 'alias' | 'built-in' | 'none';

async function pressSwitcherHotkey(): Promise<OpenedSwitcher> {
  return await evalInObsidian({
    async callback({ app, lib: { pressKey, sleep, waitUntil }, pluginId }): Promise<OpenedSwitcher> {
      const ALIAS_MODAL_SELECTOR = '.alias-quick-switcher-modal';
      const ANY_PROMPT_SELECTOR = '.modal-container .prompt';

      // The gate registers the command only once it opens, so a press before that would test nothing.
      await waitUntil({
        message: 'the plugin command is registered',
        predicate: () => app.commands.findCommand(`${pluginId}:open`) !== undefined
      });
      if (!app.internalPlugins.getPluginById('switcher')?.enabled) {
        throw new Error('The built-in Quick switcher is off, so Mod+O proves nothing about replacing it.');
      }
      if (activeDocument.querySelector(ANY_PROMPT_SELECTOR)) {
        throw new Error('A prompt is already open before the press.');
      }

      activeWindow.focus();
      await pressKey({ key: 'o', modifiers: ['Mod'] });
      try {
        await waitUntil({
          message: 'a switcher opens from Mod+O',
          predicate: () => activeDocument.querySelector(ANY_PROMPT_SELECTOR) !== null
        });
      } catch {
        return 'none';
      }
      // A beat for a second modal, which would mean both switchers answered the one press.
      await sleep({ milliseconds: 300 });
      const prompts = activeDocument.querySelectorAll(ANY_PROMPT_SELECTOR);
      if (prompts.length > 1) {
        throw new Error(`Mod+O opened ${String(prompts.length)} prompts.`);
      }
      const opened: OpenedSwitcher = activeDocument.querySelector(ALIAS_MODAL_SELECTOR) ? 'alias' : 'built-in';

      await pressKey({ key: 'Escape' });
      await waitUntil({
        message: 'the switcher closes on Escape',
        predicate: () => activeDocument.querySelector(ANY_PROMPT_SELECTOR) === null
      });
      return opened;
    },
    input: { pluginId: PLUGIN_ID }
  });
}

async function setShouldReplaceQuickSwitcher(shouldReplaceQuickSwitcher: boolean): Promise<void> {
  await evalInObsidian({
    async callback({ app, pluginId, shouldReplaceQuickSwitcher: value }): Promise<void> {
      interface SwitcherSettingsLike {
        // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns this property when saving or restoring settings.
        shouldReplaceQuickSwitcher: boolean;
      }

      interface SettingsEditor {
        readonly editAndSave: (this: void, settingsEditor: (settings: SwitcherSettingsLike) => void) => Promise<void>;
      }

      const plugin = app.plugins.getPlugin(pluginId);
      if (!plugin) {
        throw new Error('The plugin is not enabled.');
      }

      // Read structurally rather than asserted through `unknown`: this reaches a member the plugin base keeps
      // protected, so a version that renamed it must fail loudly here rather than at the first property access.
      if (!('pluginSettingsComponent' in plugin)) {
        throw new Error('The plugin exposes no settings component.');
      }

      const candidate: unknown = plugin.pluginSettingsComponent;
      if (typeof candidate !== 'object' || candidate === null || !('editAndSave' in candidate)) {
        throw new TypeError('The settings component cannot save.');
      }

      await (candidate as SettingsEditor).editAndSave((settings) => {
        settings.shouldReplaceQuickSwitcher = value;
      });
    },
    input: { pluginId: PLUGIN_ID, shouldReplaceQuickSwitcher }
  });
}

describe('Replace the built-in Quick switcher', () => {
  it('makes Mod+O open this switcher only while the setting is on', async () => {
    let openedWhileOff: OpenedSwitcher;
    let openedWhileOn: OpenedSwitcher;
    try {
      await setShouldReplaceQuickSwitcher(false);
      openedWhileOff = await pressSwitcherHotkey();
      await setShouldReplaceQuickSwitcher(true);
      openedWhileOn = await pressSwitcherHotkey();
    } finally {
      // Left as it was found, because these suites share one Obsidian and one settings file.
      await setShouldReplaceQuickSwitcher(false);
    }
    const openedAfterOff = await pressSwitcherHotkey();

    expect(openedWhileOff).toBe('built-in');
    expect(openedWhileOn).toBe('alias');
    expect(openedAfterOff).toBe('built-in');
  }, TEST_TIMEOUT_IN_MILLISECONDS);
});
