/**
 * @file
 *
 * Matches a path-shaped query against one candidate path, position by position, where every position may
 * be satisfied by a real name **or** by an alias.
 *
 * This is the layer that resolves `Alpha/Delta/Echo` to `Alpha/Bravo/Charlie.md`. It is deliberately
 * headless — strings in, a match record out, no `App` and no DOM — because every correctness question
 * about the matching lives here and is answerable by a unit test.
 */

import {
  assertNever,
  ensureNonNullable
} from '@mnaoumov/typescript-lib/type-guards';

import type { StrippedLabel } from './emoji.ts';

import {
  hasEmoji,
  stripEmoji
} from './emoji.ts';

/**
 * How well a query segment matched one label. Higher is better, and the values are summed into
 * {@link PathMatch.qualityScore}.
 */
/* eslint-disable no-magic-numbers -- The numbers ARE the meaning here: qualities are summed and tiers are subtracted, so their order is arithmetic rather than a label on an arbitrary constant. */
export enum LabelMatchQuality {
  /**
   * The segment's characters appear inside the label in order, but not contiguously. Only reachable under
   * {@link SegmentMatchMode.Fuzzy}.
   */
  Subsequence = 0,

  /**
   * The segment appears somewhere inside the label, contiguously.
   */
  Substring = 1,

  /**
   * The label starts with the segment.
   */
  Prefix = 2,

  /**
   * The label and the segment are the same string.
   */
  Exact = 3
}

/**
 * Where a label came from. The DP and the row shape care only whether it is the position's real name; the
 * FLAIR is the one thing that tells an alias apart from a frontmatter property, which is why this is
 * payload rather than a third dimension of the DP state.
 */
export enum LabelSourceKind {
  /**
   * An entry in the note's own `aliases` frontmatter property — what Obsidian itself calls an alias.
   */
  Alias = 'Alias',

  /**
   * A name `Advanced Metadata Cache` builds from the user's common aliases, such as `Sasha Kovalenko` for a note holding
   * `firstName: Alexander`. It is a guess rather than a name of the note, so it ranks below everything written about the
   * note: see {@link MatchTier.LeafCommonAlias}. Only a file carries one, never a folder.
   */
  CommonAlias = 'CommonAlias',

  /**
   * The display text a link pointing at the file was written with — `alpha` for `[alpha](bravo.md)` — as
   * `Advanced Metadata Cache`'s `Link texts` module reports it. Nobody declared it a name, so it ranks below
   * every name somebody did declare: see {@link MatchTier.LeafLinkText}.
   */
  LinkText = 'LinkText',

  /**
   * The value of a configured name-bearing frontmatter property other than `aliases`.
   */
  Property = 'Property',

  /**
   * The real name of the file or folder at the position.
   */
  RealName = 'RealName',

  /**
   * A title `Advanced Metadata Cache` answers that is no value of a configured title property: a name it builds
   * from the note's name parts, such as `lastName` and `firstName`, or one read from a property the note itself
   * lists. It ranks as an alias does.
   */
  Title = 'Title'
}

/**
 * The ranking tiers, best first. The order is the whole reason the plugin never reshuffles what the
 * built-in switcher already finds: anything matched purely by real names outranks anything that needed an
 * alias.
 */
export enum MatchTier {
  /**
   * The leaf and every matched ancestor were satisfied by their real names.
   */
  RealNamesOnly = 0,

  /**
   * The leaf matched by its real name, and some ancestor was satisfied by an alias.
   */
  AncestorAlias = 1,

  /**
   * The leaf matched by an alias.
   */
  LeafAlias = 2,

  /**
   * The leaf matched only by a link text. Below an alias or a title because those are names the note was
   * GIVEN, while a link text is only what some other note happened to call it; above an ancestor-only hit,
   * because the leaf itself was still reached.
   */
  LeafLinkText = 3,

  /**
   * The leaf matched nothing — only ancestors did.
   */
  AncestorOnly = 4,

  /**
   * The leaf matched only by a common alias. The last tier because it is a guess: nobody wrote that name about this
   * note, while a folder's name was written. That also makes the matcher prefer anything written that the same query
   * matches, and keeps a name many notes are guessed by from pushing a folder's own notes off the list.
   */
  LeafCommonAlias = 5
}

/**
 * How one query segment is tested against one label.
 */
