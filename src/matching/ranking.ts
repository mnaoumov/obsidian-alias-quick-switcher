/**
 * @file
 *
 * Orders candidates that have already been matched. Kept apart from `segment-matcher.ts`, which decides
 * how ONE query lies over ONE path; this decides which of two such results the user sees first.
 *
 * The order is a setting rather than a constant because the two sensible answers disagree about something
 * real, not cosmetic: whether an alias is a second-class name. See {@link RankingMode}.
 */

import {
  assertNever,
  ensureNonNullable
} from '@mnaoumov/typescript-lib/type-guards';

import type {
  LeafNameMatch,
  MatchPathParams,
  PathMatch,
  PathPosition,
  PositionMatch,
  QueryToken,
  SegmentMatchMode
} from './segment-matcher.ts';

import {
  LabelMatchQuality,
  matchLeafNames,
  MatchTier
} from './segment-matcher.ts';

/**
 * Which order matching results are shown in.
 *
 * The two differ on one question, and it is a real one: does needing an alias make a result worse? Under
 * {@link RankingMode.Tiered} it does, and that is what guarantees this switcher never reshuffles the
 * results Obsidian's own already gives. Under {@link RankingMode.LinkPicker} an alias is just another
 * name, and how WELL the query matched decides everything — which surfaces alias hits sooner, at the cost
 * of that guarantee.
 */
export enum RankingMode {
  /**
   * `obsidian-link-picker`'s order: strength of the match first, aliases and real names equal.
   */
  LinkPicker = 'LinkPicker',

  /**
   * Real names before aliases, then contiguity, then position. The default.
   */
  Tiered = 'Tiered'
}

/**
 * Parameters for {@link createCandidateComparator}.
 */
export interface CreateCandidateComparatorParams {
  /**
   * Recently-opened paths mapped to their position in the recent list. A path that is absent has not been
   * opened recently and sorts after every path that has.
   */
  readonly lastOpenFileIndexMap: ReadonlyMap<string, number>;

  /**
   * Which order to apply.
   */
  readonly mode: RankingMode;
}

/**
 * Parameters for {@link rankCandidates}.
 *
 * @typeParam Candidate - The kind of candidate being ordered.
 */
export interface RankCandidatesParams<Candidate extends UsageRankedCandidate> extends CreateCandidateComparatorParams {
  /**
   * The matched candidates, in any order.
   */
  readonly candidates: readonly Candidate[];

  /**
   * How one query segment is tested against one name.
   */
  readonly segmentMatchMode: SegmentMatchMode;

  /**
   * The tokenized query the candidates matched.
   */
  readonly tokens: readonly QueryToken[];

  /**
   * How much each file is used, by path, higher for more. A file that is absent is not used. Empty leaves the order
   * to {@link CreateCandidateComparatorParams.mode} alone.
   */
  readonly usageLevels: ReadonlyMap<string, number>;
}

/**
 * One matched candidate, ready to be ordered against the others.
 */
export interface RankedCandidate {
  /**
   * How the query lay over {@link path}.
   */
  readonly match: PathMatch;

  /**
   * The candidate's vault-relative path, used for the last tiebreaks and for recency.
   */
  readonly path: string;
}

/**
 * A {@link RankedCandidate} that can also be ordered by use.
 */
export interface UsageRankedCandidate extends RankedCandidate {
  /**
   * The path of the file a pick opens, which for a folder is its folder note. Use is counted per opened file.
   */
  readonly openTargetPath: string;

  /**
   * The candidate's path positions, outermost first.
   */
  readonly positions: readonly PathPosition[];
}

/**
 * A candidate whose given name the query typed in full, and how.
 */
interface FullNameMatch {
  readonly candidate: UsageRankedCandidate;
  readonly nameMatch: LeafNameMatch;
}

/**
 * Sorts after every real index, so a path nobody has opened recently ranks below every path that has. Not
 * `Infinity`: the values are subtracted, and `Infinity - Infinity` is `NaN`, which would make the
 * comparator inconsistent rather than merely last.
 */
const NEVER_OPENED_INDEX = Number.MAX_SAFE_INTEGER;

/**
 * Builds the comparator the switcher sorts its results with.
 *
 * @param params - The order to apply, and the recency the tiebreaks read.
 * @returns A comparator over matched candidates, best first.
 */
