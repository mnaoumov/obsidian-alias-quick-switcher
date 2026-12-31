/**
 * @file
 *
 * The one term core Search does not have: a property compared with a day, as in `[endDate < today]` or
 * `[endDate >= 2026-01-31]`.
 *
 * The words and how they compare are those of `Advanced Exclude`'s `Exclude notes by property` setting: calendar days
 * in the local time zone, a list passes when any of its items does, and a value that is no date never passes. Keep the
 * two alike. Which property is meant follows this plugin's own rules instead: an unquoted name may be a part of one,
 * and a link counts by its name.
 */

import {
  getMandatoryNamedGroup,
  getOptionalNamedGroup
} from '@mnaoumov/typescript-lib/reg-exp';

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

const DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// A zone is `z`, or an offset in any ISO 8601 form: `+02:00`, `+0200` or `+02`.
const DATE_VALUE_REGEX = /^(?<Day>\d{4}-\d{2}-\d{2})(?:[t ](?<Time>\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?<Zone>z|(?<ZoneHours>[+-]\d{2})(?::?(?<ZoneMinutes>\d{2}))?)?)?$/i;

/**
 * Whether a property value is a date that passes a comparison.
 *
 * @param value - The value's text.
 * @param comparison - The comparison.
 * @returns `false` for a value that is no date, whatever the comparison.
 */
export function checkDateComparison(value: string, comparison: DateComparison): boolean {
  const valueDay = parseValueDay(value.trim());
  return valueDay !== null && DAY_COMPARATORS[comparison.operator](valueDay, comparison.day ?? toLocalDay(new Date()));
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

  if (!checkIsComparisonOperator(operator) || (operand !== TODAY && !(DAY_REGEX.test(operand) && checkIsRealDay(operand)))) {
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

function checkIsRealDay(day: string): boolean {
  const time = Date.parse(`${day}T00:00:00Z`);
  // A day past the end of its month, such as `2026-02-31`, rolls over into the next one.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day);
}

/**
 * Reads the calendar day out of a date or a date-time.
 *
 * @param value - The value's text.
 * @returns The day, or `null` when the value is neither. A date-time with a zone is moved to the local one; one without
 *   is local already, which is how Obsidian writes it.
 */
function parseValueDay(value: string): null | string {
  const match = DATE_VALUE_REGEX.exec(value);

  if (!match) {
    return null;
  }

  const day = getMandatoryNamedGroup(match, 'Day');

  if (!checkIsRealDay(day)) {
    return null;
  }

  const time = getOptionalNamedGroup(match, 'Time');

  if (time === null) {
    return day;
  }

  // `+02:00` is the one form of an offset that every engine reads. `Date` refuses a time or an offset that does not exist.
  const zoneHours = getOptionalNamedGroup(match, 'ZoneHours');
  const offset = zoneHours === null ? 'Z' : `${zoneHours}:${getOptionalNamedGroup(match, 'ZoneMinutes') ?? '00'}`;
  const date = new Date(`${day}T${time}${offset}`);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return getOptionalNamedGroup(match, 'Zone') === null ? day : toLocalDay(date);
}

/**
 * Writes a moment's calendar day in the local time zone, in ASCII digits whatever the locale.
 *
 * @param date - The moment.
 * @returns The `yyyy-MM-dd` day.
 */
function toLocalDay(date: Date): string {
  const YEAR_LENGTH = 4;
  const MONTH_OR_DAY_LENGTH = 2;
  return [
    String(date.getFullYear()).padStart(YEAR_LENGTH, '0'),
    String(date.getMonth() + 1).padStart(MONTH_OR_DAY_LENGTH, '0'),
    String(date.getDate()).padStart(MONTH_OR_DAY_LENGTH, '0')
  ].join('-');
}
