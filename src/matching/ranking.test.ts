import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  describe,
  expect,
  it
} from 'vitest';

import type { RankedCandidate } from './ranking.ts';
import type {
  PathMatch,
  PositionMatch
} from './segment-matcher.ts';

import {
  createCandidateComparator,
  rankCandidates,
  RankingMode
} from './ranking.ts';
import {
  ALIAS_LABEL_SOURCE,
  LabelMatchQuality,
  LINK_TEXT_LABEL_SOURCE,
  MatchTier,
  REAL_NAME_LABEL_SOURCE
} from './segment-matcher.ts';

interface BuildCandidateOptions {
  readonly firstMatchedPositionIndex?: number;
  readonly gapCount?: number;
  readonly openTargetPath?: string;
  readonly positions?: readonly (null | PositionMatch)[];
  readonly qualityScore?: number;
  readonly tier?: MatchTier;
}

describe('createCandidateComparator', () => {
  describe('Tiered', () => {
    it('should put a real-name match ahead of one that needed an alias, however well the alias matched', () => {
      const realName = buildCandidate('Real.md', { positions: [position(LabelMatchQuality.Substring)], tier: MatchTier.RealNamesOnly });
      const alias = buildCandidate('Alias.md', { positions: [position(LabelMatchQuality.Exact)], tier: MatchTier.LeafAlias });
      expect(sortPaths([alias, realName], RankingMode.Tiered)).toStrictEqual(['Real.md', 'Alias.md']);
    });

    it('should prefer a contiguous match to a scattered one inside the same tier', () => {
      const contiguous = buildCandidate('Contiguous.md', { gapCount: 0 });
      const scattered = buildCandidate('Scattered.md', { gapCount: 2 });
      expect(sortPaths([scattered, contiguous], RankingMode.Tiered)).toStrictEqual(['Contiguous.md', 'Scattered.md']);
    });

    it('should prefer the earlier match position when the gaps tie', () => {
      const early = buildCandidate('Early.md', { firstMatchedPositionIndex: 0 });
      const late = buildCandidate('Late.md', { firstMatchedPositionIndex: 3 });
      expect(sortPaths([late, early], RankingMode.Tiered)).toStrictEqual(['Early.md', 'Late.md']);
    });

    it('should prefer the higher summed quality when everything above it ties', () => {
      const better = buildCandidate('Better.md', { qualityScore: 6 });
      const worse = buildCandidate('Worse.md', { qualityScore: 2 });
      expect(sortPaths([worse, better], RankingMode.Tiered)).toStrictEqual(['Better.md', 'Worse.md']);
    });
  });

  describe('LinkPicker', () => {
    it('should put the stronger match first even when it needed an alias', () => {
      const realName = buildCandidate('Real.md', { positions: [position(LabelMatchQuality.Substring)], tier: MatchTier.RealNamesOnly });
      const alias = buildCandidate('Alias.md', { positions: [position(LabelMatchQuality.Exact)], tier: MatchTier.LeafAlias });
      expect(sortPaths([realName, alias], RankingMode.LinkPicker)).toStrictEqual(['Alias.md', 'Real.md']);
    });

    it('should still fall back to the tier once the match strength ties exactly', () => {
      const realName = buildCandidate('Real.md', { tier: MatchTier.RealNamesOnly });
      const alias = buildCandidate('Alias.md', { tier: MatchTier.LeafAlias });
      expect(sortPaths([alias, realName], RankingMode.LinkPicker)).toStrictEqual(['Real.md', 'Alias.md']);
    });

    it('should prefer an exact leaf over an exact ancestor with a weaker leaf', () => {
      const exactLeaf = buildCandidate('ExactLeaf.md', { positions: [position(LabelMatchQuality.Prefix), position(LabelMatchQuality.Exact)] });
      const exactAncestor = buildCandidate('ExactAncestor.md', { positions: [position(LabelMatchQuality.Exact), position(LabelMatchQuality.Prefix)] });
      expect(sortPaths([exactAncestor, exactLeaf], RankingMode.LinkPicker)).toStrictEqual(['ExactLeaf.md', 'ExactAncestor.md']);
    });

    it('should fall through to the file properties when the match is identical', () => {
      const first = buildCandidate('Alpha.md');
      const second = buildCandidate('Bravo.md');
      expect(sortPaths([second, first], RankingMode.LinkPicker)).toStrictEqual(['Alpha.md', 'Bravo.md']);
    });

    it('should rank a match that never reached the leaf behind one that did', () => {
      const reachedLeaf = buildCandidate('Leaf.md', { positions: [position(LabelMatchQuality.Prefix)], tier: MatchTier.RealNamesOnly });
      const ancestorOnly = buildCandidate('Ancestor.md', { positions: [position(LabelMatchQuality.Prefix), null], tier: MatchTier.AncestorOnly });
      expect(sortPaths([ancestorOnly, reachedLeaf], RankingMode.LinkPicker)).toStrictEqual(['Leaf.md', 'Ancestor.md']);
    });
  });

  describe('the tiebreaks both modes share', () => {
    it('should prefer a recently-opened file', () => {
      const recent = buildCandidate('Recent.md');
      const cold = buildCandidate('Cold.md');
      const comparator = createCandidateComparator({
        lastOpenFileIndexMap: new Map([['Recent.md', 0]]),
        mode: RankingMode.Tiered
      });
      expect([cold, recent].sort(comparator).map((candidate) => candidate.path)).toStrictEqual(['Recent.md', 'Cold.md']);
    });

    it('should prefer the shallower path, then the shorter one, then alphabetical order', () => {
      const shallow = buildCandidate('Bravo.md');
      const deep = buildCandidate('Alpha/Bravo.md');
      const longer = buildCandidate('Bravo Charlie.md');
      const alphabetical = buildCandidate('Alpha.md');
      expect(sortPaths([deep, longer, shallow, alphabetical], RankingMode.Tiered))
        .toStrictEqual(['Alpha.md', 'Bravo.md', 'Bravo Charlie.md', 'Alpha/Bravo.md']);
    });
  });

  it('should throw on a mode that is not one of its members', () => {
    const comparator = createCandidateComparator({ lastOpenFileIndexMap: new Map(), mode: castTo<RankingMode>('Nonsense') });
    expect(() => comparator(buildCandidate('A.md'), buildCandidate('B.md'))).toThrow();
  });
});

