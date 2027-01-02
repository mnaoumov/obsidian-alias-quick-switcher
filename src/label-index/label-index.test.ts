import type { FolderNoteConfig } from '@mnaoumov/obsidian-lib/folder-note';
import type {
  App as AppOriginal,
  TFile,
  TFolder
} from 'obsidian';

import { FolderNoteLocation } from '@mnaoumov/obsidian-lib/folder-note';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

import type { Label } from '../matching/segment-matcher.ts';

import {
  ALIAS_LABEL_SOURCE,
  COMMON_ALIAS_LABEL_SOURCE,
  LabelSourceKind,
  LINK_TEXT_LABEL_SOURCE,
  REAL_NAME_LABEL_SOURCE,
  TITLE_LABEL_SOURCE
} from '../matching/segment-matcher.ts';
import { LabelIndex } from './label-index.ts';

const VAULT_FILES: Record<string, string> = {
  'Alpha/Bravo/Bravo.md': '---\naliases:\n  - Delta\n---\n',
  'Alpha/Bravo/Charlie.md': '---\naliases:\n  - Echo\ntitle: Foxtrot\n---\n',
  'Alpha/Bravo/Golf.md': 'no frontmatter at all',
  'Alpha/Hotel/India.md': 'a folder with no folder note',
  'Self Aliased.md': '---\naliases:\n  - Self Aliased\n  - SELF ALIASED\n  - Juliett\n---\n'
};

let app: AppOriginal;
let appMock: App;
let labelIndex: LabelIndex;
let resolveNameCallCount: number;

beforeEach(() => {
  appMock = App.createConfigured__({ files: VAULT_FILES });
  app = appMock.asOriginalType__();
  resolveNameCallCount = 0;
  labelIndex = new LabelIndex({ app, folderNoteConfig: buildCountingConfig(), titlePropertyNames: [] });
});

describe('setLinkTextsReader', () => {
  it('should add link texts after the other names, dropping one that repeats a name already there', () => {
    labelIndex.setLinkTextsReader((target) => target.path === 'Alpha/Bravo/Charlie.md' ? ['echo', 'Kilo'] : null);
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toStrictEqual([
      realNameLabel('Charlie'),
      aliasLabel('Echo'),
      { source: LINK_TEXT_LABEL_SOURCE, text: 'Kilo' }
    ]);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf')]);
  });

  it('should keep its memoized answers when handed the same reader again, and drop them for a new one', () => {
    function reader(): string[] {
      return ['Kilo'];
    }

    labelIndex.setLinkTextsReader(reader);
    const labels = labelsOfFile('Alpha/Bravo/Golf.md');

    labelIndex.setLinkTextsReader(reader);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toBe(labels);

    labelIndex.setLinkTextsReader(null);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf')]);
  });
});

describe('setTitlesReader', () => {
  it('should add the titles no listed property gave, after the ones it did and before the link texts', () => {
    labelIndex.setTitlePropertyNames(['title']);
    labelIndex.setLinkTextsReader(() => ['romeo quebec', 'Kilo']);
    labelIndex.setTitlesReader((target) => target.path === 'Alpha/Bravo/Charlie.md' ? ['Foxtrot', 'Romeo Quebec'] : []);
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toStrictEqual([
      realNameLabel('Charlie'),
      aliasLabel('Echo'),
      propertyLabel('title', 'Foxtrot'),
      { source: TITLE_LABEL_SOURCE, text: 'Romeo Quebec' },
      { source: LINK_TEXT_LABEL_SOURCE, text: 'Kilo' }
    ]);
  });

  it('should name a folder by the titles of its folder note, and read them again for a new reader', () => {
    labelIndex.setTitlesReader(() => ['Romeo Quebec']);
    expect(labelsOfFolder('Alpha/Bravo').map((label) => label.text)).toStrictEqual(['Bravo', 'Delta', 'Romeo Quebec']);

    labelIndex.setTitlesReader(null);
    expect(labelsOfFolder('Alpha/Bravo').map((label) => label.text)).toStrictEqual(['Bravo', 'Delta']);
  });

  it.each([
    ['title', { title: 'Romeo Quebec\n' }, 'Romeo Quebec'],
    ['title', { title: 2026 }, '2026'],
    ['names.full', { names: { full: 'Romeo Quebec' } }, 'Romeo Quebec'],
    ['names.full', { 'names': { full: 'Kilo' }, 'names.full': 'Romeo Quebec' }, 'Romeo Quebec']
  ])('should keep the key of %s for a title the provider reads out of %o', (propertyName, frontmatter, title) => {
    appMock.metadataCache.cache__.set('Alpha/Bravo/Golf.md', { frontmatter });
    labelIndex.setTitlePropertyNames([propertyName]);
    labelIndex.setTitlesReader(() => [title]);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf'), propertyLabel(propertyName, title)]);
  });

  it('should read no title out of a path that steps into a list or a scalar', () => {
    appMock.metadataCache.cache__.set('Alpha/Bravo/Golf.md', { frontmatter: { names: ['Kilo'], title: 'Lima' } });
    labelIndex.setTitlePropertyNames(['names.full', 'title.full', 'missing.full']);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf')]);
  });

  it('should read a file once per reader set, keeping its answer while its titles are the same', () => {
    let titles = ['Romeo Quebec'];
    let readCount = 0;

    function reader(): string[] {
      readCount++;
      return [...titles];
    }

    labelIndex.setTitlesReader(reader);
    const labels = labelsOfFile('Alpha/Bravo/Golf.md');
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toBe(labels);
    expect(readCount).toBe(1);

    labelIndex.setTitlesReader(reader);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toBe(labels);
    expect(readCount).toBe(2);

    // What reversing a name pattern in the provider's settings does: no event about the note says so.
    titles = ['Quebec Romeo'];
    labelIndex.setTitlesReader(reader);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf'), { source: TITLE_LABEL_SOURCE, text: 'Quebec Romeo' }]);
  });
});