export enum SegmentMatchMode {
  /**
   * The segment's characters appear inside the label in order, the way Obsidian's own fuzzy search works.
   * Finds more, at the cost of matching things the user did not mean.
   */
  Fuzzy = 'Fuzzy',

  /**
   * The segment appears inside the label as a contiguous run, the rule `obsidian-link-picker` uses. The
   * default, because it is predictable and cheap enough to run against a whole vault per keystroke.
   */
  Substring = 'Substring'
}

/**
 * Whether, and how, the leaf position matched. Kept out of {@link MatchTier} because the tier also depends
 * on the ancestors, which are not known until the whole path has been walked.
 */
enum LeafKind {
  Unmatched = 0,
  CommonAlias = 1,
  LinkText = 2,
  Alias = 3,
  RealName = 4
}
/* eslint-enable no-magic-numbers -- The numbers ARE the meaning here. */

/**
 * A label that is an entry in the note's `aliases` property.
 */
export interface AliasLabelSource {
  readonly kind: LabelSourceKind.Alias;
}

/**
 * A label that is a name built from the user's common aliases.
 */
export interface CommonAliasLabelSource {
  readonly kind: LabelSourceKind.CommonAlias;
}

/**
 * One name a path position answers to.
 */
export interface Label {
  /**
   * Where the label came from — the position's real name, an alias, or a frontmatter property.
   */
  readonly source: LabelSource;

  /**
   * The label itself, as the user would type it.
   */
  readonly text: string;
}

/**
 * Where one label came from.
 */
export type LabelSource = AliasLabelSource | CommonAliasLabelSource | LinkTextLabelSource | PropertyLabelSource | RealNameLabelSource | TitleLabelSource;

/**
 * One way the end of the query stands unbroken in a name the leaf was given.
 */
export interface LeafNameMatch {
  /**
   * Whether the name is the leaf's real name rather than an alias or a title.
   */
  readonly isRealName: boolean;

  /**
   * How well the end of the query matched the name. Never {@link LabelMatchQuality.Subsequence}.
   */
  readonly quality: LabelMatchQuality;

  /**
   * How many of the query's last tokens the name took. The ones before them lie over the folders above.
   */
  readonly tokenCount: number;
}

/**
 * A label that is the display text of a link pointing at the file.
 */
export interface LinkTextLabelSource {
  readonly kind: LabelSourceKind.LinkText;
}

/**
 * Parameters for {@link matchLeafNames}, which asks another question of the same query and path.
 */
export type MatchLeafNamesParams = MatchPathParams;

/**
 * Parameters for {@link matchPath}.
 */
export interface MatchPathParams {
  /**
   * How one query segment is tested against one label.
   */
  readonly mode: SegmentMatchMode;

  /**
   * The candidate's positions, outermost first, with the leaf last.
   */
  readonly positions: readonly PathPosition[];

  /**
   * The tokenized query, as {@link tokenizeQuery} returns it.
   */
  readonly tokens: readonly QueryToken[];
}

/**
 * A contiguous run of characters inside a label that the query matched.
 */
export interface MatchRange {
  /**
   * How many characters the run covers.
   */
  readonly length: number;

  /**
   * Where the run starts inside the label.
   */
  readonly startIndex: number;
}

/**
 * How a whole query matched a whole path.
 */
export interface PathMatch {
  /**
   * The index of the outermost position that matched. Lower is better: a hit near the start of the path
   * is closer to what the user typed than the same hit further in.
   */
  readonly firstMatchedPositionIndex: number;

  /**
   * How many positions were skipped BETWEEN matched ones. Leading and trailing skips are not gaps — they
   * are what makes a partial path like `Delta/Echo` a legitimate match.
   */
  readonly gapCount: number;

  /**
   * One entry per position, in path order. `null` means the position matched nothing.
   */
  readonly positions: readonly (null | PositionMatch)[];

  /**
   * The summed {@link LabelMatchQuality} of every matched position.
   */
  readonly qualityScore: number;

  /**
   * Which ranking tier the match falls in.
   */
  readonly tier: MatchTier;
}

/**
 * One position in a candidate path — a folder for an ancestor, the file itself for the leaf.
 */
export interface PathPosition {
  /**
   * Every name this position answers to: its real name first, then its aliases.
   */
  readonly labels: readonly Label[];
}

