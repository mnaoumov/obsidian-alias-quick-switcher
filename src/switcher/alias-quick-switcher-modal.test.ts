import type {
  App as AppOriginal,
  KeymapContext,
  WorkspaceLeaf
} from 'obsidian';
import type { App } from 'obsidian-test-mocks/obsidian';

import { resolveFolderNoteConfig } from '@mnaoumov/obsidian-lib/folder-note';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { Platform } from 'obsidian';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

// Stubbed to skip the plugin-context initialization, but it still ADDS the classes: the row styling is
// addressed by them, so a no-op mock would make every assertion about the rendered row vacuous.
vi.mock('@mnaoumov/obsidian-lib/plugin/plugin-context', () => ({
  addPluginCssClasses: (el: HTMLElement, cssClasses?: string | string[]): void => {
    el.addClass(...(typeof cssClasses === 'string' ? [cssClasses] : cssClasses ?? []));
  }
}));

// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import type {
  PropertyValueCompletion,
  Suggestion,
  SwitcherRow,
  SwitcherSettings
} from './alias-quick-switcher-modal.ts';

// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { LabelIndex } from '../label-index/label-index.ts';
// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { RankingMode } from '../matching/ranking.ts';
// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { SegmentMatchMode } from '../matching/segment-matcher.ts';
// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { PluginSettings } from '../settings/plugin-settings.ts';
// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { AliasQuickSwitcherModal } from './alias-quick-switcher-modal.ts';

/**
 * The fixture from the CDP measurement, plus a non-markdown file and a second folder with no folder note.
 */
const VAULT_FILES: Record<string, string> = {
  'Alpha/Bravo/Bravo.md': '---\naliases:\n  - Delta\ntitle: Golf\n---\n',
  'Alpha/Bravo/Charlie.md': '---\naliases:\n  - Echo\ntitle: Foxtrot\n---\n',
  'Alpha/Bravo/Sketch.canvas': '{}',
  'Alpha/Hotel/India.md': 'plain',
  'Archive/Old Note.md': 'archived',
  'Diagram.canvas': '{}'
};

interface RecentFileTrackerLike {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup replaces this mock state between scenarios.
  lastOpenFiles: string[];
}

interface RecentFileTrackerMock {
  readonly workspace: WorkspaceWithRecentFiles;
}

interface WorkspaceWithRecentFiles {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup replaces this mock state between scenarios.
  recentFileTracker: RecentFileTrackerLike;
}

let app: AppOriginal;
let appMock: App;
let openFileMock: ReturnType<typeof vi.fn>;
let settings: PluginSettings;

/**
 * The title properties `Advanced Metadata Cache` would answer with. Owned by that plugin rather than by these
 * settings, so a test sets them here and the index is built from them.
 */
let titlePropertyNames: string[];

/**
 * The names `Advanced Metadata Cache` would build from the common aliases, by path.
 */
let commonAliasNamesByPath: Map<string, string[]>;

/**
 * The link texts `Advanced Metadata Cache` would answer with, by target path. Empty means no reader is installed,
 * which is what the index sees while the setting is off or the provider is older than contract `1.9.0`.
 */
let linkTextsByPath: Map<string, string[]>;

/**
 * The titles `Advanced Metadata Cache` would answer with, by path.
 */
let titlesByPath: Map<string, string[]>;

/**
 * How much each file is used, by path. Empty is what the modal gets while `Rank notes you use first` is off.
 */
let usageLevels: Map<string, number>;

/**
 * The files the user opened, last opened first. Empty is what the modal gets while that setting is off.
 */
let openedPaths: string[];

beforeEach(async () => {
  vi.restoreAllMocks();
  const { App: AppMock } = await import('obsidian-test-mocks/obsidian');
  appMock = AppMock.createConfigured__({ files: VAULT_FILES });
  app = appMock.asOriginalType__();
  castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker = { lastOpenFiles: [] };
  openFileMock = vi.fn().mockResolvedValue(undefined);
  app.workspace.getLeaf = vi.fn().mockReturnValue(castTo<WorkspaceLeaf>({ openFile: openFileMock }));
  settings = new PluginSettings();
  titlePropertyNames = [];
  commonAliasNamesByPath = new Map();
  linkTextsByPath = new Map();
  titlesByPath = new Map();
  usageLevels = new Map();
  openedPaths = [];
});

describe('the nine query forms measured against the built-in switcher', () => {
  /*
   * The first four are what Obsidian's own switcher already finds, and they must keep working. The last
   * three are what it returns nothing for — the entire reason this plugin exists.
   */
  it.each([
    'Alpha/Bravo/Charlie',
    'Alpha Bravo Charlie',
    'Bravo Charlie',
    'Echo',
    'Alpha/Bravo/Echo',
    'Alpha/Delta/Charlie',
    'Alpha/Delta/Echo',
    'Delta/Echo'
  ])('should find Charlie for %s', (query) => {
    expect(openTargetsFor(query)).toContain('Alpha/Bravo/Charlie.md');
  });

  it('should find the folder note for a bare folder alias', () => {
    expect(openTargetsFor('Delta')).toContain('Alpha/Bravo/Bravo.md');
  });

  it('should find nothing for a query that names nothing in the vault', () => {
    expect(openTargetsFor('Zulu')).toStrictEqual([]);
  });
});

