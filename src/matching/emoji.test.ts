import {
  describe,
  expect,
  it
} from 'vitest';

import {
  hasEmoji,
  stripEmoji
} from './emoji.ts';

const COMBINING_ACUTE_ACCENT = '\u{301}';
const ENCLOSING_KEY_SUFFIX = '\u{FE0F}\u{20E3}';
const ZERO_WIDTH_JOINER = '\u{200D}';

describe('hasEmoji', () => {
  it.each([
    ['📅 Calendar', true],
    ['🇺🇦', true],
    [`1${ENCLOSING_KEY_SUFFIX}`, true],
    ['Calendar', false],
    ['Київ', false]
  ])('should answer %s with %s', (text, expected) => {
    expect(hasEmoji(text)).toBe(expected);
  });
});

describe('stripEmoji', () => {
  it.each([
    ['📅 Calendar', 'Calendar'],
    ['Plan 💪🏻', 'Plan'],
    ['Alpha 🌲 Bravo', 'Alpha Bravo'],
    [`👨${ZERO_WIDTH_JOINER}👩${ZERO_WIDTH_JOINER}👧 Family`, 'Family'],
    ['🇺🇦 Ukraine', 'Ukraine'],
    [`1${ENCLOSING_KEY_SUFFIX} First`, 'First'],
    [`${ZERO_WIDTH_JOINER}Loose joiner 📅`, 'Loose joiner']
  ])('should strip %s to %s', (label, expected) => {
    expect(stripEmoji(label)?.text).toBe(expected);
  });

  it('should answer null for a label with no emoji', () => {
    expect(stripEmoji('Calendar')).toBeNull();
  });

  it('should answer null for a label that is nothing but emoji', () => {
    expect(stripEmoji('📅 🌲')).toBeNull();
  });

  it('should map every kept unit back to its grapheme in the original', () => {
    const stripped = stripEmoji('📅 Cé');
    // `📅` is two UTF-16 units and the space one, so `C` starts at 3; `é` here is `e` plus a combining acute.
    expect(stripped?.starts).toStrictEqual([3, 4]);
    expect(stripped?.ends).toStrictEqual([4, 5]);

    const combined = stripEmoji(`📅 Ce${COMBINING_ACUTE_ACCENT}`);
    expect(combined?.starts).toStrictEqual([3, 4, 4]);
    expect(combined?.ends).toStrictEqual([4, 6, 6]);
  });

  it('should answer the same result again from its cache', () => {
    expect(stripEmoji('🗂 Projects')).toBe(stripEmoji('🗂 Projects'));
  });

  it('should keep working once the cache fills and is dropped', () => {
    const CACHE_FILLING_LABEL_COUNT = 10_001;

    for (let index = 0; index < CACHE_FILLING_LABEL_COUNT; index++) {
      stripEmoji(`Label ${String(index)}`);
    }

    expect(stripEmoji('📅 Calendar')?.text).toBe('Calendar');
  });
});
