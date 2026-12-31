/**
 * @file
 *
 * The `Default filters` setting: property terms every query is held to without typing them, such as
 * `-[draft:true]`.
 *
 * A filter is written in the query syntax and means what it means there: the note must satisfy it to be listed. A
 * query that names one of a filter's properties turns that whole filter off for itself, so `[draft:true]` finds the
 * drafts a filter hides everywhere else.
 */

import type { TFile } from 'obsidian';

import type { PropertyFilterContext } from './property-filter.ts';
import type {
  PropertyQuery,
  TextPattern
} from './property-query-parser.ts';

import {
  checkIsSameProperty,
  checkPropertyQuery
} from './property-filter.ts';
import {
  parsePropertyQuery,
  TextPatternKind
} from './property-query-parser.ts';

/**
 * Answers whether a note is hidden by the filters that hold for one query.
 */
export type HiddenChecker = (file: TFile) => boolean;

interface DefaultFilter {
  readonly query: PropertyQuery;

  /**
   * The answers already given, so a note is tested once per filter rather than once per keystroke.
   */
  readonly verdicts: Map<TFile, boolean>;
}

interface DefaultFiltersConstructorParams {
  readonly context: PropertyFilterContext;

  /**
   * The setting's lines.
   */
  readonly filters: readonly string[];
}

/**
 * The parsed filters of one switcher session. Build a new one per session: the answers it remembers are not
 * invalidated when a note changes.
 */
export class DefaultFilters {
  private readonly context: PropertyFilterContext;
  private readonly filters: readonly DefaultFilter[];

  public constructor(params: DefaultFiltersConstructorParams) {
    this.context = params.context;
    this.filters = params.filters.map((filter) => ({ query: parsePropertyQuery(filter), verdicts: new Map<TFile, boolean>() }));
  }

  /**
   * Builds the check for one query.
   *
   * @param query - The query as parsed. Every filter that shares a property with it is off.
   * @returns The check.
   */
  public createHiddenChecker(query: PropertyQuery): HiddenChecker {
    const queryKeys = collectKeys(query);
    const activeFilters = this.filters.filter((filter) => collectKeys(filter.query).every((filterKey) => queryKeys.every((queryKey) => !checkIsSameProperty(filterKey, queryKey))));

    return (file) => activeFilters.some((filter) => !this.checkFilter(filter, file));
  }

  private checkFilter(filter: DefaultFilter, file: TFile): boolean {
    let verdict = filter.verdicts.get(file);

    if (verdict === undefined) {
      verdict = checkPropertyQuery({ context: this.context, file, query: filter.query });
      filter.verdicts.set(file, verdict);
    }

    return verdict;
  }
}

/**
 * Says how many notes the filters hide, for the row that offers to show them.
 *
 * @param hiddenCount - How many.
 * @returns The text.
 */
export function formatHiddenCount(hiddenCount: number): string {
  return `${String(hiddenCount)} hidden by default filters`;
}

/**
 * Tells the user which line of the setting is not a filter. Only property terms are: path text could never be
 * turned off by naming a property.
 *
 * @param filters - The setting's lines.
 * @returns The message, or `null` when every line is a filter.
 */
export function validateDefaultFilters(filters: readonly string[]): null | string {
  for (const filter of filters) {
    if (!filter.trim()) {
      continue;
    }

    const query = parsePropertyQuery(filter);
    const isOnlyTerms = query.groups.length > 0 && !query.pathQuery && query.excludedWords.length === 0;

    if (!isOnlyTerms || collectKeys(query).some((key) => key.kind !== TextPatternKind.Regex && !key.text)) {
      return `"${filter}" is not a property term such as -[draft:true]`;
    }
  }

  return null;
}

function collectKeys(query: PropertyQuery): TextPattern[] {
  return query.groups.flat().map((term) => term.key);
}