describe('folders as results', () => {
  it('should offer a folder that has a folder note, and open that note', () => {
    const suggestion = suggestionsFor('Delta')[0];
    expect(suggestion?.path).toBe('Alpha/Bravo');
    expect(suggestion?.candidate.isFolder).toBe(true);
    expect(suggestion?.candidate.openTarget.path).toBe('Alpha/Bravo/Bravo.md');
  });

  it('should never offer a folder that has no folder note', () => {
    expect(suggestionsFor('Hotel').map((suggestion) => suggestion.path)).not.toContain('Alpha/Hotel');
  });

  it('should offer no folders at all once they are turned off', () => {
    settings.shouldIncludeFolders = false;
    expect(suggestionsFor('Delta').every((suggestion) => !suggestion.candidate.isFolder)).toBe(true);
  });

  it('should still reach the folder note by its own path when folders are on', () => {
    expect(openTargetsFor('Alpha/Bravo/Bravo')).toContain('Alpha/Bravo/Bravo.md');
  });

  it('should offer the folder note once, not twice, when both ways of reaching it match', () => {
    expect(openTargetsFor('Delta').filter((path) => path === 'Alpha/Bravo/Bravo.md')).toHaveLength(1);
  });
});

describe('which files are offered', () => {
  it('should leave out files that are not markdown by default', () => {
    expect(openTargetsFor('Diagram')).toStrictEqual([]);
  });

  it('should offer them once they are turned on', () => {
    settings.shouldIncludeNonMarkdownFiles = true;
    expect(openTargetsFor('Diagram')).toStrictEqual(['Diagram.canvas']);
  });

  it('should leave out a path the user excluded', () => {
    settings.excludedPathPatterns = ['Archive'];
    expect(openTargetsFor('Old Note')).toStrictEqual([]);
  });

  it('should leave out a path matched by an excluding regular expression', () => {
    settings.excludedPathPatterns = [String.raw`/^Alpha\/Hotel\//`];
    expect(openTargetsFor('India')).toStrictEqual([]);
  });

  it('should leave out a path whatever the case of the entry that excludes it', () => {
    settings.excludedPathPatterns = ['archive'];
    expect(openTargetsFor('Old Note')).toStrictEqual([]);
  });

  it('should leave out a file matched by a name glob at any depth', () => {
    settings.shouldIncludeNonMarkdownFiles = true;
    settings.excludedPathPatterns = ['*.canvas'];
    expect(openTargetsFor('Sketch')).toStrictEqual([]);
    expect(openTargetsFor('Diagram')).toStrictEqual([]);
  });

  it('should leave out the folder itself, not only its contents, for a folder-only glob', () => {
    settings.excludedPathPatterns = ['Bra*/'];
    expect(suggestionsFor('Delta').map((suggestion) => suggestion.path)).toStrictEqual([]);
  });
});

describe('the empty query', () => {
  it('should list recently-opened files', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Alpha/Bravo/Charlie.md', 'Archive/Old Note.md'];
    expect(openTargetsFor('')).toStrictEqual(['Alpha/Bravo/Charlie.md', 'Archive/Old Note.md']);
  });

  it('should skip a recent path that is no longer offered at all', () => {
    settings.excludedPathPatterns = ['Archive'];
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Archive/Old Note.md', 'Alpha/Bravo/Charlie.md'];
    expect(openTargetsFor('')).toStrictEqual(['Alpha/Bravo/Charlie.md']);
  });

  it('should list nothing when nothing has been opened', () => {
    expect(openTargetsFor('')).toStrictEqual([]);
  });

  it('should offer a path that appears twice in the recent list only once', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = [
      'Alpha/Bravo/Charlie.md',
      'Archive/Old Note.md',
      'Alpha/Bravo/Charlie.md'
    ];
    expect(openTargetsFor('')).toStrictEqual(['Alpha/Bravo/Charlie.md', 'Archive/Old Note.md']);
  });
});

describe('the empty query while the opened files are recorded', () => {
  beforeEach(() => {
    openedPaths = ['Archive/Old Note.md', 'Alpha/Hotel/India.md'];
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Alpha/Bravo/Charlie.md', 'Alpha/Hotel/India.md'];
  });

  it('should list the opened files first, then the rest of the recent list', () => {
    expect(openTargetsFor('')).toStrictEqual(['Archive/Old Note.md', 'Alpha/Hotel/India.md', 'Alpha/Bravo/Charlie.md']);
  });

  it('should start with the file opened before the one open now', () => {
    vi.spyOn(app.workspace, 'getActiveFile').mockReturnValue(app.vault.getFileByPath('Archive/Old Note.md'));
    expect(openTargetsFor('')).toStrictEqual(['Alpha/Hotel/India.md', 'Alpha/Bravo/Charlie.md']);
  });

  it('should skip an opened path that is no longer offered', () => {
    openedPaths = ['Deleted.md', 'Archive/Old Note.md'];
    settings.excludedPathPatterns = ['Archive'];
    expect(openTargetsFor('')).toStrictEqual(['Alpha/Bravo/Charlie.md', 'Alpha/Hotel/India.md']);
  });

  it('should drop an opened file by an excluded word', () => {
    expect(openTargetsFor('-archive')).toStrictEqual(['Alpha/Hotel/India.md', 'Alpha/Bravo/Charlie.md']);
  });
});

