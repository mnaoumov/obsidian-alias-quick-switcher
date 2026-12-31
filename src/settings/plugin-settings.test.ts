import {
  describe,
  expect,
  it
} from 'vitest';

import { RankingMode } from '../matching/ranking.ts';
import { SegmentMatchMode } from '../matching/segment-matcher.ts';
import { PluginSettings } from './plugin-settings.ts';

describe('PluginSettings', () => {
  /*
   * Folders being offered is the plugin's whole reason for consulting folder-note aliases, so its default
   * is asserted here rather than left to the settings tab.
   */
  it('should offer folders by default', () => {
    const settings = new PluginSettings();
    expect(settings.shouldIncludeFolders).toBe(true);
  });

  it('should match only markdown files by default', () => {
    const settings = new PluginSettings();
    expect(settings.shouldIncludeNonMarkdownFiles).toBe(false);
    expect(settings.shouldMatchLinkTexts).toBe(true);
  });

  it('should leave the built-in Quick switcher alone by default', () => {
    const settings = new PluginSettings();
    expect(settings.shouldReplaceQuickSwitcher).toBe(false);
  });

  it('should not reorder matches by use by default', () => {
    const settings = new PluginSettings();
    expect(settings.shouldRankUsedNotesFirst).toBe(false);
  });

  it('should have nothing waiting to be handed over on a fresh install', () => {
    const settings = new PluginSettings();
    expect(settings.proposedTitlePropertyName).toBeNull();
  });

  it('should default the recency tiebreak to a finite, usable size', () => {
    const settings = new PluginSettings();
    expect(settings.recentFilesBoostCount).toBeGreaterThan(0);
    expect(Number.isFinite(settings.recentFilesBoostCount)).toBe(true);
  });

  it('should start with no exclusions', () => {
    const settings = new PluginSettings();
    expect(settings.excludedPathPatterns).toEqual([]);
  });

  it('should hide nothing by a default filter until the user sets one', () => {
    const settings = new PluginSettings();
    expect(settings.defaultFilters).toEqual([]);
    expect(settings.listLastFilters).toEqual([]);
    expect(settings.shouldApplyDefaultFiltersToLinks).toBe(false);
  });

  /*
   * Both algorithms are the user's to choose, but the DEFAULTS carry a promise: substring matching is
   * predictable enough to run against a whole vault per keystroke, and tiered ranking is what keeps this
   * switcher from reordering the results Obsidian's own already gives. A default that drifted would break
   * that promise silently, so both are asserted here.
   */
  it('should match segments by substring by default', () => {
    const settings = new PluginSettings();
    expect(settings.segmentMatchMode).toBe(SegmentMatchMode.Substring);
  });

  it('should rank real names ahead of aliases by default', () => {
    const settings = new PluginSettings();
    expect(settings.rankingMode).toBe(RankingMode.Tiered);
  });
});