describe('recheckTitles', () => {
  it('should read each title again, and build the labels of a file again only when its titles changed', () => {
    let title = 'Romeo Quebec';
    labelIndex.setTitlesReader((target) => [target.path === 'Alpha/Bravo/Golf.md' ? 'Kilo' : title]);
    const unchangedLabels = labelsOfFile('Alpha/Bravo/Golf.md');
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toContainEqual({ source: TITLE_LABEL_SOURCE, text: 'Romeo Quebec' });

    title = 'Quebec Romeo';
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toContainEqual({ source: TITLE_LABEL_SOURCE, text: 'Romeo Quebec' });

    labelIndex.recheckTitles();

    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toContainEqual({ source: TITLE_LABEL_SOURCE, text: 'Quebec Romeo' });
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toBe(unchangedLabels);
  });
});

describe('getCommonAliasLabels', () => {
  it('should answer nothing while there is nowhere to read them from', () => {
    expect(labelIndex.getCommonAliasLabels(app.vault.getFiles()).size).toBe(0);
  });

  it('should ask for all files at once, and keep the guesses out of what the file is called', () => {
    const askedPaths: string[][] = [];
    labelIndex.setCommonAliasNamesReader((files) => {
      askedPaths.push(files.map(({ path }) => path));
      return [{ names: ['Nell Kovalenko', 'Helen Kovalenko'], path: 'Alpha/Bravo/Golf.md' }];
    });

    const files = app.vault.getFiles();
    const labelsByPath = labelIndex.getCommonAliasLabels(files);

    expect(askedPaths).toStrictEqual([files.map(({ path }) => path)]);
    expect([...labelsByPath]).toStrictEqual([
      ['Alpha/Bravo/Golf.md', [
        { source: COMMON_ALIAS_LABEL_SOURCE, text: 'Nell Kovalenko' },
        { source: COMMON_ALIAS_LABEL_SOURCE, text: 'Helen Kovalenko' }
      ]]
    ]);
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf')]);
  });
});

describe('getFileLabels', () => {
  it('should name a file by its basename first, then its aliases', () => {
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toStrictEqual([
      realNameLabel('Charlie'),
      aliasLabel('Echo')
    ]);
  });

  it('should name a file with no frontmatter by its basename alone', () => {
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf')]);
  });

  it('should drop an alias that repeats the basename, in any casing', () => {
    expect(labelsOfFile('Self Aliased.md')).toStrictEqual([
      realNameLabel('Self Aliased'),
      aliasLabel('Juliett')
    ]);
  });
});

describe('getFolderLabels', () => {
  it('should name a folder by its own name, then the aliases on its folder note', () => {
    expect(labelsOfFolder('Alpha/Bravo')).toStrictEqual([
      realNameLabel('Bravo'),
      aliasLabel('Delta')
    ]);
  });

  it('should name a folder with no folder note by its own name alone', () => {
    expect(labelsOfFolder('Alpha/Hotel')).toStrictEqual([realNameLabel('Hotel')]);
  });

  it('should not create a folder note for a folder that has none', () => {
    labelsOfFolder('Alpha/Hotel');
    expect(app.vault.getFileByPath('Alpha/Hotel/Hotel.md')).toBeNull();
  });
});

