/**
 * @file
 *
 * The two default filter settings: property terms every query is held to without typing them, such as
 * `-[draft:true]`. A note that fails one of `Default filters` is hidden, and one that fails one of `Default filters
 * that list last` is listed below all the others.
 *
 * A filter is written in the query syntax and means what it means there: the note must satisfy it. A query that names
 * one of a filter's properties turns that whole filter off for itself, so `[draft:true]` finds the drafts a filter hides
 * everywhere else.
 */

import type { TFile } from 'obsidian';

import type { PropertyFilterContext } from './property-filter.ts';
import type {
  PropertyQuery,
  PropertyTerm,
  TextPattern
} from './property-query-parser.ts';

import {
  checkIsNamedByQuery,
  checkPropertyQuery
} from './property-filter.ts';
import {
  parsePropertyQuery,
  TextPatternKind,
  ValueConditionKind
} from './property-query-parser.ts';

/**
 * Answers whether a note fails any of the filters that hold for one query.
 */
export type FilterFailureChecker = (file: TFile) => boolean;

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
 * A comparison written as a value, `[endDate:< today]`, which looks for that text.
 */
const COMPARISON_AFTER_COLON_REGEX = /:\s*[<>]=?\s*(?:today|\d{4}-\d{2}-\d{2})\s*(?:\]|$)/i;

/**
 * The parsed filters of one of the two settings, for one switcher session. Build a new one per session: the answers it remembers are not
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
  public createFailureChecker(query: PropertyQuery): FilterFailureChecker {
    const queryKeys = collectKeys(query);
    const activeFilters = this.filters.filter((filter) => collectKeys(filter.query).every((filterKey) => queryKeys.every((queryKey) => !checkIsNamedByQuery(filterKey, queryKey))));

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
 * Tells the user which line of a setting is not a filter, or compares no dates although it reads as if it did. Only
 * property terms are filters: path text could never be turned off by naming a property.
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

    if (query.groups.flat().some((term) => checkIsFailedComparison(term)) || COMPARISON_AFTER_COLON_REGEX.test(filter)) {
      return `"${filter}" compares no dates. Write a date comparison as -[endDate < today] or -[endDate < 2026-01-31]`;
    }
  }

  return null;
}

/**
 * Whether a term is a comparison that could not be read, such as `[endDate < tomorrow]`. It then looks for a property of
 * that name, which nobody means, and would filter nothing without a word. A property really named so can be quoted.
 *
 * @param term - The term.
 * @returns Whether it is one.
 */
function checkIsFailedComparison(term: PropertyTerm): boolean {
  return term.key.kind === TextPatternKind.Word && term.value.kind === ValueConditionKind.Exists && /[<>=]/.test(term.key.text);
}

function collectKeys(query: PropertyQuery): TextPattern[] {
  return query.groups.flat().map((term) => term.key);
}
