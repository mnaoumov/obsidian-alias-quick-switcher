import type {
  FrontMatterCache,
  TFile
} from 'obsidian';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PropertyFilterContext } from './property-filter.ts';

import {
  DefaultFilters,
  formatHiddenCount,
  validateDefaultFilters
} from './default-filters.ts';
import { parsePropertyQuery } from './property-query-parser.ts';

const FRONTMATTER: Record<string, FrontMatterCache> = {
  'Archived.md': { status: 'archived' },
  'Draft.md': { draft: true },
  'Final.md': { draft: false },
  'Plain.md': {}
};

const context: PropertyFilterContext = {
  getFrontmatter: (file) => FRONTMATTER[file.path] ?? null,
  getLinkTargetNames: () => []
};

const FILES = Object.keys(FRONTMATTER).map((path) => castTo<TFile>({ path }));

describe('DefaultFilters', () => {
  it('should hide nothing with no filters', () => {
    expect(hiddenFor([], '')).toStrictEqual([]);
  });

  it('should hide every note that fails any of the filters', () => {
    expect(hiddenFor(['-[draft:true]', '-[status:archived]'], 'story')).toStrictEqual(['Archived.md', 'Draft.md']);
  });

  it('should hide nothing for a blank line', () => {
    expect(hiddenFor(['', ' '], '')).toStrictEqual([]);
  });

  it.each([
    '[draft:true]',
    '[draftOf:x]',
    '[draft]',
    '[DRAFT:false]',
    '["draft":true]',
    '-[draft:false]',
    '[/^dra/:true]',
    '[status:archived] OR [draft:true]'
  ])('should turn the filter off for %s, which names its property', (query) => {
    expect(hiddenFor(['-[draft:true]'], query)).toStrictEqual([]);
  });

  it.each([
    'draft',
    '-draft',
    '[',
    '[dra',
    '[/^status/:x]'
  ])('should keep the filter for %s, which does not', (query) => {
    expect(hiddenFor(['-[draft:true]'], query)).toStrictEqual(['Draft.md']);
  });

  it('should keep the filters whose property the query does not name', () => {
    expect(hiddenFor(['-[draft:true]', '-[status:archived]'], '[draft:true]')).toStrictEqual(['Archived.md']);
  });

  it('should turn a filter with a quoted name off for that property alone', () => {
    expect(hiddenFor(['-["draft":true]'], '[draftOf:x]')).toStrictEqual(['Draft.md']);
    expect(hiddenFor(['-["draft":true]'], '[draft]')).toStrictEqual([]);
  });

  it('should turn off a filter that names its property by a regular expression', () => {
    const filter = '-[/^dra/:true]';
    expect(hiddenFor([filter], '[status]')).toStrictEqual(['Draft.md']);
    expect(hiddenFor([filter], '[draft]')).toStrictEqual([]);
    expect(hiddenFor([filter], '[/^dra/]')).toStrictEqual([]);
    expect(hiddenFor([filter], '[/^dr/]')).toStrictEqual(['Draft.md']);
  });

  it.each([
    ['[endDate]', []],
    ['[endDate > 2026-01-01]', []],
    ['[draft]', ['Ended.md']]
  ])('should hold a date comparison to a query, except one that names its property: %s', (query, expected) => {
    const checkFails = new DefaultFilters({
      context: { ...context, getFrontmatter: (file): FrontMatterCache => ({ endDate: file.path === 'Ended.md' ? '2019-12-31' : '2099-12-31' }) },
      filters: ['-[endDate < today]']
    }).createFailureChecker(parsePropertyQuery(query));
    expect(['Ended.md', 'Running.md'].filter((path) => checkFails(castTo<TFile>({ path })))).toStrictEqual(expected);
  });

  it('should test a note once per filter, however many queries ask', () => {
    const getFrontmatter = vi.fn(context.getFrontmatter);
    const defaultFilters = new DefaultFilters({ context: { ...context, getFrontmatter }, filters: ['-[draft:true]'] });

    for (const query of ['s', 'st']) {
      const checkIsHidden = defaultFilters.createFailureChecker(parsePropertyQuery(query));
      expect(FILES.filter((file) => checkIsHidden(file)).map((file) => file.path)).toStrictEqual(['Draft.md']);
    }

    expect(getFrontmatter).toHaveBeenCalledTimes(FILES.length);
  });
});

describe('formatHiddenCount', () => {
  it('should name the count and the reason', () => {
    expect(formatHiddenCount(3)).toBe('3 hidden by default filters');
  });
});

describe('validateDefaultFilters', () => {
  it.each([
    [[]],
    [['']],
    [['-[draft:true]', '[type:story] OR [type:poem]', '[/^dra/:true]']],
    [['-[endDate < today]', '-["end date" >= 2026-01-31]', '-[/(?<=end)Date/:x]']],
    [['-["endDate < today"]', '-[endDate:"< today"]', '-[status:<none>]']]
  ])('should accept %j', (filters) => {
    expect(validateDefaultFilters(filters)).toBeNull();
  });

  it.each([
    'draft: true',
    '-draft',
    '[draft:true] Stories',
    '[draft:true] -archive',
    '[]',
    '[:true]'
  ])('should reject %s and name it', (filter) => {
    expect(validateDefaultFilters(['-[draft:true]', filter])).toBe(`"${filter}" is not a property term such as -[draft:true]`);
  });

  it.each([
    '-[endDate < tomorrow]',
    '-[endDate < 2026-02-31]',
    '-[endDate = today]',
    '-["end date" < tomorrow]',
    '-["endDate"= today]',
    '-[/Date$/ < tomorrow]',
    '-[endDate:<today]',
    '-[endDate: >= 2026-01-31]',
    '-[endDate:< today'
  ])('should say that %s compares no dates', (filter) => {
    expect(validateDefaultFilters([filter])).toBe(`"${filter}" compares no dates. Write a date comparison as -[endDate < today] or -[endDate < 2026-01-31]`);
  });
});

function hiddenFor(filters: string[], query: string): string[] {
  const checkIsHidden = new DefaultFilters({ context, filters }).createFailureChecker(parsePropertyQuery(query));
  return FILES.filter((file) => checkIsHidden(file)).map((file) => file.path);
}