describe('an excluded word', () => {
  it('should drop a candidate whose real path holds the word', () => {
    expect(openTargetsFor('Alpha -Hotel')).not.toContain('Alpha/Hotel/India.md');
    expect(openTargetsFor('Alpha -Hotel')).toContain('Alpha/Bravo/Charlie.md');
  });

  it('should drop a candidate by an alias, whatever its case', () => {
    expect(openTargetsFor('Alpha -ECHO')).not.toContain('Alpha/Bravo/Charlie.md');
  });

  it('should drop a candidate by a title', () => {
    titlePropertyNames = ['title'];
    expect(openTargetsFor('Alpha -Foxtrot')).not.toContain('Alpha/Bravo/Charlie.md');
  });

  it('should not drop a candidate by a common alias, which is only a guess', () => {
    commonAliasNamesByPath.set('Alpha/Bravo/Charlie.md', ['Nell Kovalenko']);
    expect(openTargetsFor('Charlie -Nell')).toStrictEqual(['Alpha/Bravo/Charlie.md']);
  });

  it('should drop a candidate by a folder path holding a slash', () => {
    expect(openTargetsFor('Alpha -alpha/bravo')).toStrictEqual(['Alpha/Hotel/India.md']);
  });

  it('should list the recent files it leaves when nothing else is typed', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Alpha/Bravo/Charlie.md', 'Archive/Old Note.md'];
    expect(openTargetsFor('-archive')).toStrictEqual(['Alpha/Bravo/Charlie.md']);
  });

  it('should leave the list as it is for a lone dash', () => {
    expect(openTargetsFor('India -')).toStrictEqual(openTargetsFor('India'));
  });
});

