import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  describe,
  expect,
  it
} from 'vitest';

import type { RankedCandidate } from './ranking.ts';
import type {
  PathMatch,
  PathPosition,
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
  matchPath,
  MatchTier,
  REAL_NAME_LABEL_SOURCE,
  SegmentMatchMode,
  tokenizeQuery
} from './segment-matcher.ts';

interface BuildCandidateOptions {
  readonly firstMatchedPositionIndex?: number;
  readonly gapCount?: number;
  readonly positions?: readonly (null | PositionMatch)[];
  readonly qualityScore?: number;
  readonly tier?: MatchTier;
}

interface RankParams {
  readonly linkTexts?: Readonly<Record<string, string[]>>;
  readonly mode?: RankingMode;
  readonly names?: Readonly<Record<string, string[]>>;
  readonly openTargets?: Readonly<Record<string, string>>;
  readonly paths: readonly string[];
  readonly query: string;
  readonly segmentMatchMode?: SegmentMatchMode;
  readonly used: Readonly<Record<string, number>>;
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
  it.each([RankingMode.Tiered, RankingMode.LinkPicker])('should keep the order of %s when nothing that matched is used', (mode) => {
    expect(rank({ mode, paths: ['A plan.md', 'Planning.md', 'Plan.md'], query: 'plan', used: { 'Elsewhere.md': 3 } }))
      .toStrictEqual(['Plan.md', 'Planning.md', 'A plan.md']);
  });

  it.each([RankingMode.Tiered, RankingMode.LinkPicker])('should put a used note above a better match under %s', (mode) => {
    expect(rank({ mode, paths: ['Planning.md', 'My plan.md'], query: 'pla', used: { 'My plan.md': 0 } })).toStrictEqual(['My plan.md', 'Planning.md']);
  });

  it('should put the more used note first, and let the match decide between equally used ones', () => {
    expect(rank({ paths: ['My plan.md', 'Planning.md', 'Daily plan.md'], query: 'pla', used: { 'Daily plan.md': 3, 'My plan.md': 0, 'Planning.md': 0 } }))
      .toStrictEqual(['Daily plan.md', 'Planning.md', 'My plan.md']);
  });

  it('should lift a folder by the use of the folder note it opens', () => {
    expect(rank({ openTargets: { 'My plan': 'My plan/!.md' }, paths: ['Planning.md', 'My plan'], query: 'pla', used: { 'My plan/!.md': 0 } }))
      .toStrictEqual(['My plan', 'Planning.md']);
  });

  it('should lift a used note by an alias, though the real name matched only scattered', () => {
    expect(rank({
      names: { 'Release plan.md': ['Reports'] },
      paths: ['Report.md', 'Release plan.md'],
      query: 'rep',
      segmentMatchMode: SegmentMatchMode.Fuzzy,
      used: { 'Release plan.md': 3 }
    })).toStrictEqual(['Release plan.md', 'Report.md']);
  });

  it('should not lift a used note when only its folder, its link text or scattered letters of its name matched', () => {
    expect(
      rank({
        linkTexts: { 'Linked.md': ['plan'] },
        paths: ['Plans/Used.md', 'Linked.md', 'People at noon.md', 'My plan.md'],
        query: 'plan',
        segmentMatchMode: SegmentMatchMode.Fuzzy,
        used: { 'Linked.md': 3, 'People at noon.md': 3, 'Plans/Used.md': 3 }
      })[0]
    ).toBe('My plan.md');
  });

