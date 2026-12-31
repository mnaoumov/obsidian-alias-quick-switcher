import type { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type { App as AppOriginal } from 'obsidian';

import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { PluginSettings } from '../settings/plugin-settings.ts';
import { NoteUsageComponent } from './note-usage-component.ts';

let app: AppOriginal;
let settings: PluginSettings;

beforeEach(() => {
  vi.restoreAllMocks();
  app = App.createConfigured__({ files: { 'Alpha.md': '', 'Bravo.md': '' } }).asOriginalType__();
  settings = new PluginSettings();
  settings.shouldRankUsedNotesFirst = true;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('NoteUsageComponent', () => {
  it('should count the files opened, and remember them for the next start', () => {
    createComponent();
    openAlpha();
    expect([...createComponent().getLevels().keys()]).toStrictEqual(['Alpha.md']);
  });

  it('should ignore a pane that shows no file', () => {
    const component = createComponent();
    app.workspace.trigger('file-open', null);
    expect(component.getLevels().size).toBe(0);
  });

  it('should remember a repeated opening for the next start', () => {
    vi.useFakeTimers();
    createComponent();
    openFile('Alpha.md');
    vi.advanceTimersByTime(1);
    openFile('Bravo.md');
    vi.advanceTimersByTime(1);
    openFile('Alpha.md');
    expect(createComponent().getOpenedPaths()).toStrictEqual(['Alpha.md', 'Bravo.md']);
  });

  it('should record nothing while the setting is off', () => {
    settings.shouldRankUsedNotesFirst = false;
    const component = createComponent();
    openAlpha();
    settings.shouldRankUsedNotesFirst = true;
    expect(component.getLevels().size).toBe(0);
  });

  it('should answer nothing while the setting is off, and what it knew once it is on again', () => {
    const component = createComponent();
    openAlpha();
    settings.shouldRankUsedNotesFirst = false;
    expect(component.getLevels().size).toBe(0);
    expect(component.getOpenedPaths()).toStrictEqual([]);
    settings.shouldRankUsedNotesFirst = true;
    expect(component.getLevels().size).toBe(1);
    expect(component.getOpenedPaths()).toStrictEqual(['Alpha.md']);
  });

  it('should follow a rename, and remember it for the next start', async () => {
    const component = createComponent();
    openAlpha();
    await app.vault.rename(ensureNonNullable(app.vault.getFileByPath('Alpha.md')), 'Charlie.md');
    expect([...component.getLevels().keys()]).toStrictEqual(['Charlie.md']);
    expect([...createComponent().getLevels().keys()]).toStrictEqual(['Charlie.md']);
  });

  it('should write nothing when a file it does not know is renamed', async () => {
    createComponent();
    const saveSpy = vi.spyOn(app, 'saveLocalStorage');
    await app.vault.rename(ensureNonNullable(app.vault.getFileByPath('Bravo.md')), 'Charlie.md');
    expect(saveSpy).not.toHaveBeenCalled();
  });
});

function createComponent(): NoteUsageComponent {
  const component = new NoteUsageComponent({
    app,
    pluginSettingsComponent: strictProxy<PluginSettingsComponentBase<PluginSettings>>({ settings })
  });
  component.load();
  return component;
}

function openAlpha(): void {
  openFile('Alpha.md');
}

function openFile(path: string): void {
  app.workspace.trigger('file-open', ensureNonNullable(app.vault.getFileByPath(path)));
}