describe('renderSuggestion', () => {
  it('should render the path AS MATCHED, with the real path beneath it', () => {
    const el = renderFirst('Alpha/Delta/Echo');
    expect(el.querySelector('.suggestion-title')?.textContent).toBe('Alpha/Delta/Echo');
    expect(el.querySelector('.suggestion-note')?.textContent).toBe('Alpha/Bravo/Charlie');
  });

  /*
   * The second line drops the markdown extension because the built-in drops it — its own alias row reads
   * `Alpha/Bravo/Charlie`, measured off a real Obsidian. It also makes the line the row DRAWS and the line
   * the row DECIDES BY (`plainPath`) the same string, which they were not before.
   */
  it('should keep the extension of a file that is not a note', () => {
    settings.shouldIncludeNonMarkdownFiles = true;
    const el = renderFirst('Delta/Sketch');
    expect(el.querySelector('.suggestion-note')?.textContent).toBe('Alpha/Bravo/Sketch.canvas');
  });

  /*
   * The marker the built-in already puts on an alias hit — `lucide-forward`, labelled `Alias` — so the
   * two switchers signal the same thing the same way.
   */
  it('should flair a row an alias reached', () => {
    const el = renderFirst('Alpha/Delta/Echo');
    expect(el.querySelector(':scope .suggestion-aux .suggestion-flair')?.getAttribute('aria-label')).toBe('Alias');
  });

  it('should not flair a row matched by real names alone', () => {
    const el = renderFirst('Alpha/Bravo/Charlie');
    expect(el.querySelector('.suggestion-flair')).toBeNull();
  });

  /*
   * The requirement the flair exists to satisfy: tell an alias hit from a frontmatter-property hit at a
   * glance. `lucide-text` is not a guess — it is the glyph Obsidian itself puts beside a `text`-typed
   * property in its Properties UI, exactly as `lucide-forward` is the one it puts beside `aliases`, so a
   * user has met both icons before they open this switcher. The tooltip names the key, because one glyph
   * has to stand for every configured property.
   */
  describe('the flair says WHICH kind of name matched', () => {
    it('should name the frontmatter property a row was reached through', () => {
      titlePropertyNames = ['title'];
      expect(flairLabelsOf('Foxtrot')).toStrictEqual(['title']);
    });

    it('should show both markers on a row that needed an alias AND a property', () => {
      titlePropertyNames = ['title'];

      // In PATH order, so the markers read left to right in the same order as the labels they explain:
      // the folder `Bravo` answered to its alias `Delta`, the note `Charlie` to its `title`.
      expect(flairLabelsOf('Alpha/Delta/Foxtrot')).toStrictEqual(['Alias', 'title']);
    });

    it('should show one marker when two positions were reached through the same property', () => {
      titlePropertyNames = ['title'];
      expect(flairLabelsOf('Golf/Foxtrot')).toStrictEqual(['title']);
    });

    /*
     * The row SHAPE must not notice the difference: a title-satisfied leaf is the same case as an
     * alias-satisfied one and collapses to the label alone, exactly as `Echo` does above. Only the flair
     * is allowed to tell them apart.
     */
    it('should render a leaf-only property hit as the label alone, the way a leaf-only alias hit renders', () => {
      titlePropertyNames = ['title'];
      const el = renderFirst('Foxtrot');
      expect(el.querySelector('.suggestion-title')?.textContent).toBe('Foxtrot');
      expect(el.querySelector('.suggestion-note')?.textContent).toBe('Alpha/Bravo/Charlie');
    });
  });

  it('should find a note by a name built from its properties, and say so', () => {
    titlesByPath.set('Alpha/Bravo/Charlie.md', ['Quebec Romeo', 'Romeo Quebec']);
    const el = renderFirst('Romeo Quebec');
    expect(flairLabelsOf('Romeo Quebec')).toStrictEqual(['Name from properties']);
    expect(el.querySelector('.suggestion-title')?.textContent).toBe('Romeo Quebec');
    expect(el.querySelector('.suggestion-note')?.textContent).toBe('Alpha/Bravo/Charlie');
  });

  describe('a row reached by a common alias', () => {
    it('should render the name alone over the real path, and say where it comes from', () => {
      commonAliasNamesByPath.set('Alpha/Bravo/Charlie.md', ['Nell Kovalenko', 'Kovalenko Nell']);
      const el = renderFirst('Nell Kovalenko');
      expect(flairLabelsOf('Nell Kovalenko')).toStrictEqual(['Name from common aliases']);
      expect(el.querySelector('.suggestion-title')?.textContent).toBe('Nell Kovalenko');
      expect(el.querySelector('.suggestion-note')?.textContent).toBe('Alpha/Bravo/Charlie');
    });

    it('should list the note once, below the notes that answer to the same text in writing', () => {
      commonAliasNamesByPath.set('Alpha/Bravo/Bravo.md', ['Echo Kovalenko', 'Kovalenko Echo']);
      linkTextsByPath.set('Alpha/Hotel/India.md', ['My Echo']);
      expect(openTargetsFor('Echo')).toStrictEqual(['Alpha/Bravo/Charlie.md', 'Alpha/Hotel/India.md', 'Alpha/Bravo/Bravo.md']);
    });

    it('should list it below the notes of a folder whose real name matches', () => {
      commonAliasNamesByPath.set('Archive/Old Note.md', ['Hotel Kovalenko']);
      expect(openTargetsFor('Hotel')).toStrictEqual(['Alpha/Hotel/India.md', 'Archive/Old Note.md']);
    });

    it('should show what is written in the note when that matches too', () => {
      commonAliasNamesByPath.set('Alpha/Bravo/Charlie.md', ['Echo Kovalenko']);
      expect(flairLabelsOf('Echo')).toStrictEqual(['Alias']);
    });

    it('should find the note under fuzzy matching, and by a path through its folder', () => {
      commonAliasNamesByPath.set('Alpha/Bravo/Charlie.md', ['Nell Kovalenko']);
      expect(openTargetsFor('Delta/Nell')).toStrictEqual(['Alpha/Bravo/Charlie.md']);
      expect(openTargetsFor('nkv')).toStrictEqual([]);

      settings.segmentMatchMode = SegmentMatchMode.Fuzzy;
      expect(openTargetsFor('nkv')).toStrictEqual(['Alpha/Bravo/Charlie.md']);
    });

    it('should find a folder note by it, and none of the other notes of that folder', () => {
      commonAliasNamesByPath.set('Alpha/Bravo/Bravo.md', ['Nell Kovalenko']);
      expect(openTargetsFor('Nell')).toStrictEqual(['Alpha/Bravo/Bravo.md']);
      expect(suggestionsFor('Nell')[0]?.candidate.isFolder).toBe(false);
    });
  });

  describe('a row reached by a link text', () => {
    it('should flair it with the link marker and render the text alone over the real path', () => {
      linkTextsByPath.set('Alpha/Bravo/Charlie.md', ['Juliett']);
      const el = renderFirst('Juliett');
      expect(flairLabelsOf('Juliett')).toStrictEqual(['Link text']);
      expect(el.querySelector('.suggestion-title')?.textContent).toBe('Juliett');
      expect(el.querySelector('.suggestion-note')?.textContent).toBe('Alpha/Bravo/Charlie');
    });

    it('should rank it below a note that answers to the same text as an alias', () => {
      // `Echo` is Charlie's alias, and some note also links India as `[Echo](India.md)`.
      linkTextsByPath.set('Alpha/Hotel/India.md', ['Echo']);
      expect(openTargetsFor('Echo')).toStrictEqual(['Alpha/Bravo/Charlie.md', 'Alpha/Hotel/India.md']);
    });

    it('should find an attachment by its link text once non-markdown files are offered', () => {
      linkTextsByPath.set('Diagram.canvas', ['Whiteboard']);
      expect(openTargetsFor('Whiteboard')).toStrictEqual([]);

      settings.shouldIncludeNonMarkdownFiles = true;

      expect(openTargetsFor('Whiteboard')).toStrictEqual(['Diagram.canvas']);
    });
  });

  it('should highlight only the characters the query covered', () => {
    const el = renderFirst('Alpha/Delta/Ech');
    expect([...el.querySelectorAll('.suggestion-highlight')].map((highlight) => highlight.textContent))
      .toStrictEqual(['Alpha', 'Delta', 'Ech']);
  });

  /*
   * A leaf-only alias hit is the one match the BUILT-IN also makes, and it renders the alias alone —
   * `Echo` over `Alpha/Bravo/Charlie`, measured off a real Obsidian. Rendering the whole path here would
   * put `Alpha/Bravo/Echo` over `Alpha/Bravo/Charlie`: two strings one word apart, which is where the
   * second line earns its space least. The as-matched path is kept for an ANCESTOR alias, above.
   */
  it('should render a leaf-only alias hit as the alias alone', () => {
    const el = renderFirst('Echo');
    expect(el.querySelector('.suggestion-title')?.textContent).toBe('Echo');
    expect(el.querySelector('.suggestion-note')?.textContent).toBe('Alpha/Bravo/Charlie');
  });

  /*
   * An ancestor reached by its REAL name is still rendered, because the user typed it and the row has to
   * show that it matched. Only a hit that reached nothing but the leaf collapses.
   */
  it('should keep an ancestor the query reached by its real name', () => {
    const el = renderFirst('Bravo/Echo');
    expect(el.querySelector('.suggestion-title')?.textContent).toBe('Alpha/Bravo/Echo');
  });

  /*
   * The rendering never carries the extension the path does, so comparing the two would put a redundant
   * second line under EVERY row — including the ones where nothing about the match differs from the path.
   */
  it('should omit the second line when nothing was matched by an alias', () => {
    const el = renderFirst('Alpha/Bravo/Charlie');
    expect(el.querySelector('.suggestion-title')?.textContent).toBe('Alpha/Bravo/Charlie');
    expect(el.querySelector('.suggestion-note')).toBeNull();
  });

  it('should mark a folder row as one', () => {
    const el = renderFirst('Delta');
    expect(el.hasClass('alias-quick-switcher-modal__folder')).toBe(true);
    expect(el.querySelector('.alias-quick-switcher-modal__icon')).not.toBeNull();
  });

  it('should render a recent row without any match rendering', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Alpha/Bravo/Charlie.md'];
    const el = renderFirst('');
    expect(el.querySelector('.suggestion-title')?.textContent).toBe('Alpha/Bravo/Charlie');
    expect(el.querySelector('.suggestion-flair')).toBeNull();
  });
});