describe('rankCandidates', () => {
  const prefix = { positions: [position(LabelMatchQuality.Prefix)], qualityScore: LabelMatchQuality.Prefix };
  const aliasInFull = { positions: [{ ...position(LabelMatchQuality.Exact), source: ALIAS_LABEL_SOURCE }], tier: MatchTier.LeafAlias };
  const substring = { positions: [position(LabelMatchQuality.Substring)], qualityScore: LabelMatchQuality.Substring };

  it.each([RankingMode.Tiered, RankingMode.LinkPicker])('should keep the order of %s when nothing that matched is used', (mode) => {
    const candidates = [buildCandidate('Weak.md', substring), buildCandidate('Strong.md', prefix), buildCandidate('Exact.md')];
    expect(rankPaths(candidates, [['Elsewhere.md', 3]], mode)).toStrictEqual(['Exact.md', 'Strong.md', 'Weak.md']);
  });

  it.each([RankingMode.Tiered, RankingMode.LinkPicker])('should put a used note above a better match under %s', (mode) => {
    const candidates = [buildCandidate('Old.md', prefix), buildCandidate('Used.md', substring)];
    expect(rankPaths(candidates, [['Used.md', 0]], mode)).toStrictEqual(['Used.md', 'Old.md']);
  });

  it('should put the more used note first, and let the match decide between equally used ones', () => {
    const candidates = [buildCandidate('Weak.md', substring), buildCandidate('Strong.md', prefix), buildCandidate('Daily.md', substring)];
    expect(rankPaths(candidates, [['Weak.md', 0], ['Strong.md', 0], ['Daily.md', 3]])).toStrictEqual(['Daily.md', 'Strong.md', 'Weak.md']);
  });

  it('should keep a note first when its name was typed in full and no other note has it', () => {
    const candidates = [buildCandidate('Used.md', prefix), buildCandidate('Old.md')];
    expect(rankPaths(candidates, [['Used.md', 3]])).toStrictEqual(['Old.md', 'Used.md']);
  });

  it('should keep a note first when its alias was typed in full and it came first already', () => {
    const candidates = [buildCandidate('Used.md', { ...prefix, tier: MatchTier.LeafAlias }), buildCandidate('Old.md', aliasInFull)];
    expect(rankPaths(candidates, [['Used.md', 3]])).toStrictEqual(['Old.md', 'Used.md']);
  });

  it('should not raise a note above the used ones by an alias typed in full', () => {
    const candidates = [buildCandidate('Real.md', prefix), buildCandidate('Used.md', substring), buildCandidate('Old.md', aliasInFull)];
    expect(rankPaths(candidates, [['Used.md', 0]])).toStrictEqual(['Used.md', 'Real.md', 'Old.md']);
    expect(rankPaths(candidates, [['Used.md', 0]], RankingMode.LinkPicker)).toStrictEqual(['Old.md', 'Used.md', 'Real.md']);
  });

  it('should let use decide when several notes have the name typed in full', () => {
    const candidates = [buildCandidate('A/Same.md'), buildCandidate('B/Same.md'), buildCandidate('Used.md', prefix)];
    expect(rankPaths(candidates, [['Used.md', 3], ['B/Same.md', 1]])).toStrictEqual(['Used.md', 'B/Same.md', 'A/Same.md']);
  });

  it('should count a folder and its folder note as one note with the name', () => {
    const candidates = [buildCandidate('Used.md', prefix), buildCandidate('Old', { openTargetPath: 'Old/Old.md' }), buildCandidate('Old/Old.md')];
    expect(rankPaths(candidates, [['Used.md', 3]])).toStrictEqual(['Old', 'Old/Old.md', 'Used.md']);
  });

  it('should lift a folder by the use of the folder note it opens', () => {
    const candidates = [buildCandidate('Old.md', prefix), buildCandidate('Used', { ...substring, openTargetPath: 'Used/!.md' })];
    expect(rankPaths(candidates, [['Used/!.md', 0]])).toStrictEqual(['Used', 'Old.md']);
  });

  it.each([
    ['only a folder above it matched', { positions: [position(LabelMatchQuality.Exact), null], tier: MatchTier.AncestorOnly }],
    ['its letters matched only scattered', { positions: [position(LabelMatchQuality.Subsequence)] }],
    ['only a link text matched', { positions: [{ ...position(LabelMatchQuality.Exact), source: LINK_TEXT_LABEL_SOURCE }], tier: MatchTier.LeafLinkText }]
  ])('should not lift a used note when %s', (_reason, options) => {
    const candidates = [buildCandidate('Used.md', options), buildCandidate('Old.md', prefix)];
    expect(rankPaths(candidates, [['Used.md', 3]], RankingMode.Tiered)).toStrictEqual(
      sortPaths(candidates, RankingMode.Tiered)
    );
  });
});

