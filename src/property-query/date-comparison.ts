/**
 * @file
 *
 * The one term core Search does not have: a property compared with a day, as in `[endDate < today]` or
 * `[endDate >= 2026-01-31]`.
 *
 * The words and how they compare are those of `Advanced Exclude`'s `Exclude notes by property` setting: calendar days
 * in the local time zone, a list passes when any of its items does, and a value that is no date never passes. Keep the
 * two alike; how a date is read is shared already, in `@mnaoumov/typescript-lib/calendar-day`. Which property is meant
 * follows this plugin's own rules instead: an unquoted name may be a part of one, and a link counts by its name.
 */

import {
  isCalendarDay,
  parseCalendarDay,
  toLocalCalendarDay
} from '@mnaoumov/typescript-lib/calendar-day';
import { getMandatoryNamedGroup } from '@mnaoumov/typescript-lib/reg-exp';

/**
 * A day to compare a property with, and how.
 */
export interface DateComparison {
  /**
   * The `yyyy-MM-dd` day, or `null` for `today`, which is read anew on every check.
   */
  readonly day: null | string;

  readonly operator: ComparisonOperator;
}

/**
 * A term's text split into the property's name and the comparison.
 */
export interface ParsedDateComparison {
  readonly comparison: DateComparison;

  /**
   * The name as typed: bare, quoted or a `/regex/`.
   */
  readonly keySource: string;
}

type ComparisonOperator = '<' | '<=' | '>' | '>=';

type DayComparator = (valueDay: string, day: string) => boolean;

const TODAY = 'today';

// Days written as `yyyy-MM-dd` sort as text in date order.
const DAY_COMPARATORS: Record<ComparisonOperator, DayComparator> = {
  '<': (valueDay, day) => valueDay < day,
  '<=': (valueDay, day) => valueDay <= day,
  '>': (valueDay, day) => valueDay > day,
  '>=': (valueDay, day) => valueDay >= day
};

/**
 * The name comes first: a closed quote, a `/regex/`, or bare text with no comparison character in it, so
 * `"endDate < today"` stays the name it is quoted as.
 */
const COMPARISON_REGEX = /^(?<Key>"(?:\\.|[^"\\])*"\s*|\/.+\/[a-z]*\s*|[^"<>=][^<>=]*)(?<Operator>[<>=]+)(?<Operand>[^<>=]*)$/i;

/**
 * Whether a property value is a date that passes a comparison.
 *
 * @param value - The value's text.
 * @param comparison - The comparison.
 * @returns `false` for a value that is no date, whatever the comparison.
 */
export function checkDateComparison(value: string, comparison: DateComparison): boolean {
  const valueDay = parseCalendarDay(value.trim());
  return valueDay !== null && DAY_COMPARATORS[comparison.operator](valueDay, comparison.day ?? toLocalCalendarDay(new Date()));
}

/**
 * Reads the text between a term's brackets as a date comparison.
 *
 * @param source - The text.
 * @returns The name and the comparison, or `null` when the text is anything else, such as one whose date does not exist.
 */
export function parseDateComparison(source: string): null | ParsedDateComparison {
  const match = COMPARISON_REGEX.exec(source.trim());

  if (!match) {
    return null;
  }

  const operator = getMandatoryNamedGroup(match, 'Operator');
  const operand = getMandatoryNamedGroup(match, 'Operand').trim().toLowerCase();

  if (!checkIsComparisonOperator(operator) || (operand !== TODAY && !isCalendarDay(operand))) {
    return null;
  }

  return {
    comparison: { day: operand === TODAY ? null : operand, operator },
    keySource: getMandatoryNamedGroup(match, 'Key').trim()
  };
}

function checkIsComparisonOperator(operator: string): operator is ComparisonOperator {
  return Object.hasOwn(DAY_COMPARATORS, operator);
}