describe('choosing a suggestion', () => {
  it('should open the file the row points at', () => {
    const modal = createModal();
    const suggestion = modal.getSuggestions('Alpha/Delta/Echo')[0];
    modal.onChooseSuggestion(castTo<Suggestion>(suggestion), new MouseEvent('click'));
    expect(openFileMock).toHaveBeenCalledWith(expect.objectContaining({ path: 'Alpha/Bravo/Charlie.md' }));
  });

  it('should open in the current pane by default', () => {
    const modal = createModal();
    const suggestion = modal.getSuggestions('Echo')[0];
    modal.onChooseSuggestion(castTo<Suggestion>(suggestion), new MouseEvent('click'));
    expect(app.workspace.getLeaf).toHaveBeenCalledWith(false);
  });

  it('should open in a new pane when the pick is modified', () => {
    const modal = createModal();
    const suggestion = modal.getSuggestions('Echo')[0];
    modal.onChooseSuggestion(castTo<Suggestion>(suggestion), new MouseEvent('click', { ctrlKey: true }));
    expect(app.workspace.getLeaf).toHaveBeenCalledWith(true);
  });
});

describe('property terms', () => {
  const PROPERTY_FILES: Record<string, string> = {
    'Places/Kyiv City.md': '---\naliases:\n  - Київ\n---\n',
    'Reference/Airport/Boryspil.md': '---\niataCode: KBP\nlocation: "[[Kyiv City]]"\n---\n',
    'Reference/Language/English.md': '---\nisoCode: en\n---\n',
    'Reference/Language/Ukrainian.md': '---\nisoCode: uk\n---\n',
    'Reference/Language/Ukrainian Sign.md': '---\nisoCode: ukl\n---\n'
  };

  beforeEach(async () => {
    const { App: AppMock } = await import('obsidian-test-mocks/obsidian');
    appMock = AppMock.createConfigured__({ files: { ...VAULT_FILES, ...PROPERTY_FILES } });
    app = appMock.asOriginalType__();
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker = { lastOpenFiles: [] };
    app.workspace.getLeaf = vi.fn().mockReturnValue(castTo<WorkspaceLeaf>({ openFile: openFileMock }));
  });

  it('should list every note the term finds, by path', () => {
    expect(openTargetsFor('[isoCode:uk]')).toStrictEqual(['Reference/Language/Ukrainian Sign.md', 'Reference/Language/Ukrainian.md']);
  });

  it('should list a recently opened match first', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Reference/Language/Ukrainian.md'];
    expect(openTargetsFor('[isoCode:uk]')).toStrictEqual(['Reference/Language/Ukrainian.md', 'Reference/Language/Ukrainian Sign.md']);
  });

  it('should list a used match before a recently opened one', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Reference/Language/Ukrainian Sign.md'];
    usageLevels = new Map([['Reference/Language/Ukrainian.md', 0]]);
    expect(openTargetsFor('[isoCode:uk]')).toStrictEqual(['Reference/Language/Ukrainian.md', 'Reference/Language/Ukrainian Sign.md']);
  });

  it('should match a quoted value as a whole word', () => {
    expect(openTargetsFor('[isoCode:"uk"]')).toStrictEqual(['Reference/Language/Ukrainian.md']);
  });

  it('should narrow the term\'s notes by the path text beside it', () => {
    expect(openTargetsFor('[isoCode:uk] Sign')).toStrictEqual(['Reference/Language/Ukrainian Sign.md']);
  });

  it('should match a link value by the alias of the note it points to', () => {
    expect(openTargetsFor('[location:Київ]')).toStrictEqual(['Reference/Airport/Boryspil.md']);
  });

  it('should not match a link value by a link text of the note it points to', () => {
    linkTextsByPath.set('Places/Kyiv City.md', ['the capital']);
    expect(openTargetsFor('[location:capital]')).toStrictEqual([]);
  });

  it('should find nothing for a value no note holds', () => {
    expect(openTargetsFor('[isoCode:zz]')).toStrictEqual([]);
  });

  it('should leave out the notes a negated term finds', () => {
    expect(openTargetsFor('[isoCode] -[isoCode:uk]')).toStrictEqual(['Reference/Language/English.md']);
  });

  it('should leave out the notes an excluded word names, beside a term', () => {
    expect(openTargetsFor('[isoCode:uk] -sign')).toStrictEqual(['Reference/Language/Ukrainian.md']);
  });

  describe('value completion', () => {
    it('should offer the values the key holds while the value is typed', () => {
      expect(completionsFor('Lang [isoCode:u')).toStrictEqual([
        { completion: 'Lang [isoCode:"uk"] ', count: 1, keySource: 'isoCode', value: 'uk' },
        { completion: 'Lang [isoCode:"ukl"] ', count: 1, keySource: 'isoCode', value: 'ukl' }
      ]);
    });

    it('should offer nothing once the term is closed', () => {
      expect(completionsFor('[isoCode:u]')).toStrictEqual([]);
    });

    it('should collect a key\'s values once per session', () => {
      const modal = createModal();
      const getFileCacheSpy = vi.spyOn(app.metadataCache, 'getFileCache');
      modal.getSuggestions('[isoCode:u');
      const callsForFirstKeystroke = getFileCacheSpy.mock.calls.length;
      modal.getSuggestions('[isoCode:uk');
      expect(getFileCacheSpy.mock.calls.length - callsForFirstKeystroke).toBeLessThan(callsForFirstKeystroke);
    });

    it('should render a completion with its note count and the property marker', () => {
      const modal = createModal();
      const el = createDiv();
      modal.renderSuggestion({ completion: '[isoCode:"uk"] ', count: 2, keySource: 'isoCode', value: 'uk' }, el);
      expect(el.querySelector('.suggestion-title')?.textContent).toBe('[isoCode:uk]');
      expect(el.querySelector('.suggestion-note')?.textContent).toBe('2 notes');
      expect(el.querySelector('.suggestion-flair')?.getAttribute('aria-label')).toBe('isoCode');
    });

    it('should say one note in the singular', () => {
      const modal = createModal();
      const el = createDiv();
      modal.renderSuggestion({ completion: '', count: 1, keySource: 'isoCode', value: 'uk' }, el);
      expect(el.querySelector('.suggestion-note')?.textContent).toBe('1 note');
    });

    it('should rewrite the query on a pick, and open nothing', () => {
      const modal = createModal();
      const inputListener = vi.fn();
      modal.inputEl.addEventListener('input', inputListener);
      modal.selectSuggestion({ completion: '[isoCode:"uk"] ', count: 1, keySource: 'isoCode', value: 'uk' }, new MouseEvent('click'));
      expect(modal.inputEl.value).toBe('[isoCode:"uk"] ');
      expect(inputListener).toHaveBeenCalled();
      expect(openFileMock).not.toHaveBeenCalled();
    });

    it('should open nothing when a completion reaches the choose handler', () => {
      const modal = createModal();
      modal.onChooseSuggestion({ completion: '', count: 1, keySource: 'isoCode', value: 'uk' }, new MouseEvent('click'));
      expect(openFileMock).not.toHaveBeenCalled();
    });

    it('should open a note row picked through the same handler', () => {
      const modal = createModal();
      const row = ensureNonNullable(modal.getSuggestions('[isoCode:"uk"]')[0]);
      modal.selectSuggestion(row, new MouseEvent('click'));
      expect(openFileMock).toHaveBeenCalledWith(expect.objectContaining({ path: 'Reference/Language/Ukrainian.md' }));
    });
  });
});