function buildCandidate(path: string, options: BuildCandidateOptions = {}): RankedCandidate {
  const match: PathMatch = {
    firstMatchedPositionIndex: options.firstMatchedPositionIndex ?? 0,
    gapCount: options.gapCount ?? 0,
    positions: options.positions ?? [position(LabelMatchQuality.Exact)],
    qualityScore: options.qualityScore ?? LabelMatchQuality.Exact,
    tier: options.tier ?? MatchTier.RealNamesOnly
  };
  return { match, openTargetPath: options.openTargetPath ?? path, path };
}

function position(quality: LabelMatchQuality): PositionMatch {
  return { label: 'Label', quality, ranges: [{ length: 5, startIndex: 0 }], source: REAL_NAME_LABEL_SOURCE };
}

function rankPaths(candidates: RankedCandidate[], usageLevels: [string, number][], mode = RankingMode.Tiered): string[] {
  return rankCandidates({ candidates, lastOpenFileIndexMap: new Map(), mode, usageLevels: new Map(usageLevels) }).map(({ path }) => path);
}

function sortPaths(candidates: RankedCandidate[], mode: RankingMode): string[] {
  const comparator = createCandidateComparator({ lastOpenFileIndexMap: new Map(), mode });
  return [...candidates].sort(comparator).map((candidate) => candidate.path);
}
