import type { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type {
  App,
  TFile
} from 'obsidian';

import { ComponentEx } from '@mnaoumov/obsidian-lib/components/component-ex';

import type { PluginSettings } from '../settings/plugin-settings.ts';

import { NoteUsage } from './note-usage.ts';

/**
 * The key the record is kept under in Obsidian's own per-vault local storage.
 */
const STORAGE_KEY = 'alias-quick-switcher:note-usage';

interface NoteUsageComponentConstructorParams {
  readonly app: App;
  readonly pluginSettingsComponent: PluginSettingsComponentBase<PluginSettings>;
}

/**
 * Keeps the {@link NoteUsage} the `Rank notes you use first` setting ranks by: counts what the user opens, follows
 * renames, and stores the result.
 *
 * Obsidian's own recent list cannot stand in for it. It holds 25 notes at most, and every file CREATED in the vault
 * goes to its top, so one sync or one script run pushes out everything the user really opened.
 *
 * The record lives in the device's local storage rather than in `data.json`, so opening a note never writes into
 * the vault and never makes a sync conflict. While the setting is off, nothing is recorded.
 */
export class NoteUsageComponent extends ComponentEx {
  private readonly app: App;
  private readonly noteUsage: NoteUsage;
  private readonly pluginSettingsComponent: PluginSettingsComponentBase<PluginSettings>;

  public constructor(params: NoteUsageComponentConstructorParams) {
    super();
    this.app = params.app;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
    this.noteUsage = new NoteUsage(this.app.loadLocalStorage(STORAGE_KEY));
  }

  /**
   * Reads how much each file is used, for one switcher session.
   *
   * @returns The levels by path, empty while the setting is off.
   */
  public getLevels(): ReadonlyMap<string, number> {
    return this.pluginSettingsComponent.settings.shouldRankUsedNotesFirst ? this.noteUsage.getLevels(Date.now()) : new Map();
  }

  /**
   * Reads which files the user opened, for the list an empty query shows.
   *
   * @returns The paths, last opened first, empty while the setting is off.
   */
  public getOpenedPaths(): readonly string[] {
    return this.pluginSettingsComponent.settings.shouldRankUsedNotesFirst ? this.noteUsage.getOpenedPaths(Date.now()) : [];
  }

  public override onload(): void {
    super.onload();

    this.registerEvent(this.app.workspace.on('file-open', (file) => {
      this.handleFileOpen(file);
    }));
    // Followed while the setting is off too, so what was recorded before still fits the vault when it is turned back on.
    this.registerEvent(this.app.vault.on('rename', (abstractFile, oldPath) => {
      if (this.noteUsage.rename(oldPath, abstractFile.path)) {
        this.save();
      }
    }));
  }

  private handleFileOpen(file: null | TFile): void {
    if (!(file && this.pluginSettingsComponent.settings.shouldRankUsedNotesFirst)) {
      return;
    }

    this.noteUsage.recordOpening(file.path, Date.now());
    this.save();
  }

  private save(): void {
    this.app.saveLocalStorage(STORAGE_KEY, this.noteUsage.toRecords(Date.now()));
  }
}