describe('the used notes', () => {
  it('should put a used note above one whose name fits the query better', () => {
    expect(openTargetsFor('A')[0]).not.toBe('Alpha/Hotel/India.md');
    usageLevels = new Map([['Alpha/Hotel/India.md', 0]]);
    expect(openTargetsFor('A')[0]).toBe('Alpha/Hotel/India.md');
  });

  it('should not lift a used note found only by a common alias', () => {
    commonAliasNamesByPath.set('Alpha/Hotel/India.md', ['Echo Kovalenko']);
    usageLevels = new Map([['Alpha/Hotel/India.md', 0]]);
    expect(openTargetsFor('Echo')).toStrictEqual(['Alpha/Bravo/Charlie.md', 'Alpha/Hotel/India.md']);
  });

  it('should lift a folder by the use of its folder note, and offer that note once', () => {
    const query = 'l';
    expect(suggestionsFor(query)[0]?.path).not.toBe('Alpha/Bravo');
    usageLevels = new Map([['Alpha/Bravo/Bravo.md', 0]]);
    const suggestions = suggestionsFor(query);
    expect(suggestions[0]?.path).toBe('Alpha/Bravo');
    expect(suggestions.filter(({ candidate }) => candidate.openTarget.path === 'Alpha/Bravo/Bravo.md')).toHaveLength(1);
  });
});