/**
 * How one position was satisfied.
 */
export interface PositionMatch {
  /**
   * The label that satisfied the position — what the row renders in place of the real name.
   */
  readonly label: string;

  /**
   * How well the query matched {@link label}.
   */
  readonly quality: LabelMatchQuality;

  /**
   * The runs inside {@link label} that the query covered, for highlighting.
   */
  readonly ranges: readonly MatchRange[];

  /**
   * Where {@link label} came from. Carried through from the {@link Label} that satisfied the position, so
   * the row can say WHICH kind of name matched without the DP having to know.
   */
  readonly source: LabelSource;
}

/**
 * A label read out of a configured name-bearing frontmatter property.
 */
export interface PropertyLabelSource {
  readonly kind: LabelSourceKind.Property;

  /**
   * The frontmatter key the label was read from, verbatim as the user typed it in settings. It is what the
   * row's flair names, so it must be the same word the Properties UI shows against that property.
   */
  readonly propertyName: string;
}

/**
 * One unit of the query, as {@link tokenizeQuery} produces them.
 */
export interface QueryToken {
  /**
   * Whether a `/` — rather than whitespace — separated this token from the one before it. A hard boundary
   * forbids joining this token to the previous one at the same position; whitespace permits it, which is
   * what lets `Alpha Bravo Charlie` and `Alpha/Bravo/Charlie` both match.
   */
  readonly isAfterHardBoundary: boolean;

  /**
   * The token's text, already lower-cased.
   */
  readonly text: string;
}

/**
 * A label that is the real name of the file or folder at the position.
 */
export interface RealNameLabelSource {
  readonly kind: LabelSourceKind.RealName;
}

/**
 * A label that is a title with no configured property to name. See {@link LabelSourceKind.Title}.
 */
export interface TitleLabelSource {
  readonly kind: LabelSourceKind.Title;
}

/**
 * The source of a label that is an alias. Shared rather than built per label: the index names every file
 * and folder in the vault, and a payload-free source has nothing to distinguish two instances by.
 */
export const ALIAS_LABEL_SOURCE: AliasLabelSource = { kind: LabelSourceKind.Alias };

/**
 * The source of a label that is a common alias. Shared for the same reason as {@link ALIAS_LABEL_SOURCE}.
 */
export const COMMON_ALIAS_LABEL_SOURCE: CommonAliasLabelSource = { kind: LabelSourceKind.CommonAlias };

/**
 * The source of a label that is a link text. Shared for the same reason as {@link ALIAS_LABEL_SOURCE}.
 */
export const LINK_TEXT_LABEL_SOURCE: LinkTextLabelSource = { kind: LabelSourceKind.LinkText };

/**
 * The source of a label that is a real name. Shared for the same reason as {@link ALIAS_LABEL_SOURCE}.
 */
export const REAL_NAME_LABEL_SOURCE: RealNameLabelSource = { kind: LabelSourceKind.RealName };

/**
 * The source of a label that is a title. Shared for the same reason as {@link ALIAS_LABEL_SOURCE}.
 */
export const TITLE_LABEL_SOURCE: TitleLabelSource = { kind: LabelSourceKind.Title };

/**
 * How many members {@link LeafKind} has, used to pack it into a state key.
 */
const LEAF_KIND_COUNT = 5;

/**
 * How many values a boolean packs into, used to fold one into a state key.
 */
const BOOLEAN_RADIX = 2;

/**
 * A single label match, before it is attributed to a position.
 */
interface LabelMatch {
  readonly quality: LabelMatchQuality;
  readonly ranges: readonly MatchRange[];
}

/**
 * Parameters for `matchLabel`.
 */
interface MatchLabelParams {
  /**
   * Whether the label's emoji are ignored, which holds while the query has none of its own.
   */
  readonly isEmojiInsensitive: boolean;

  /**
   * The label, in its original casing.
   */
  readonly label: string;

  /**
   * The per-segment match rule.
   */
  readonly mode: SegmentMatchMode;

  /**
   * The segment, already lower-cased.
   */
  readonly segment: string;
}

/**
 * Constructor parameters for {@link PathMatcher}. Declared out in full rather than derived from
 * {@link MatchPathParams}, so each member carries its own documentation.
 */
interface PathMatcherConstructorParams {
  /**
   * How one query segment is tested against one label.
   */
  readonly mode: SegmentMatchMode;

