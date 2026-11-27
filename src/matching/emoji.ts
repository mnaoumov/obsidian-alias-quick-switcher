// Cspell:ignore keycap

/**
 * @file
 *
 * Takes emoji out of a label so a query typed without them still matches it: `cal` against `📅 Calendar`.
 *
 * Adapted from `Emoji Insensitive Search` (`src/emoji.ts`, MIT); its notice is in `THIRD-PARTY-NOTICES.md`.
 * The label here is always ONE path position, so the original's `/` handling is not carried over.
 */

/**
 * A label with its emoji removed, and where each of its characters came from in the original.
 */
export interface StrippedLabel {
  /**
   * The end, in the original label, of the grapheme each UTF-16 unit of {@link text} belongs to.
   */
  readonly ends: readonly number[];

  /**
   * The start, in the original label, of the grapheme each UTF-16 unit of {@link text} belongs to.
   */
  readonly starts: readonly number[];

  /**
   * The label without its emoji or the whitespace that separated them from the rest.
   */
  readonly text: string;
}

/**
 * A grapheme that is, or is built around, an emoji: a pictograph, a flag letter, or a keycap.
 */
const EMOJI_REG_EXP = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u{20E3}/u;

/**
 * A grapheme made only of pieces that exist solely inside an emoji: joiner, variation selector, keycap,
 * skin tone and tag characters. A grapheme segmenter folds them into the emoji they follow; one left on its
 * own is debris of a broken sequence and goes too.
 */
const EMOJI_PART_REG_EXP = /^(?:\u{200D}|\u{FE0F}|\u{20E3}|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])+$/u;

/**
 * A grapheme that is whitespace only.
 */
const WHITESPACE_REG_EXP = /^\s+$/u;

/**
 * Trailing whitespace.
 */
const TRAILING_WHITESPACE_REG_EXP = /\s+$/u;

/**
 * Past this many distinct labels the cache is dropped and rebuilt, so a long session cannot grow it without
 * bound. Emoji-bearing labels are a small share of a vault, so the bound is rarely reached.
 */
const MAX_CACHED_LABEL_COUNT = 10_000;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Stripped labels by original text. `null` records a label that has no emoji, which is the common answer
 * and the one worth not recomputing per keystroke.
 */
const strippedLabelCache = new Map<string, null | StrippedLabel>();

/**
 * Whether a text holds an emoji.
 *
 * @param text - The text to test.
 * @returns Whether it holds one.
 */
export function hasEmoji(text: string): boolean {
  return EMOJI_REG_EXP.test(text);
}

/**
 * Removes a label's emoji and the whitespace that separated them: `📅 Calendar` becomes `Calendar`, and
 * `Plan 💪🏻` becomes `Plan`.
 *
 * @param label - The label in its original form.
 * @returns The stripped label, or `null` when the label holds no emoji or nothing but emoji, since there is
 *   then nothing different to match against.
 */
export function stripEmoji(label: string): null | StrippedLabel {
  const cached = strippedLabelCache.get(label);

  if (cached !== undefined) {
    return cached;
  }

  if (strippedLabelCache.size >= MAX_CACHED_LABEL_COUNT) {
    strippedLabelCache.clear();
  }

  const stripped = hasEmoji(label) ? computeStrippedLabel(label) : null;
  strippedLabelCache.set(label, stripped);
  return stripped;
}

function computeStrippedLabel(label: string): null | StrippedLabel {
  let text = '';
  const starts: number[] = [];
  const ends: number[] = [];

  for (const { index, segment } of segmenter.segment(label)) {
    if (EMOJI_REG_EXP.test(segment) || EMOJI_PART_REG_EXP.test(segment)) {
      continue;
    }

    // Leading whitespace, and a second run of it where an emoji used to sit between two, is what the emoji
    // was separated by, so it goes with the emoji.
    if (WHITESPACE_REG_EXP.test(segment) && (text === '' || TRAILING_WHITESPACE_REG_EXP.test(text))) {
      continue;
    }

    text += segment;

    // Ranges are expressed in UTF-16 units, like everything else the row renders from.
    starts.push(...Array.from({ length: segment.length }, () => index));
    ends.push(...Array.from({ length: segment.length }, () => index + segment.length));
  }

  text = text.replace(TRAILING_WHITESPACE_REG_EXP, '');

  return text ? { ends: ends.slice(0, text.length), starts: starts.slice(0, text.length), text } : null;
}
