import type {
  PluginNoticeComponent,
  PluginNoticeComponentShowNoticeOptions
} from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { NoticeButton } from '@mnaoumov/obsidian-lib/notice-buttons';
import type { AsyncEventRef } from '@mnaoumov/typescript-lib/async-events';
import type {
  App,
  Command,
  EventRef
} from 'obsidian';

import { resetObsidianLibState } from '@mnaoumov/obsidian-lib/obsidian-lib-state';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { waitForAllAsyncOperations } from '@mnaoumov/typescript-test-toolkit/async-operation-tracking';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';

import { PluginSettings } from '../settings/plugin-settings.ts';
import { OPEN_SWITCHER_COMMAND_ID } from './alias-quick-switcher-component.ts';
import {
  BUILT_IN_SWITCHER_COMMAND_ID,
  SwitcherReplacementComponent
} from './switcher-replacement-component.ts';

const PLUGIN_ID = 'alias-quick-switcher';
const FULL_OPEN_COMMAND_ID = `${PLUGIN_ID}:${OPEN_SWITCHER_COMMAND_ID}`;

interface CorePluginStub {
  readonly disable: ReturnType<typeof vi.fn>;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The tests switch the built-in on and off.
  enabled: boolean;
}

interface Fixture {
  readonly app: App;
  readonly component: SwitcherReplacementComponent;
  readonly corePlugin: CorePluginStub;
  readonly emit: (name: SettingsEventName) => void;
  readonly libraryRecord: Map<string, unknown>;
  readonly offref: ReturnType<typeof vi.fn>;
  readonly settings: PluginSettings;
  readonly showNotice: ReturnType<typeof vi.fn>;
}

type SettingsEventName = 'loadSettings' | 'saveSettings';

beforeEach(() => {
  resetObsidianLibState();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetObsidianLibState();
});

describe('SwitcherReplacementComponent', () => {
  it('should name the setting after the built-in Quick switcher and its command', () => {
    const { component } = createFixture();

    expect(component.getSettingName()).toBe('Replace the built-in Quick switcher');
    expect(component.getSettingDescription().textContent).toContain('Quick switcher: Open quick switcher');
  });

  it('should leave the built-in command alone while the setting is off', async () => {
    const { app, component } = createFixture();

    component.load();
    await waitForAllAsyncOperations();

    expect(component.isActive).toBe(false);
    expect(app.commands.findCommand(BUILT_IN_SWITCHER_COMMAND_ID)?.id).toBe(BUILT_IN_SWITCHER_COMMAND_ID);
    component.unload();
  });

  it('should answer the built-in command with this switcher and hide it from the palette while the setting is on', async () => {
    const { app, component, settings } = createFixture();
    settings.shouldReplaceQuickSwitcher = true;

    component.load();
    await waitForAllAsyncOperations();

    expect(component.isActive).toBe(true);
    expect(app.commands.findCommand(BUILT_IN_SWITCHER_COMMAND_ID)?.id).toBe(FULL_OPEN_COMMAND_ID);
    expect(app.commands.listCommands().map((command) => command.id)).not.toContain(BUILT_IN_SWITCHER_COMMAND_ID);
    component.unload();
    expect(app.commands.findCommand(BUILT_IN_SWITCHER_COMMAND_ID)?.id).toBe(BUILT_IN_SWITCHER_COMMAND_ID);
  });

  it('should follow the setting on every settings save and load', async () => {
    const { app, component, emit, settings } = createFixture();
    component.load();
    await waitForAllAsyncOperations();

    settings.shouldReplaceQuickSwitcher = true;
    emit('saveSettings');
    expect(app.commands.findCommand(BUILT_IN_SWITCHER_COMMAND_ID)?.id).toBe(FULL_OPEN_COMMAND_ID);

    settings.shouldReplaceQuickSwitcher = false;
    emit('loadSettings');
    expect(app.commands.findCommand(BUILT_IN_SWITCHER_COMMAND_ID)?.id).toBe(BUILT_IN_SWITCHER_COMMAND_ID);
    component.unload();
  });

  it('should stop listening to the settings when unloaded', async () => {
    const { component, offref } = createFixture();
    component.load();
    await waitForAllAsyncOperations();

    component.unload();

    expect(offref).toHaveBeenCalledTimes(2);
  });

  it('should offer Replace, Disable and Keep both once while the built-in is on, and turn the setting on through Replace', async () => {
    const { component, settings, showNotice } = createFixture();

    component.load();
    await waitForAllAsyncOperations();

    expect(showNotice).toHaveBeenCalledOnce();
    const buttons = getOfferButtons(showNotice);
    expect(buttons.map((button) => button.text)).toEqual([
      'Replace the built-in Quick switcher (recommended)',
      'Disable the built-in Quick switcher',
      'Keep both'
    ]);
    await buttons[0]?.onClick();
    await waitForAllAsyncOperations();

    expect(settings.shouldReplaceQuickSwitcher).toBe(true);
    expect(component.isActive).toBe(true);
    component.unload();
  });

  it('should disable the built-in Quick switcher through the offer', async () => {
    const { component, corePlugin, libraryRecord, showNotice } = createFixture();

    component.load();
    await waitForAllAsyncOperations();
    await getOfferButtons(showNotice)[1]?.onClick();
    await waitForAllAsyncOperations();

    expect(corePlugin.disable).toHaveBeenCalledWith(true);
    expect(libraryRecord.get('coreCommandReplacement')).toEqual({ 'quick-switcher': { isAnswered: true } });
    component.unload();
  });

  it('should not offer while the built-in Quick switcher is off', async () => {
    const { component, corePlugin, showNotice } = createFixture();
    corePlugin.enabled = false;

    component.load();
    await waitForAllAsyncOperations();

    expect(showNotice).not.toHaveBeenCalled();
    component.unload();
  });

  it('should not offer again once the offer was answered', async () => {
    const { component, libraryRecord, showNotice } = createFixture();
    libraryRecord.set('coreCommandReplacement', { 'quick-switcher': { isAnswered: true } });

    component.load();
    await waitForAllAsyncOperations();

    expect(showNotice).not.toHaveBeenCalled();
    component.unload();
  });
});