export function createCandidateComparator(params: CreateCandidateComparatorParams): (a: RankedCandidate, b: RankedCandidate) => number {
  return (a: RankedCandidate, b: RankedCandidate): number => {
    switch (params.mode) {
      case RankingMode.LinkPicker: {
        return compareByMatchStrength(a, b) || compareByTier(a, b) || compareByFileProperties(a, b, params.lastOpenFileIndexMap);
      }
      case RankingMode.Tiered: {
        return compareByTier(a, b) || compareByMatchStrength(a, b) || compareByFileProperties(a, b, params.lastOpenFileIndexMap);
      }
      default: {
        return assertNever(params.mode);
      }
    }
  };
}

/**
 * Orders matched candidates, best first, lifting the files the user works with above the better textual matches.
 *
 * With nothing used among the matches the order is exactly {@link createCandidateComparator}'s. Otherwise it is:
 *
 * 1. The file whose name was typed in full, when only one file has that name. Whoever types a whole name asks for
 *    that note, so use never pushes it down. An alias or a title counts only when the ranking mode already puts the file
 *    first, because a rarely opened note would otherwise RISE above the used ones by an alias it happens to have.
 * 2. The used files, most used first. A tie falls back to the ranking mode. Only a file whose given name holds the query
 *    unbroken is lifted: a hit on a folder alone would lift whichever note of that folder was opened last, and a link text,
 *    a common alias or scattered letters are too loose a match to stand above a good one.
 * 3. Everything else, in the ranking mode's order.
 *
 * Split into groups rather than folded into the comparator, because the used files are a handful and the rest may be
 * most of the vault: the long sort costs what it did before.
 *
 * @typeParam Candidate - The kind of candidate being ordered.
 * @param params - The candidates and what orders them.
 * @returns A new, ordered array.
 */
export function rankCandidates<Candidate extends UsageRankedCandidate>(params: RankCandidatesParams<Candidate>): Candidate[] {
  const { candidates, usageLevels } = params;
  const compare = createCandidateComparator(params);
  const used = new Map<Candidate, number>();

  for (const candidate of candidates) {
    const level = usageLevels.get(candidate.openTargetPath);

    if (level !== undefined && matchLeafNames(toMatchPathParams(params, candidate)).length > 0) {
      used.set(candidate, level);
    }
  }

  if (used.size === 0) {
    return [...candidates].sort(compare);
  }

  const fullNamePath = findFullNamePath(params, compare);
  const fullNameMatches: Candidate[] = [];
  const usedMatches: [Candidate, number][] = [];
  const otherMatches: Candidate[] = [];

  for (const candidate of candidates) {
    const level = used.get(candidate);

    if (candidate.openTargetPath === fullNamePath) {
      fullNameMatches.push(candidate);
    } else if (level === undefined) {
      otherMatches.push(candidate);
    } else {
      usedMatches.push([candidate, level]);
    }
  }

  return [
    ...fullNameMatches.sort(compare),
    ...usedMatches.sort(([a, levelA], [b, levelB]) => levelB - levelA || compare(a, b)).map(([candidate]) => candidate),
    ...otherMatches.sort(compare)
  ];
}

/**
 * Whether every position the query actually matched came out at least this good.
 *
 * @param match - The match.
 * @param quality - The bar to clear.
 * @returns `true` when no matched position fell below the bar.
 */
function checkEveryMatchedPosition(match: PathMatch, quality: LabelMatchQuality): boolean {
  return match.positions.every((position) => !position || position.quality >= quality);
}

/**
 * Whether the leaf position came out at least this good. A match that never reached the leaf answers
 * `false`, which is what puts it behind every match that did.
 *
 * @param match - The match.
 * @param quality - The bar to clear.
 * @returns `true` when the leaf cleared the bar.
 */
function checkLeaf(match: PathMatch, quality: LabelMatchQuality): boolean {
  return (readLeafMatch(match)?.quality ?? -1) >= quality;
}