  /**
   * The candidate's positions, outermost first, with the leaf last. Never empty.
   */
  readonly positions: readonly PathPosition[];

  /**
   * The tokenized query. Never empty.
   */
  readonly tokens: readonly QueryToken[];
}

/**
 * A state key together with the value stored at it.
 */
interface StateEntry extends StateKeyParams {
  readonly value: StateValue;
}

/**
 * Identifies one cell of the DP table.
 */
interface StateKeyParams {
  readonly leafKind: LeafKind;
  readonly pendingSkipCount: number;
  readonly positionIndex: number;
  readonly tokenIndex: number;
  readonly wasAncestorAliasUsed: boolean;
}

/**
 * The best-known way of reaching one DP state.
 */
interface StateValue {
  readonly firstMatchedPositionIndex: number;
  readonly gapCount: number;
  readonly positionMatches: readonly (null | PositionMatch)[];
  readonly qualityScore: number;
}

/**
 * Walks the (query token x path position) table.
 *
 * A plain `(tokenIndex, positionIndex)` table cannot honour the ranking keys, because two of them are not
 * decided at the cell where the choice is made: whether a skipped position counts as a GAP depends on
 * whether anything is consumed after it, and the tier depends on the leaf and the ancestors together. The
 * state therefore carries `pendingSkipCount` — skips since the last consumption, which turn into gaps the
 * moment the next consumption happens — plus the two facts the tier is computed from. With those in the
 * state, every remaining key is additive or prefix-monotone, so keeping only the best prefix per state is
 * safe: it stays best under any suffix the state can still reach.
 */
class PathMatcher {
  /**
   * Whether labels are compared without their emoji, which holds while the query has none of its own.
   */
  private readonly isEmojiInsensitive: boolean;
  private readonly leafIndex: number;
  private readonly mode: SegmentMatchMode;
  private readonly positionCount: number;
  private readonly positions: readonly PathPosition[];
  private readonly states = new Map<number, StateValue>();
  private readonly tokenCount: number;
  private readonly tokens: readonly QueryToken[];

  public constructor(params: PathMatcherConstructorParams) {
    this.mode = params.mode;
    this.positions = params.positions;
    this.tokens = params.tokens;
    this.positionCount = params.positions.length;
    this.tokenCount = params.tokens.length;
    this.leafIndex = this.positionCount - 1;
    this.isEmojiInsensitive = params.tokens.every((token) => !hasEmoji(token.text));
  }

  public match(): null | PathMatch {
    this.setState({
      leafKind: LeafKind.Unmatched,
      pendingSkipCount: 0,
      positionIndex: 0,
      tokenIndex: 0,
      value: {
        firstMatchedPositionIndex: this.positionCount,
        gapCount: 0,
        positionMatches: Array.from({ length: this.positionCount }, () => null),
        qualityScore: 0
      },
      wasAncestorAliasUsed: false
    });

    // Both transitions increase `positionIndex`, and consuming also increases `tokenIndex`, so walking the
    // table in this order visits every state only after everything that can reach it has been settled.
    for (let positionIndex = 0; positionIndex < this.positionCount; positionIndex++) {
      for (let tokenIndex = 0; tokenIndex <= this.tokenCount; tokenIndex++) {
        this.expand(tokenIndex, positionIndex);
      }
    }

    return this.collectBestMatch();
  }

  private buildStateKey(params: StateKeyParams): number {
    const positionRadix = this.positionCount + 1;
    let key = params.tokenIndex;
    key = key * positionRadix + params.positionIndex;
    key = key * positionRadix + params.pendingSkipCount;
    key = key * BOOLEAN_RADIX + (params.wasAncestorAliasUsed ? 1 : 0);
    return key * LEAF_KIND_COUNT + params.leafKind;
  }