describe('the default filters', () => {
  const STORY_FILES: Record<string, string> = {
    'Stories/Harbour.md': '---\nyear: 2016\n---\n',
    'Stories/Harbour lights.md': '---\ndraft: true\nyear: 2016\n---\n',
    'Stories/Night/Night.md': '---\naliases:\n  - Harbour night\ndraft: true\n---\n'
  };

  beforeEach(async () => {
    const { App: AppMock } = await import('obsidian-test-mocks/obsidian');
    appMock = AppMock.createConfigured__({ files: STORY_FILES });
    app = appMock.asOriginalType__();
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker = { lastOpenFiles: [] };
    settings.defaultFilters = ['-[draft:true]'];
  });

  it('should hide a note from a path query and count it in the last row, a folder note once', () => {
    expect(rowsFor('harbour')).toStrictEqual(['Stories/Harbour.md', 2]);
  });

  it('should hide a note from a query by another property', () => {
    expect(rowsFor('[year:2016]')).toStrictEqual(['Stories/Harbour.md', 1]);
    expect(rowsFor('[year:2016] lights')).toStrictEqual([1]);
  });

  it('should hide a recently opened note from the empty query', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = ['Stories/Harbour lights.md', 'Stories/Harbour.md'];
    expect(rowsFor('')).toStrictEqual(['Stories/Harbour.md', 1]);
  });

  it('should find the hidden notes for a query that names their property', () => {
    expect(rowsFor('[draft:true]')).toStrictEqual(['Stories/Harbour lights.md', 'Stories/Night/Night.md']);
    expect(rowsFor('[draft] lights')).toStrictEqual(['Stories/Harbour lights.md']);
  });

  it('should add no row when nothing is hidden', () => {
    expect(rowsFor('Stories/Harbour -lights -night')).toStrictEqual(['Stories/Harbour.md']);
  });

  it('should keep a hidden note hidden however much it is used, and out of the order of the others', () => {
    usageLevels = new Map([['Stories/Harbour lights.md', 1]]);
    expect(rowsFor('harbour')).toStrictEqual(['Stories/Harbour.md', 2]);
  });

  it('should keep the row inside the limit the list is cut at', async () => {
    const { App: AppMock } = await import('obsidian-test-mocks/obsidian');
    const files = Object.fromEntries(Array.from({ length: 60 }, (_value, index) => [`Tale ${String(index)}.md`, 'body']));
    app = AppMock.createConfigured__({ files: { ...files, 'Tale draft.md': '---\ndraft: true\n---\n' } }).asOriginalType__();
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker = { lastOpenFiles: [] };
    const modal = createModal();
    const rows = describeRows(modal.getSuggestions('tale'));
    expect(rows).toHaveLength(50);
    expect(rows.at(-1)).toBe(1);

    // Revealed ABOVE the notes it ranks under, or the same limit would cut it off.
    modal.selectSuggestion({ hiddenCount: 1 }, new MouseEvent('click'));
    expect(describeRows(modal.getSuggestions('tale'))[0]).toBe('Tale draft.md');
  });

  it('should list the hidden notes once the row is picked, and hide them again at the next opening', () => {
    const modal = createModal();
    const inputListener = vi.fn();
    modal.inputEl.addEventListener('input', inputListener);
    const closeSpy = vi.spyOn(modal, 'close');

    modal.selectSuggestion({ hiddenCount: 2 }, new MouseEvent('click'));

    expect(inputListener).toHaveBeenCalledOnce();
    expect(closeSpy).not.toHaveBeenCalled();
    expect(describeRows(modal.getSuggestions('harbour'))).toStrictEqual(['Stories/Harbour lights.md', 'Stories/Night/Night.md', 'Stories/Harbour.md']);
    expect(describeRows(modal.getSuggestions('[year:201')).slice(-2)).toStrictEqual(['Stories/Harbour lights.md', 'Stories/Harbour.md']);

    modal.onOpen();
    expect(describeRows(modal.getSuggestions('harbour'))).toStrictEqual(['Stories/Harbour.md', 2]);
  });

  it('should list them on the key too', async () => {
    const { Scope: ScopeMock } = await import('obsidian-test-mocks/obsidian');
    const registerSpy = vi.spyOn(ScopeMock.prototype, 'register');
    const modal = createModal();
    const listener = ensureNonNullable(registerSpy.mock.calls.find(([modifiers, key]) => key === 'D' && modifiers?.join(',') === 'Mod'))[2];
    expect(listener(new KeyboardEvent('keydown'), castTo<KeymapContext>({}))).toBe(false);
    expect(describeRows(modal.getSuggestions('harbour'))).not.toContain(2);
  });

  it('should open nothing when the row reaches the choose handler', () => {
    createModal().onChooseSuggestion({ hiddenCount: 2 }, new MouseEvent('click'));
    expect(openFileMock).not.toHaveBeenCalled();
  });

  it('should say how many are hidden and how to show them, with no key on a phone', () => {
    const el = createDiv();
    createModal().renderSuggestion({ hiddenCount: 2 }, el);
    expect(el.querySelector('.suggestion-title')?.textContent).toBe('2 hidden by default filters');
    expect(el.querySelector('.suggestion-note')?.textContent).toMatch(/^Pick this row or press .*D to show them$/);

    vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(true);
    createModal().renderSuggestion({ hiddenCount: 2 }, el);
    expect(el.querySelector('.suggestion-note')?.textContent).toBe('Pick this row to show them');
  });
});