function compareByFileProperties(a: RankedCandidate, b: RankedCandidate, lastOpenFileIndexMap: ReadonlyMap<string, number>): number {
  return (lastOpenFileIndexMap.get(a.path) ?? NEVER_OPENED_INDEX) - (lastOpenFileIndexMap.get(b.path) ?? NEVER_OPENED_INDEX)
    // Shallower first, so a note near the top of the vault outranks a deeper one the query fits equally well.
    || countSlashes(a.path) - countSlashes(b.path)
    || a.path.length - b.path.length
    || a.path.localeCompare(b.path);
}

/**
 * How well the query matched, ignoring entirely whether it matched a real name or an alias.
 */
function compareByMatchStrength(a: RankedCandidate, b: RankedCandidate): number {
  return rankFirst(a, b, (candidate) => checkEveryMatchedPosition(candidate.match, LabelMatchQuality.Exact))
    || rankFirst(a, b, (candidate) => checkLeaf(candidate.match, LabelMatchQuality.Exact))
    || rankFirst(a, b, (candidate) => checkEveryMatchedPosition(candidate.match, LabelMatchQuality.Prefix))
    || rankFirst(a, b, (candidate) => checkLeaf(candidate.match, LabelMatchQuality.Prefix))
    // Contiguous over scattered, then the earliest hit, then the summed per-position quality.
    || a.match.gapCount - b.match.gapCount
    || a.match.firstMatchedPositionIndex - b.match.firstMatchedPositionIndex
    || b.match.qualityScore - a.match.qualityScore;
}

function compareByTier(a: RankedCandidate, b: RankedCandidate): number {
  return a.match.tier - b.match.tier;
}

function compareFullNames(a: LeafNameMatch, b: LeafNameMatch): number {
  return b.tokenCount - a.tokenCount || Number(b.isRealName) - Number(a.isRealName);
}

function countSlashes(path: string): number {
  return (path.match(/\//g) ?? []).length;
}

/**
 * Finds the one file whose given name the query typed in full, and that name entitles to stay first.
 *
 * Counted by the file a pick opens, so a folder and its folder note under one name are still one file. The longest name
 * wins, so `meeting notes` means `Meeting notes` rather than `Meetings/Notes`, and a real name wins over an alias.
 *
 * @param params - The candidates and the query.
 * @param compare - The ranking mode's order.
 * @returns The file's path, or `null` when no file or more than one has the name, or when it is only an alias or a title
 *   of a file the ranking mode does not put first.
 */
function findFullNamePath(params: RankCandidatesParams<UsageRankedCandidate>, compare: (a: RankedCandidate, b: RankedCandidate) => number): null | string {
  let best: FullNameMatch[] = [];

  for (const candidate of params.candidates) {
    for (const nameMatch of matchLeafNames(toMatchPathParams(params, candidate))) {
      if (nameMatch.quality !== LabelMatchQuality.Exact) {
        continue;
      }

      const [first] = best;
      const order = first ? compareFullNames(nameMatch, first.nameMatch) : 0;

      if (order < 0) {
        best = [];
      }

      if (order <= 0) {
        best.push({ candidate, nameMatch });
      }
    }
  }

  const [path = null, ...otherPaths] = new Set(best.map(({ candidate }) => candidate.openTargetPath));

  if (path === null || otherPaths.length > 0) {
    return null;
  }

  const isEntitled = best.some(({ candidate, nameMatch }) => nameMatch.isRealName || params.candidates.every((other) => compare(candidate, other) <= 0));
  return isEntitled ? path : null;
}

/**
 * Orders the candidate satisfying `checkCandidate` ahead of the one that does not.
 */
function rankFirst(a: RankedCandidate, b: RankedCandidate, checkCandidate: (candidate: RankedCandidate) => boolean): number {
  return Number(checkCandidate(b)) - Number(checkCandidate(a));
}

function readLeafMatch(match: PathMatch): null | PositionMatch {
  // Any other tier is defined by HOW the leaf matched, so it has one. Asserting says so without leaving a
  // fallback branch nothing can take.
  return match.tier === MatchTier.AncestorOnly
    ? null
    : ensureNonNullable(match.positions.at(-1), 'A match outside the ancestor-only tier has a leaf');
}

function toMatchPathParams(params: RankCandidatesParams<UsageRankedCandidate>, candidate: UsageRankedCandidate): MatchPathParams {
  return { mode: params.segmentMatchMode, positions: candidate.positions, tokens: params.tokens };
}