  private collectBestMatch(): null | PathMatch {
    let best: null | PathMatch = null;

    // Best tier first, so the comparison below is exercised in both directions rather than only ever
    // improving. Which order the states are visited in must not change the answer — the comparison is what
    // decides, not the enumeration.
    for (const leafKind of [LeafKind.RealName, LeafKind.Alias, LeafKind.LinkText, LeafKind.CommonAlias, LeafKind.Unmatched]) {
      for (const wasAncestorAliasUsed of [false, true]) {
        for (let pendingSkipCount = 0; pendingSkipCount <= this.positionCount; pendingSkipCount++) {
          const value = this.states.get(this.buildStateKey({
            leafKind,
            pendingSkipCount,
            positionIndex: this.positionCount,
            tokenIndex: this.tokenCount,
            wasAncestorAliasUsed
          }));

          if (!value) {
            continue;
          }

          const candidate: PathMatch = {
            firstMatchedPositionIndex: value.firstMatchedPositionIndex,
            gapCount: value.gapCount,
            positions: value.positionMatches,
            qualityScore: value.qualityScore,
            tier: resolveTier(leafKind, wasAncestorAliasUsed)
          };

          if (!best || compareWithinCandidate(candidate, best) < 0) {
            best = candidate;
          }
        }
      }
    }

    return best;
  }

  /**
   * Emits every transition out of one cell, for each way that cell can currently be reached.
   */
  private expand(tokenIndex: number, positionIndex: number): void {
    for (const leafKind of [LeafKind.Unmatched, LeafKind.CommonAlias, LeafKind.LinkText, LeafKind.Alias, LeafKind.RealName]) {
      for (const wasAncestorAliasUsed of [false, true]) {
        for (let pendingSkipCount = 0; pendingSkipCount <= positionIndex; pendingSkipCount++) {
          const value = this.states.get(this.buildStateKey({
            leafKind,
            pendingSkipCount,
            positionIndex,
            tokenIndex,
            wasAncestorAliasUsed
          }));

          if (!value) {
            continue;
          }

          this.expandSkip({
            leafKind,
            pendingSkipCount,
            positionIndex,
            tokenIndex,
            value,
            wasAncestorAliasUsed
          });
          this.expandConsume({
            leafKind,
            pendingSkipCount,
            positionIndex,
            tokenIndex,
            value,
            wasAncestorAliasUsed
          });
        }
      }
    }
  }

  /**
   * Lays one or more whitespace-joined tokens over the position, once per label that accepts them.
   */
  private expandConsume(params: StateEntry): void {
    const position = this.positions[params.positionIndex];

    if (!position || params.tokenIndex >= this.tokenCount) {
      return;
    }

    const isLeaf = params.positionIndex === this.leafIndex;
    let segment = '';

    for (let lastTokenIndex = params.tokenIndex; lastTokenIndex < this.tokenCount; lastTokenIndex++) {
      // Strict index access types the read as possibly absent, but the loop bound rules that out.
      // Asserting says so without leaving a branch nothing can take.
      const token = ensureNonNullable(this.tokens[lastTokenIndex], 'The loop is bounded by the token count');

      // A slash before a token means it belongs to the NEXT position, so the run of joinable tokens ends here.
      if (lastTokenIndex > params.tokenIndex && token.isAfterHardBoundary) {
        break;
      }

      segment = segment ? `${segment} ${token.text}` : token.text;

      for (const label of position.labels) {
        const labelMatch = matchLabel({
          isEmojiInsensitive: this.isEmojiInsensitive,
          label: label.text,
          mode: this.mode,
          segment
        });

        if (!labelMatch) {
          continue;
        }

        // Derived HERE and used for both of the DP's alias questions, so the tier and the row shape cannot
        // disagree with each other about a label — see {@link checkIsAliasLike}.
        const isAliasLike = checkIsAliasLike(label.source);
        const positionMatches = [...params.value.positionMatches];
        positionMatches[params.positionIndex] = {
          label: label.text,
          quality: labelMatch.quality,
          ranges: labelMatch.ranges,
          source: label.source
        };

        this.setState({
          leafKind: isLeaf ? resolveLeafKind(label.source) : params.leafKind,
          pendingSkipCount: 0,
          positionIndex: params.positionIndex + 1,
          tokenIndex: lastTokenIndex + 1,
          value: {
            firstMatchedPositionIndex: Math.min(params.value.firstMatchedPositionIndex, params.positionIndex),
            // The skips waited on until now are settled as gaps, because something is being consumed after them.
            gapCount: params.value.gapCount + (params.value.firstMatchedPositionIndex === this.positionCount ? 0 : params.pendingSkipCount),
            positionMatches,
            qualityScore: params.value.qualityScore + labelMatch.quality
          },
          wasAncestorAliasUsed: params.wasAncestorAliasUsed || (!isLeaf && isAliasLike)
        });
      }
    }
  }