  describe('a name typed in full', () => {
    it('should stay first when no other note has it', () => {
      expect(rank({ paths: ['Planning.md', 'Plan.md'], query: 'plan', used: { 'Planning.md': 3 } })).toStrictEqual(['Plan.md', 'Planning.md']);
    });

    it('should let use decide when several notes have it', () => {
      expect(rank({ paths: ['A/Plan.md', 'B/Plan.md', 'Planning.md'], query: 'plan', used: { 'B/Plan.md': 1, 'Planning.md': 3 } }))
        .toStrictEqual(['Planning.md', 'B/Plan.md', 'A/Plan.md']);
    });

    it('should count a folder and its folder note as one note', () => {
      expect(rank({ openTargets: { Plan: 'Plan/Plan.md' }, paths: ['Planning.md', 'Plan', 'Plan/Plan.md'], query: 'plan', used: { 'Planning.md': 3 } }).at(-1))
        .toBe('Planning.md');
    });

    it('should be seen though a folder above could take its first word', () => {
      expect(rank({
        paths: ['Projects/Project plan.md', 'Old project plan notes.md'],
        query: 'project plan',
        used: { 'Old project plan notes.md': 3 }
      })).toStrictEqual(['Projects/Project plan.md', 'Old project plan notes.md']);
    });

    it('should mean the longest name', () => {
      expect(
        rank({
          paths: ['Meetings/Notes.md', 'Meeting notes.md', 'Meeting/Notes.md', 'Old meeting notes.md'],
          query: 'meeting notes',
          used: { 'Old meeting notes.md': 3 }
        }).slice(0, 2)
      ).toStrictEqual(['Meeting notes.md', 'Old meeting notes.md']);
    });

    it('should not lose to the same alias on another note', () => {
      expect(rank({ names: { 'Minutes.md': ['Plan'] }, paths: ['Minutes.md', 'Plan.md', 'Planning.md'], query: 'plan', used: { 'Planning.md': 3 } })[0]).toBe('Plan.md');
    });

    it('should count as an alias when the note came first already', () => {
      expect(rank({ names: { 'Acme Corp.md': ['Acme'] }, paths: ['Acme Corp.md', 'Old Acme minutes.md'], query: 'acme', used: { 'Old Acme minutes.md': 3 } }))
        .toStrictEqual(['Acme Corp.md', 'Old Acme minutes.md']);
    });

    it('should not raise a note above the used ones by an alias', () => {
      const params = { names: { 'Old.md': ['Plan'] }, paths: ['Planning.md', 'My plan.md', 'Old.md'], query: 'plan', used: { 'My plan.md': 0 } };
      expect(rank(params)).toStrictEqual(['My plan.md', 'Planning.md', 'Old.md']);
      expect(rank({ ...params, mode: RankingMode.LinkPicker })).toStrictEqual(['Old.md', 'My plan.md', 'Planning.md']);
    });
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
  return { match, path };
}

function position(quality: LabelMatchQuality): PositionMatch {
  return { label: 'Label', quality, ranges: [{ length: 5, startIndex: 0 }], source: REAL_NAME_LABEL_SOURCE };
}

/**
 * Matches the query against the paths for real, then ranks what matched.
 */
function rank(params: RankParams): string[] {
  const segmentMatchMode = params.segmentMatchMode ?? SegmentMatchMode.Substring;
  const tokens = tokenizeQuery(params.query);
  const candidates = params.paths.map((path) => {
    const positions: PathPosition[] = path.replace(/\.md$/, '').split('/').map((text) => ({ labels: [{ source: REAL_NAME_LABEL_SOURCE, text }] }));
    const leaf = ensureNonNullable(positions.pop());
    positions.push({
      labels: [
        ...leaf.labels,
        ...(params.names?.[path] ?? []).map((text) => ({ source: ALIAS_LABEL_SOURCE, text })),
        ...(params.linkTexts?.[path] ?? []).map((text) => ({ source: LINK_TEXT_LABEL_SOURCE, text }))
      ]
    });
    const match = ensureNonNullable(matchPath({ mode: segmentMatchMode, positions, tokens }), `${path} does not match`);
    return { match, openTargetPath: params.openTargets?.[path] ?? path, path, positions };
  });

  return rankCandidates({
    candidates,
    lastOpenFileIndexMap: new Map(),
    mode: params.mode ?? RankingMode.Tiered,
    segmentMatchMode,
    tokens,
    usageLevels: new Map(Object.entries(params.used))
  }).map(({ path }) => path);
}

function sortPaths(candidates: RankedCandidate[], mode: RankingMode): string[] {
  const comparator = createCandidateComparator({ lastOpenFileIndexMap: new Map(), mode });
  return [...candidates].sort(comparator).map((candidate) => candidate.path);
}
