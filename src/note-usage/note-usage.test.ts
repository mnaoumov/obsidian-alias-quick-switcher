import {
  describe,
  expect,
  it
} from 'vitest';

import { NoteUsage } from './note-usage.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = 1000 * DAY;

describe('NoteUsage', () => {
  it('should know no file at first', () => {
    expect(new NoteUsage(null).getLevels(START)).toStrictEqual(new Map());
  });

  it('should count one opening for about a month', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Alpha.md', START);
    expect(usage.getLevels(START).get('Alpha.md')).toBe(0);
    expect(usage.getLevels(START + 7 * DAY).get('Alpha.md')).toBe(-1);
    expect(usage.getLevels(START + 31 * DAY).has('Alpha.md')).toBe(true);
    expect(usage.getLevels(START + 32 * DAY).has('Alpha.md')).toBe(false);
  });

  it('should put a note opened every day above one opened a minute ago for the first time', () => {
    const usage = new NoteUsage(null);
    for (let day = 0; day < 14; day++) {
      usage.recordOpening('Daily.md', START + day * DAY);
    }

    const now = START + 14 * DAY;
    usage.recordOpening('Once.md', now);
    const levels = usage.getLevels(now);
    expect(levels.get('Daily.md')).toBeGreaterThan(levels.get('Once.md') ?? Infinity);
  });

  it('should tie two notes used about equally, so the query decides between them', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Yesterday.md', START);
    usage.recordOpening('Today.md', START + DAY);
    const levels = usage.getLevels(START + DAY);
    expect(levels.get('Yesterday.md')).toBeCloseTo(levels.get('Today.md') ?? NaN);
  });

  it('should count switching back to a note within an hour once', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Alpha.md', START);
    usage.recordOpening('Alpha.md', START + HOUR - 1);
    expect(usage.getLevels(START + HOUR).get('Alpha.md')).toBeCloseTo(0);
    usage.recordOpening('Alpha.md', START + HOUR);
    expect(usage.getLevels(START + HOUR).get('Alpha.md')).toBe(1);
  });

  it('should list the files by their last opening, one too soon to count included, and remember it', () => {
    const usage = new NoteUsage(null);
    const now = START + 2;
    usage.recordOpening('Alpha.md', START);
    usage.recordOpening('Bravo.md', START + 1);
    expect(usage.getOpenedPaths(now)).toStrictEqual(['Bravo.md', 'Alpha.md']);
    usage.recordOpening('Alpha.md', now);
    expect(usage.getOpenedPaths(now)).toStrictEqual(['Alpha.md', 'Bravo.md']);
    expect(new NoteUsage(structuredClone(usage.toRecords(now))).getOpenedPaths(now)).toStrictEqual(['Alpha.md', 'Bravo.md']);
  });

  it('should list no file that no longer counts as used', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Old.md', START);
    usage.recordOpening('Alpha.md', START + 40 * DAY);
    expect(usage.getOpenedPaths(START + 40 * DAY)).toStrictEqual(['Alpha.md']);
  });

  it('should not keep a file stamped by a clock running ahead first', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Ahead.md', START + 2 * DAY);
    usage.recordOpening('Alpha.md', START);
    expect(usage.getOpenedPaths(START)).toStrictEqual(['Alpha.md', 'Ahead.md']);
  });

  it('should forget what a clock running ahead recorded once the clock is right, and count anew', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Alpha.md', START + 365 * DAY);
    expect(usage.getLevels(START).has('Alpha.md')).toBe(false);
    usage.recordOpening('Alpha.md', START);
    expect(usage.getLevels(START).get('Alpha.md')).toBe(0);
  });

  it('should follow a renamed file', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Alpha.md', START);
    expect(usage.rename('Alpha.md', 'Bravo/Alpha.md')).toBe(true);
    expect([...usage.getLevels(START).keys()]).toStrictEqual(['Bravo/Alpha.md']);
  });

  it('should follow everything in a renamed folder, and nothing beside it', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Alpha/Bravo.md', START);
    usage.recordOpening('Alphabet.md', START);
    usage.rename('Alpha', 'Charlie');
    expect([...usage.getLevels(START).keys()].sort()).toStrictEqual(['Alphabet.md', 'Charlie/Bravo.md']);
  });

  it('should say when a rename touched nothing it knows', () => {
    expect(new NoteUsage(null).rename('Alpha.md', 'Bravo.md')).toBe(false);
  });

  it('should restore what it stored, without the files no longer used', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Old.md', START);
    usage.recordOpening('Alpha.md', START + 40 * DAY);
    const now = START + 40 * DAY;
    const restored = new NoteUsage(structuredClone(usage.toRecords(now)));
    expect(restored.getLevels(now)).toStrictEqual(new Map([['Alpha.md', 0]]));
  });

  it('should store no more than the thousand most used files', () => {
    const usage = new NoteUsage(null);
    usage.recordOpening('Oldest.md', START - DAY);
    for (let index = 0; index < 1000; index++) {
      usage.recordOpening(`${String(index)}.md`, START);
    }

    const records = usage.toRecords(START);
    expect(records).toHaveLength(1000);
    expect(records.map(({ path }) => path)).not.toContain('Oldest.md');
  });

  it.each([
    ['not a list', { path: 'Alpha.md' }],
    ['a list of something else', ['Alpha.md', null, {}, { openedAt: START }, { openedAt: START, path: 'Alpha.md' }, { openedAt: 'x', path: 'Alpha.md', score: 1 }, { openedAt: START, path: 'Alpha.md', repeatedAt: 'x', score: 1 }]]
  ])('should start empty from %s', (_name, stored) => {
    expect(new NoteUsage(stored).getLevels(START)).toStrictEqual(new Map());
  });
});