  /**
   * Leaves the position unmatched, which is what makes a partial path a legitimate match.
   */
  private expandSkip(params: StateEntry): void {
    this.setState({
      leafKind: params.leafKind,
      pendingSkipCount: params.pendingSkipCount + 1,
      positionIndex: params.positionIndex + 1,
      tokenIndex: params.tokenIndex,
      value: params.value,
      wasAncestorAliasUsed: params.wasAncestorAliasUsed
    });
  }

  private setState(params: StateEntry): void {
    const key = this.buildStateKey(params);
    const existing = this.states.get(key);

    if (existing && compareStateValues(existing, params.value) <= 0) {
      return;
    }

    this.states.set(key, params.value);
  }
}

/**
 * Whether a label names its position by something OTHER than its real name.
 *
 * The one distinction the matcher and the row shape are allowed to draw. A title read out of a frontmatter
 * property must rank exactly as an alias does — or {@link MatchTier} stops being the promise the README
 * makes — and must render the same way, so both read this rather than testing the source themselves. Only
 * the FLAIR looks at {@link LabelSource} in full.
 *
 * @param source - Where the label came from.
 * @returns Whether it is an alias or a property value rather than the real name.
 */
export function checkIsAliasLike(source: LabelSource): boolean {
  return source.kind !== LabelSourceKind.RealName;
}

/**
 * Finds every way the end of the query stands unbroken in a name the leaf was GIVEN: its real name, an alias or a title,
 * but neither a link text nor a common alias.
 *
 * {@link matchPath} cannot answer this from the one match it keeps. It prefers the outermost position and the better tier
 * to the better name, so `project plan` over `Projects/Project plan` comes back as the folder plus `plan`, and a query
 * that is a whole alias comes back as a mere part of the real name.
 *
 * @param params - The path's positions, the tokenized query, and the per-segment match rule for the folders.
 * @returns The matches, the ones that took the most tokens first.
 */
export function matchLeafNames(params: MatchLeafNamesParams): LeafNameMatch[] {
  const { mode, positions, tokens } = params;
  const isEmojiInsensitive = tokens.every((token) => !hasEmoji(token.text));
  const names = ensureNonNullable(positions.at(-1), 'A candidate has a leaf').labels.filter(({ source }) => checkIsGivenName(source));
  const matches: LeafNameMatch[] = [];

  // A name takes tokens joined by whitespace only, so the run cannot reach back over the last slash.
  const lastBoundaryIndex = tokens.map((token) => token.isAfterHardBoundary).lastIndexOf(true);

  for (let startIndex = Math.max(0, lastBoundaryIndex); startIndex < tokens.length; startIndex++) {
    const segment = tokens.slice(startIndex).map((token) => token.text).join(' ');
    const runMatches: LeafNameMatch[] = [];

    for (const { source, text } of names) {
      const labelMatch = matchLabel({ isEmojiInsensitive, label: text, mode: SegmentMatchMode.Substring, segment });

      if (labelMatch) {
        runMatches.push({ isRealName: !checkIsAliasLike(source), quality: labelMatch.quality, tokenCount: tokens.length - startIndex });
      }
    }

    // Asked last, because it is the expensive half and most runs match no name.
    if (runMatches.length > 0 && (startIndex === 0 || matchPath({ mode, positions: positions.slice(0, -1), tokens: tokens.slice(0, startIndex) }))) {
      matches.push(...runMatches);
    }
  }

  return matches;
}

/**
 * Finds the best way one query can be laid over one path.
 *
 * @param params - The path's positions, the tokenized query, and the per-segment match rule.
 * @returns The best match, or `null` when the query cannot be laid over the path at all — including when
 *   the query is empty, which is a caller's cue to show recently-opened files rather than an unordered
 *   dump of the vault.
 */
export function matchPath(params: MatchPathParams): null | PathMatch {
  return params.tokens.length === 0 || params.positions.length === 0 ? null : new PathMatcher(params).match();
}

/**
 * Splits a raw query into tokens, remembering which separator preceded each one.
 *
 * @param query - The raw query as typed.
 * @returns The tokens, lower-cased, in query order.
 */