describe('the title properties', () => {
  it('should be ignored while the list is empty, even when the property is present', () => {
    expect(labelsOfFile('Alpha/Bravo/Charlie.md').map((label) => label.text)).not.toContain('Foxtrot');
  });

  it('should add the property value as a label once it is named', () => {
    labelIndex.setTitlePropertyNames(['title']);
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toStrictEqual([
      realNameLabel('Charlie'),
      aliasLabel('Echo'),
      propertyLabel('title', 'Foxtrot')
    ]);
  });

  /*
   * The whole reason the source is carried rather than a boolean: the row's flair names the frontmatter key
   * the label came from, and marking a `title` as an `Alias` tells the user something untrue about their
   * own vault. Ranking and the row shape read `checkIsAliasLike` instead, so neither can tell the two apart.
   */
  it('should stamp an alias and a property value with different sources', () => {
    labelIndex.setTitlePropertyNames(['title']);
    expect(labelsOfFile('Alpha/Bravo/Charlie.md').map((label) => label.source)).toStrictEqual([
      { kind: LabelSourceKind.RealName },
      { kind: LabelSourceKind.Alias },
      { kind: LabelSourceKind.Property, propertyName: 'title' }
    ]);
  });

  it('should accept a list of values as well as a single one', () => {
    app.vault.getFileByPath('Alpha/Bravo/Golf.md');
    labelIndex.setTitlePropertyNames(['nicknames']);
    appMock.metadataCache.cache__.set('Alpha/Bravo/Golf.md', { frontmatter: { nicknames: ['Kilo', 'Lima', 7, ''] } });
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([
      realNameLabel('Golf'),
      propertyLabel('nicknames', 'Kilo'),
      propertyLabel('nicknames', 'Lima'),
      propertyLabel('nicknames', '7')
    ]);
  });

  it('should read every listed property, in list order, each stamped with its own key', () => {
    labelIndex.setTitlePropertyNames(['nicknames', 'title']);
    appMock.metadataCache.cache__.set('Alpha/Bravo/Golf.md', { frontmatter: { nicknames: 'Kilo', title: 'Lima' } });
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([
      realNameLabel('Golf'),
      propertyLabel('nicknames', 'Kilo'),
      propertyLabel('title', 'Lima')
    ]);
  });

  it('should drop a value one property repeats from another, keeping the key it came from first', () => {
    labelIndex.setTitlePropertyNames(['nicknames', 'title']);
    appMock.metadataCache.cache__.set('Alpha/Bravo/Golf.md', { frontmatter: { nicknames: 'Kilo', title: 'KILO' } });
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([
      realNameLabel('Golf'),
      propertyLabel('nicknames', 'Kilo')
    ]);
  });

  it('should forget every memoized answer when it changes, and nothing when it does not', () => {
    labelsOfFolder('Alpha/Bravo');
    const callCountAfterFirstAnswer = resolveNameCallCount;

    labelIndex.setTitlePropertyNames([]);
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(callCountAfterFirstAnswer);

    labelIndex.setTitlePropertyNames(['title']);
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(callCountAfterFirstAnswer + 1);

    // A fresh array with the same contents, which is what every switcher open hands over: the list is re-read
    // from the other plugin each time, and must not throw the index away when nothing in it changed.
    labelIndex.setTitlePropertyNames(['title']);
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(callCountAfterFirstAnswer + 1);
  });
});

/*
 * The measurement this whole class exists for: 18,763 folders in the vault the plugin was designed
 * against, so resolving folder notes per candidate per keystroke would be 18,763 resolutions on every
 * key press. `resolveName` is called exactly once per `resolveFolderNote`, so counting it counts the
 * resolutions — with no mocking of `@mnaoumov/obsidian-lib`, whose real code is what runs here.
 */
describe('the per-keystroke invariant', () => {
  it('should resolve a folder note once per folder, no matter how often the folder is asked about', () => {
    for (let keystroke = 0; keystroke < 50; keystroke++) {
      labelsOfFolder('Alpha/Bravo');
      labelsOfFolder('Alpha/Hotel');
    }

    expect(resolveNameCallCount).toBe(2);
  });

  it('should resolve again only for the folder whose subtree changed', () => {
    labelsOfFolder('Alpha/Bravo');
    labelsOfFolder('Alpha/Hotel');
    labelIndex.invalidate('Alpha/Bravo/Bravo.md');
    labelsOfFolder('Alpha/Bravo');
    labelsOfFolder('Alpha/Hotel');

    expect(resolveNameCallCount).toBe(3);
  });
});