function createFixture(): Fixture {
  const builtInCommand: Command = { id: BUILT_IN_SWITCHER_COMMAND_ID, name: 'Quick switcher: Open quick switcher' };
  const openCommand: Command = { id: FULL_OPEN_COMMAND_ID, name: 'Alias Quick Switcher: Open quick switcher' };
  const commands: Record<string, Command> = {
    [BUILT_IN_SWITCHER_COMMAND_ID]: builtInCommand,
    [FULL_OPEN_COMMAND_ID]: openCommand
  };
  const corePlugin: CorePluginStub = { disable: vi.fn(), enabled: true };
  const app = castTo<App>({
    commands: {
      commands,
      findCommand: (id: string): Command | null => commands[id] ?? null,
      listCommands: (): Command[] => Object.values(commands)
    },
    internalPlugins: {
      getPluginById: (id: string): CorePluginStub | null => id === 'switcher' ? corePlugin : null,
      offref: vi.fn(),
      on: (): EventRef => castTo<EventRef>({})
    }
  });

  const settings = new PluginSettings();
  const listeners = new Map<SettingsEventName, () => void>();
  const offref = vi.fn();
  const libraryRecord = new Map<string>();
  const pluginSettingsComponent = castTo<PluginSettingsComponent>({
    editAndSave: async (editor: (value: PluginSettings) => void): Promise<void> => {
      editor(settings);
      await noopAsync();
      listeners.get('saveSettings')?.();
    },
    getLibraryRecordValue: (key: string): unknown => libraryRecord.get(key),
    on: (name: SettingsEventName, callback: () => void): AsyncEventRef => {
      listeners.set(name, callback);
      return castTo<AsyncEventRef>({ asyncEventSource: { offref } });
    },
    setLibraryRecordValue: async (key: string, value: unknown): Promise<void> => {
      libraryRecord.set(key, value);
      await noopAsync();
    },
    settings,
    whenLoadedFromFile: noopAsync
  });

  const showNotice = vi.fn(() => ({ hide: vi.fn() }));
  const pluginNoticeComponent = castTo<PluginNoticeComponent>({ showNotice });

  const component = new SwitcherReplacementComponent({
    app,
    pluginId: PLUGIN_ID,
    pluginName: 'Alias Quick Switcher',
    pluginNoticeComponent,
    pluginSettingsComponent
  });

  return {
    app,
    component,
    corePlugin,
    emit: (name): void => {
      listeners.get(name)?.();
    },
    libraryRecord,
    offref,
    settings,
    showNotice
  };
}

function getOfferButtons(showNotice: Fixture['showNotice']): readonly NoticeButton[] {
  return castTo<PluginNoticeComponentShowNoticeOptions | undefined>(showNotice.mock.calls[0]?.[1])?.buttons ?? [];
}
