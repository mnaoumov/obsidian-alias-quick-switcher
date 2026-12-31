import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { DateComparison } from './date-comparison.ts';

import {
  checkDateComparison,
  parseDateComparison
} from './date-comparison.ts';

const NEW_YEAR_EVE: DateComparison = { day: '2026-12-31', operator: '<' };

describe('parseDateComparison', () => {
  it.each([
    ['endDate < today', 'endDate', '<', null],
    ['endDate<today', 'endDate', '<', null],
    ['  endDate  <=  Today  ', 'endDate', '<=', null],
    ['end date > 2026-01-31', 'end date', '>', '2026-01-31'],
    ['endDate >= 2028-02-29', 'endDate', '>=', '2028-02-29'],
    ['"end < date" < today', '"end < date"', '<', null],
    [String.raw`"say \"hi\"" < today`, String.raw`"say \"hi\""`, '<', null],
    ['/date$/ < today', '/date$/', '<', null],
    ['/^(?<Kind>end|due)/i > today', '/^(?<Kind>end|due)/i', '>', null]
  ])('should read %s', (source, keySource, operator, day) => {
    expect(parseDateComparison(source)).toStrictEqual({ comparison: { day, operator }, keySource });
  });

  it.each([
    '',
    'endDate',
    '< today',
    'endDate <',
    'endDate < to',
    'endDate < tomorrow',
    'endDate = today',
    'endDate << today',
    'endDate => today',
    'endDate < 2026-02-31',
    'endDate < 2026-13-01',
    'endDate < 2026-01-31 10:00',
    'start < endDate < today',
    // A name in quotes is a name, whatever it reads like, and while the quote is still open too.
    '"endDate < today"',
    '"endDate < today'
  ])('should read no comparison in %s', (source) => {
    expect(parseDateComparison(source)).toBeNull();
  });
});

describe('checkDateComparison', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Local time, late in the evening, when the day in UTC may already be another one.
    vi.setSystemTime(new Date(2026, 5, 15, 23, 30));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(
    [
      ['<', true, false, false],
      ['<=', true, true, false],
      ['>', false, false, true],
      ['>=', false, true, true]
    ] as const
  )('should compare with today by %s', (operator, isYesterdayPassing, isTodayPassing, isTomorrowPassing) => {
    const comparison: DateComparison = { day: null, operator };
    expect(['2026-06-14', '2026-06-15', '2026-06-16'].map((value) => checkDateComparison(value, comparison))).toStrictEqual([
      isYesterdayPassing,
      isTodayPassing,
      isTomorrowPassing
    ]);
  });

  it('should compare with a fixed day', () => {
    expect(checkDateComparison('2026-12-30', NEW_YEAR_EVE)).toBe(true);
    expect(checkDateComparison('2026-12-31', NEW_YEAR_EVE)).toBe(false);
  });

  it('should compare the day of a date-time, whatever its time', () => {
    expect(checkDateComparison(' 2026-06-15T00:00 ', { day: null, operator: '<' })).toBe(false);
    expect(checkDateComparison('2026-06-14 23:59:59.5', { day: null, operator: '<' })).toBe(true);
  });

  it.each([
    '2026-06-16T01:00:00+14:00',
    '2026-06-16T01:00+1400',
    '2026-06-16T01:00+14',
    '2026-06-15T11:00:00Z'
  ])('should move %s to the local day', (value) => {
    // Every one of these is 11:00 UTC on the 15th, which is the 15th in every zone from UTC-11 to UTC+12.
    expect(checkDateComparison(value, { day: '2026-06-15', operator: '<=' })).toBe(true);
    expect(checkDateComparison(value, { day: '2026-06-15', operator: '>=' })).toBe(true);
  });

  it.each([
    '',
    'next week',
    '2026',
    '42',
    '2026-02-31',
    '2026-06-14T25:00',
    '2026-06-14T10:00+99:00',
    '[[2026-06-14]]'
  ])('should never pass %s, which is no date', (value) => {
    expect(checkDateComparison(value, { day: null, operator: '<' })).toBe(false);
    expect(checkDateComparison(value, { day: null, operator: '>=' })).toBe(false);
  });
});