describe('invalidate', () => {
  it('should forget the file, so a changed alias is picked up', () => {
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([realNameLabel('Golf')]);
    appMock.metadataCache.cache__.set('Alpha/Bravo/Golf.md', { frontmatter: { aliases: ['Mike'] } });
    labelIndex.invalidate('Alpha/Bravo/Golf.md');
    expect(labelsOfFile('Alpha/Bravo/Golf.md')).toStrictEqual([
      realNameLabel('Golf'),
      aliasLabel('Mike')
    ]);
  });

  it('should forget the folder the file sits in, since the file may be its folder note', () => {
    labelsOfFolder('Alpha/Bravo');
    labelIndex.invalidate('Alpha/Bravo/Bravo.md');
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(2);
  });

  it('should forget the sibling folder a note may be the parent-folder-style note of', () => {
    labelsOfFolder('Alpha/Bravo');
    labelIndex.invalidate('Alpha/Bravo.md');
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(2);
  });

  it('should forget a folder named without any extension', () => {
    labelsOfFolder('Alpha/Bravo');
    labelIndex.invalidate('Alpha/Bravo');
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(2);
  });
});

describe('invalidateSubtree', () => {
  it('should forget every descendant, so a renamed folder cannot leave stale labels behind', () => {
    labelsOfFile('Alpha/Bravo/Charlie.md');
    labelsOfFolder('Alpha/Bravo');
    labelIndex.invalidateSubtree('Alpha');

    appMock.metadataCache.cache__.set('Alpha/Bravo/Charlie.md', { frontmatter: { aliases: ['November'] } });
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toStrictEqual([
      realNameLabel('Charlie'),
      aliasLabel('November')
    ]);

    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(2);
  });

  it('should leave a sibling whose path merely starts with the same characters alone', () => {
    labelsOfFolder('Alpha/Bravo');
    labelIndex.invalidateSubtree('Alph');
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(1);
  });
});

describe('the folder-note setup', () => {
  it('should forget every folder answer when a freshly-resolved setup arrives', () => {
    labelsOfFolder('Alpha/Bravo');
    labelIndex.setFolderNoteConfig(buildCountingConfig());
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(2);
  });

  it('should keep file answers, which the setup cannot change', () => {
    labelsOfFile('Alpha/Bravo/Charlie.md');
    labelIndex.setFolderNoteConfig(buildCountingConfig());
    expect(labelsOfFile('Alpha/Bravo/Charlie.md')).toStrictEqual([
      realNameLabel('Charlie'),
      aliasLabel('Echo')
    ]);
  });

  it('should answer with no folder note when the setup says the vault has none', () => {
    labelIndex.setFolderNoteConfig({
      extensions: ['md'],
      isHidden: false,
      location: FolderNoteLocation.None,
      resolveName: (targetFolder: TFolder): string => targetFolder.name
    });
    expect(labelsOfFolder('Alpha/Bravo')).toStrictEqual([realNameLabel('Bravo')]);
  });
});

describe('resolveFolderNote', () => {
  it('should find the folder note with the setup the index already holds', () => {
    expect(labelIndex.resolveFolderNote(folder('Alpha/Bravo'))?.path).toBe('Alpha/Bravo/Bravo.md');
  });

  it('should answer nothing for a folder that has none', () => {
    expect(labelIndex.resolveFolderNote(folder('Alpha/Hotel'))).toBeNull();
  });
});

describe('clear', () => {
  it('should forget both files and folders', () => {
    labelsOfFile('Alpha/Bravo/Charlie.md');
    labelsOfFolder('Alpha/Bravo');
    labelIndex.clear();
    labelsOfFolder('Alpha/Bravo');
    expect(resolveNameCallCount).toBe(2);
  });
});

function aliasLabel(text: string): Label {
  return { source: ALIAS_LABEL_SOURCE, text };
}

function buildCountingConfig(): FolderNoteConfig {
  return {
    extensions: ['md'],
    isHidden: false,
    location: FolderNoteLocation.InsideFolder,
    resolveName: (targetFolder: TFolder): string => {
      resolveNameCallCount++;
      return targetFolder.name;
    }
  };
}

function file(path: string): TFile {
  return ensureNonNullable(app.vault.getFileByPath(path), `Missing fixture file ${path}`);
}

function folder(path: string): TFolder {
  return ensureNonNullable(app.vault.getFolderByPath(path), `Missing fixture folder ${path}`);
}

function labelsOfFile(path: string): readonly Label[] {
  return labelIndex.getFileLabels(file(path));
}

function labelsOfFolder(path: string): readonly Label[] {
  return labelIndex.getFolderLabels(folder(path));
}

function propertyLabel(propertyName: string, text: string): Label {
  return { source: { kind: LabelSourceKind.Property, propertyName }, text };
}

function realNameLabel(text: string): Label {
  return { source: REAL_NAME_LABEL_SOURCE, text };
}