describe('the default filters that list last', () => {
  const LEASE_FILES: Record<string, string> = {
    'Leases/Lease.md': '---\nendDate: 2019-12-31\nkind: lease\n---\n',
    'Leases/Lease renewed.md': '---\nendDate: 2099-12-31\nkind: lease\n---\n',
    'Leases/Lease template.md': '---\nkind: lease\n---\n',
    'Old/Old.md': '---\naliases:\n  - Lease archive\nendDate: 2019-12-31\n---\n'
  };

  const ENDED = 'Leases/Lease.md';
  const RENEWED = 'Leases/Lease renewed.md';
  const TEMPLATE = 'Leases/Lease template.md';
  const ARCHIVE = 'Old/Old.md';

  async function useFiles(files: Record<string, string>): Promise<void> {
    const { App: AppMock } = await import('obsidian-test-mocks/obsidian');
    app = AppMock.createConfigured__({ files }).asOriginalType__();
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker = { lastOpenFiles: [] };
  }

  beforeEach(async () => {
    await useFiles(LEASE_FILES);
    settings.listLastFilters = ['-[endDate < today]'];
  });

  it('should list the notes whose date has passed below all the others, with no row for them', () => {
    // Without the filter the ended lease is first: its name is the query.
    expect(rowsFor('lease')).toStrictEqual([RENEWED, TEMPLATE, ENDED, ARCHIVE]);
    settings.listLastFilters = [];
    expect(rowsFor('lease')[0]).toBe(ENDED);
  });

  it('should list them last for a query by another property', () => {
    expect(rowsFor('[kind:lease]')).toStrictEqual([RENEWED, TEMPLATE, ENDED]);
    expect(rowsFor('[kind:lease] lease')).toStrictEqual([RENEWED, TEMPLATE, ENDED]);
  });

  it('should list them last among the recently opened', () => {
    castTo<RecentFileTrackerMock>(app).workspace.recentFileTracker.lastOpenFiles = [ENDED, TEMPLATE, RENEWED];
    expect(rowsFor('')).toStrictEqual([TEMPLATE, RENEWED, ENDED]);
  });

  it('should leave them in their place for a query that names the property', () => {
    expect(rowsFor('[endDate] lease')[0]).toBe(ENDED);
  });

  it('should keep them last however much they are used, the used one first among them', () => {
    usageLevels = new Map([[ARCHIVE, 5], [TEMPLATE, 1]]);
    // Half a word, so that no note's name is typed in full.
    expect(rowsFor('leas')).toStrictEqual([TEMPLATE, RENEWED, ARCHIVE, ENDED]);
  });

  it('should not let one of them take the place of the only note with the typed name', async () => {
    await useFiles({
      'Lease agenda.md': 'body',
      'Now/Lease.md': '---\nendDate: 2099-12-31\n---\n',
      'Then/Lease.md': '---\nendDate: 2019-12-31\n---\n'
    });
    usageLevels = new Map([['Lease agenda.md', 5]]);
    expect(rowsFor('lease')).toStrictEqual(['Now/Lease.md', 'Lease agenda.md', 'Then/Lease.md']);
  });

  it('should hide a note that fails a filter of both kinds, and list it first once asked for', () => {
    settings.defaultFilters = ['-[endDate:2019]'];
    const modal = createModal();
    expect(describeRows(modal.getSuggestions('lease'))).toStrictEqual([RENEWED, TEMPLATE, 2]);
    modal.selectSuggestion({ hiddenCount: 2 }, new MouseEvent('click'));
    expect(describeRows(modal.getSuggestions('lease')).slice(-2)).toStrictEqual([RENEWED, TEMPLATE]);
  });

  it('should keep the values offered for a term above every note', () => {
    expect(rowsFor('[kind:lea')).toStrictEqual(['[kind:"lease"] ', RENEWED, TEMPLATE, ENDED]);
  });

  it('should read the filters afresh at the next opening', () => {
    const modal = createModal();
    settings.listLastFilters = [];
    modal.onOpen();
    expect(describeRows(modal.getSuggestions('lease'))[0]).toBe(ENDED);
  });
});

describe('the algorithm settings', () => {
  it('should reject a non-contiguous segment under substring matching', () => {
    expect(openTargetsFor('Chrl')).toStrictEqual([]);
  });

  it('should accept it under fuzzy matching', () => {
    settings.segmentMatchMode = SegmentMatchMode.Fuzzy;
    expect(openTargetsFor('Chrl')).toContain('Alpha/Bravo/Charlie.md');
  });

  it('should keep the real-name match first under tiered ranking', () => {
    expect(openTargetsFor('Bravo')[0]).toBe('Alpha/Bravo/Bravo.md');
  });

  it('should order by match strength alone under link picker ranking', () => {
    settings.rankingMode = RankingMode.LinkPicker;
    expect(openTargetsFor('Bravo')).toContain('Alpha/Bravo/Bravo.md');
  });
});

function completionsFor(query: string): PropertyValueCompletion[] {
  return createModal().getSuggestions(query).filter((row): row is PropertyValueCompletion => 'completion' in row);
}

function createModal(): AliasQuickSwitcherModal {
  const labelIndex = new LabelIndex({
    app,
    folderNoteConfig: resolveFolderNoteConfig({ app }),
    titlePropertyNames
  });

  labelIndex.setTitlesReader((file) => titlesByPath.get(file.path) ?? []);
  labelIndex.setCommonAliasNamesReader((files) =>
    files.flatMap(({ path }) => {
      const names = commonAliasNamesByPath.get(path);
      return names ? { names, path } : [];
    })
  );

  if (linkTextsByPath.size > 0) {
    labelIndex.setLinkTextsReader((file) => linkTextsByPath.get(file.path) ?? []);
  }

  const modal = new AliasQuickSwitcherModal({
    app,
    labelIndex,
    openedPaths,
    settings: castTo<SwitcherSettings>(settings),
    usageLevels
  });
  modal.onOpen();
  return modal;
}

function describeRows(rows: readonly SwitcherRow[]): (number | string)[] {
  return rows.map((row) => {
    if ('hiddenCount' in row) {
      return row.hiddenCount;
    }

    return 'candidate' in row ? row.candidate.openTarget.path : row.completion;
  });
}

function flairLabelsOf(query: string): (null | string)[] {
  return [...renderFirst(query).querySelectorAll(':scope .suggestion-aux .suggestion-flair')]
    .map((flair) => flair.getAttribute('aria-label'));
}

function openTargetsFor(query: string): string[] {
  return suggestionsFor(query).map((suggestion) => suggestion.candidate.openTarget.path);
}

function renderFirst(query: string): HTMLElement {
  const modal = createModal();
  const suggestion = modal.getSuggestions(query)[0];
  const el = createDiv();
  modal.renderSuggestion(castTo<Suggestion>(suggestion), el);
  return el;
}

/**
 * Every row of a query: the path a pick opens, or the count of the hidden-notes row.
 *
 * @param query - The query.
 * @returns The rows.
 */
function rowsFor(query: string): (number | string)[] {
  return describeRows(createModal().getSuggestions(query));
}

function suggestionsFor(query: string): Suggestion[] {
  return createModal().getSuggestions(query).filter((row): row is Suggestion => 'candidate' in row);
}