export function tokenizeQuery(query: string): QueryToken[] {
  const tokens: QueryToken[] = [];
  let text = '';
  let isAfterHardBoundary = true;

  function flush(isNextAfterHardBoundary: boolean): void {
    if (text) {
      tokens.push({ isAfterHardBoundary, text: text.toLowerCase() });
      isAfterHardBoundary = isNextAfterHardBoundary;
      text = '';
      return;
    }

    // An empty run still carries its boundary forward, so `Alpha//Bravo` and `Alpha/ /Bravo` stay hard.
    isAfterHardBoundary ||= isNextAfterHardBoundary;
  }

  for (const character of query) {
    if (character === '/') {
      flush(true);
      continue;
    }

    if (/\s/.test(character)) {
      flush(false);
      continue;
    }

    text += character;
  }

  flush(false);
  return tokens;
}

/**
 * Whether a label is a name the note was GIVEN, rather than what another note calls it or a guess.
 *
 * @param source - Where the label came from.
 * @returns Whether it is neither a link text nor a common alias.
 */
function checkIsGivenName(source: LabelSource): boolean {
  return source.kind !== LabelSourceKind.LinkText && source.kind !== LabelSourceKind.CommonAlias;
}

/**
 * Orders two prefixes that reach the SAME state. Every key here is additive or prefix-monotone, which is
 * what makes discarding the loser safe.
 *
 * @param a - The first prefix.
 * @param b - The second prefix.
 * @returns A negative number when `a` is better.
 */
function compareStateValues(a: StateValue, b: StateValue): number {
  return a.gapCount - b.gapCount
    || a.firstMatchedPositionIndex - b.firstMatchedPositionIndex
    || b.qualityScore - a.qualityScore;
}

/**
 * Orders two COMPLETE matches of the same candidate, so the matcher returns the best of them. Ranking
 * across different candidates is a separate concern and lives in `ranking.ts`.
 *
 * @param a - The first match.
 * @param b - The second match.
 * @returns A negative number when `a` is better.
 */
function compareWithinCandidate(a: PathMatch, b: PathMatch): number {
  return a.tier - b.tier
    || a.gapCount - b.gapCount
    || a.firstMatchedPositionIndex - b.firstMatchedPositionIndex
    || b.qualityScore - a.qualityScore;
}

/**
 * Tests one query segment against one label, ignoring the label's emoji while the query has none.
 *
 * The ranges still point into the ORIGINAL label, so the row highlights the text the user sees, emoji and
 * all.
 *
 * @param params - The match rule, the segment and the label, and whether emoji are ignored.
 * @returns How the segment matched, or `null` when it did not.
 */
function matchLabel(params: MatchLabelParams): LabelMatch | null {
  const stripped = params.isEmojiInsensitive ? stripEmoji(params.label) : null;

  if (!stripped) {
    return matchLabelText(params.mode, params.segment, params.label);
  }

  const labelMatch = matchLabelText(params.mode, params.segment, stripped.text);
  return labelMatch && { quality: labelMatch.quality, ranges: remapRanges(labelMatch.ranges, stripped) };
}

/**
 * Tests one query segment against one label text, as it is.
 *
 * @param mode - The per-segment match rule.
 * @param segment - The segment, already lower-cased.
 * @param label - The label, in its original casing.
 * @returns How the segment matched, or `null` when it did not.
 */
function matchLabelText(mode: SegmentMatchMode, segment: string, label: string): LabelMatch | null {
  const lowerCaseLabel = label.toLowerCase();

  if (lowerCaseLabel === segment) {
    return { quality: LabelMatchQuality.Exact, ranges: [{ length: label.length, startIndex: 0 }] };
  }

  const startIndex = lowerCaseLabel.indexOf(segment);

  if (startIndex === 0) {
    return { quality: LabelMatchQuality.Prefix, ranges: [{ length: segment.length, startIndex: 0 }] };
  }

  if (startIndex > 0) {
    return { quality: LabelMatchQuality.Substring, ranges: [{ length: segment.length, startIndex }] };
  }

  switch (mode) {
    case SegmentMatchMode.Fuzzy: {
      return matchSubsequence(segment, lowerCaseLabel);
    }
    case SegmentMatchMode.Substring: {
      return null;
    }
    default: {
      return assertNever(mode);
    }
  }
}

/**
 * Tests whether a segment's characters appear inside a label in order, collecting the runs they cover.
 *
 * @param segment - The segment, already lower-cased.
 * @param lowerCaseLabel - The label, already lower-cased.
 * @returns The subsequence match, or `null` when the characters do not all appear in order.
 */
function matchSubsequence(segment: string, lowerCaseLabel: string): LabelMatch | null {
  const ranges: MatchRange[] = [];
  let labelIndex = 0;

  for (const character of segment) {
    const foundIndex = lowerCaseLabel.indexOf(character, labelIndex);

    if (foundIndex === -1) {
      return null;
    }

    const lastRange = ranges.at(-1);

    if (lastRange && lastRange.startIndex + lastRange.length === foundIndex) {
      ranges[ranges.length - 1] = { length: lastRange.length + 1, startIndex: lastRange.startIndex };
    } else {
      ranges.push({ length: 1, startIndex: foundIndex });
    }

    labelIndex = foundIndex + 1;
  }

  return { quality: LabelMatchQuality.Subsequence, ranges };
}

/**
 * Maps ranges found in a stripped label back onto the original label. A range whose two ends straddle a
 * removed emoji covers that emoji too, and ranges that come to touch or overlap are merged, so the row
 * renders them as one run.
 *
 * @param ranges - The ranges inside the stripped text, in order.
 * @param stripped - The stripped label.
 * @returns The ranges inside the original label, in order.
 */
function remapRanges(ranges: readonly MatchRange[], stripped: StrippedLabel): MatchRange[] {
  const remapped: MatchRange[] = [];

  for (const range of ranges) {
    const startIndex = ensureNonNullable(stripped.starts[range.startIndex], 'A range lies inside the stripped text');
    const endIndex = ensureNonNullable(stripped.ends[range.startIndex + range.length - 1], 'A range lies inside the stripped text');
    const previous = remapped.at(-1);

    if (previous && startIndex <= previous.startIndex + previous.length) {
      remapped[remapped.length - 1] = {
        length: Math.max(previous.startIndex + previous.length, endIndex) - previous.startIndex,
        startIndex: previous.startIndex
      };
      continue;
    }

    remapped.push({ length: endIndex - startIndex, startIndex });
  }

  return remapped;
}

/**
 * Turns the source of the label that satisfied the leaf into the leaf kind the tier is computed from.
 *
 * A title still reads as an alias here, which is the promise {@link checkIsAliasLike} keeps. A link text and a common
 * alias get a kind of their own, because they rank differently. A folder carries no common alias, and a link text on an
 * ANCESTOR needs no such care: it counts as an alias there, since folder notes are reached by link texts rarely enough
 * that a fifth dimension of DP state would buy nothing anyone could see.
 *
 * @param source - Where the leaf's label came from.
 * @returns The leaf kind.
 */
function resolveLeafKind(source: LabelSource): LeafKind {
  if (source.kind === LabelSourceKind.RealName) {
    return LeafKind.RealName;
  }

  if (source.kind === LabelSourceKind.CommonAlias) {
    return LeafKind.CommonAlias;
  }

  return source.kind === LabelSourceKind.LinkText ? LeafKind.LinkText : LeafKind.Alias;
}

/**
 * Turns the two facts the DP carries into the tier they describe.
 *
 * @param leafKind - How the leaf position matched.
 * @param wasAncestorAliasUsed - Whether any ancestor was satisfied by an alias.
 * @returns The tier.
 */
function resolveTier(leafKind: LeafKind, wasAncestorAliasUsed: boolean): MatchTier {
  // Deliberately not a switch ending in `assertNever`. `LeafKind` is private to this module and every value
  // of it is produced a few lines above, so unlike a mode read out of `data.json` there is no way for a
  // value outside the type to arrive here — an exhaustiveness guard would be a branch nothing can take.
  if (leafKind === LeafKind.Unmatched) {
    return MatchTier.AncestorOnly;
  }

  if (leafKind === LeafKind.CommonAlias) {
    return MatchTier.LeafCommonAlias;
  }

  if (leafKind === LeafKind.LinkText) {
    return MatchTier.LeafLinkText;
  }

  if (leafKind === LeafKind.Alias) {
    return MatchTier.LeafAlias;
  }

  return wasAncestorAliasUsed ? MatchTier.AncestorAlias : MatchTier.RealNamesOnly;
}
