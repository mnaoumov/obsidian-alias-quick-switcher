import type {
  App,
  Hotkey,
  TAbstractFile,
  TFile,
  TFolder
} from 'obsidian';

import { MARKDOWN_FILE_EXTENSION } from '@mnaoumov/obsidian-lib/file-system';
import { formatHotkey } from '@mnaoumov/obsidian-lib/hotkey';
import { PathSettings } from '@mnaoumov/obsidian-lib/path-settings';
import { addPluginCssClasses } from '@mnaoumov/obsidian-lib/plugin/plugin-context';
import { invokeAsyncSafely } from '@mnaoumov/typescript-lib/async';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  Platform,
  setIcon,
  SuggestModal
} from 'obsidian';

import type { LabelIndex } from '../label-index/label-index.ts';
import type {
  RankingMode,
  UsageRankedCandidate
} from '../matching/ranking.ts';
import type {
  Label,
  LabelSource,
  PathMatch,
  PathPosition,
  QueryToken
} from '../matching/segment-matcher.ts';
import type {
  PropertyFilterContext,
  PropertyValueCount
} from '../property-query/property-filter.ts';
import type { PropertyQuery } from '../property-query/property-query-parser.ts';

import { rankCandidates } from '../matching/ranking.ts';
import {
  checkIsAliasLike,
  LabelSourceKind,
  matchPath,
  SegmentMatchMode,
  tokenizeQuery
} from '../matching/segment-matcher.ts';
import {
  DefaultFilters,
  formatHiddenCount
} from '../property-query/default-filters.ts';
import { createPropertyFilterContext } from '../property-query/property-filter-context.ts';
import {
  checkPropertyQuery,
  collectPropertyValues
} from '../property-query/property-filter.ts';
import {
  parsePropertyQuery,
  quoteValue
} from '../property-query/property-query-parser.ts';

/**
 * The last row of a list the default filters hid something from. Picking it shows what they hid and keeps the
 * switcher open.
 */
export interface HiddenNotesRow {
  /**
   * How many notes the query finds that the filters hide.
   */
  readonly hiddenCount: number;
}

/**
 * A row that completes the property value being typed instead of opening a note. Picking it rewrites the
 * query and keeps the switcher open.
 */
export interface PropertyValueCompletion {
  /**
   * The whole query the pick turns the input into.
   */
  readonly completion: string;

  /**
   * How many notes hold the value.
   */
  readonly count: number;

  /**
   * The key as the user typed it.
   */
  readonly keySource: string;

  /**
   * The value offered.
   */
  readonly value: string;
}

/**
 * One thing the switcher can offer.
 */
export interface Suggestion {
  /**
   * The candidate behind the row, carrying its positions and the file a pick opens.
   */
  readonly candidate: Candidate;

  /**
   * How the query lay over the candidate, or `null` for the recently-opened list an empty query shows.
   */
  readonly match: null | PathMatch;

  /**
   * The candidate's own vault-relative path — the folder's path for a folder row.
   */
  readonly path: string;
}

/**
 * Any row the switcher shows.
 */
export type SwitcherRow = HiddenNotesRow | PropertyValueCompletion | Suggestion;

/**
 * What the switcher reads out of the plugin's settings. Declared in full rather than derived from the
 * settings class, so the modal states its own needs and accepts the deep-readonly copy the settings
 * component hands out.
 */
export interface SwitcherSettings {
  /**
   * Property terms every query is held to, unless it names their property itself.
   */
  readonly defaultFilters: readonly string[];

  /**
   * Paths matching any of these are never offered.
   */
  readonly excludedPathPatterns: readonly string[];

  /**
   * Property terms like {@link SwitcherSettings.defaultFilters}, but a note that fails one is listed below all the others.
   */
  readonly listLastFilters: readonly string[];

  /**
   * Which order results are shown in.
   */
  readonly rankingMode: RankingMode;

  /**
   * How many recently-opened files rank above the rest on a tie.
   */
  readonly recentFilesBoostCount: number;

  /**
   * How one query segment is tested against one name.
   */
  readonly segmentMatchMode: SegmentMatchMode;

  /**
   * Whether folders are offered, opening their folder note.
   */
  readonly shouldIncludeFolders: boolean;

  /**
   * Whether files that are not markdown notes are offered.
   */
  readonly shouldIncludeNonMarkdownFiles: boolean;
}

interface AliasQuickSwitcherModalConstructorParams {
  readonly app: App;
  readonly labelIndex: LabelIndex;

  /**
   * The files the user opened, last opened first. Empty while the `Rank notes you use first` setting is off.
   */
  readonly openedPaths: readonly string[];

  readonly settings: SwitcherSettings;

  /**
   * How much each file is used, by path. Empty while the `Rank notes you use first` setting is off.
   */
  readonly usageLevels: ReadonlyMap<string, number>;
}

/**
 * One thing the switcher may offer, with everything a keystroke needs already computed.
 *
 * Built once when the modal opens rather than per keystroke: at the scale this plugin was measured against
 * that is 36,315 of these, and rebuilding them on every key press is the difference between a switcher and
 * a stutter.
 */
interface Candidate {
  /**
   * The names the user's common aliases give this candidate, lower-cased and joined, for the pre-filter. Apart from
   * {@link Candidate.haystack}, because they are guesses, and an excluded word must not drop a note by a guess. Empty for
   * nearly every candidate.
   */
  readonly commonAliasHaystack: string;

  /**
   * The path as the SECOND LINE shows it — the real path with the markdown extension dropped, the way
   * Obsidian drops it everywhere else, and kept on any other file type where it is load-bearing.
   * Distinct from {@link Candidate.path}, which is what a pick opens, and from
   * {@link Candidate.plainPath}, which is what the rendering is compared against.
   */
  readonly displayPath: string;

  /**
   * Every name written for this candidate, lower-cased and joined, for the pre-filter and the excluded words.
   */
  readonly haystack: string;

  readonly isFolder: boolean;

  /**
   * The file a pick opens — the folder note itself, for a folder row.
   */
  readonly openTarget: TFile;

  readonly path: string;

  /**
   * The candidate's path rendered from real names alone, which is what the row shows when nothing about
   * the match differs from it. Compared against rather than {@link Candidate.path} because the path
   * carries an extension and the rendering never does — comparing the two would put a redundant second
   * line under EVERY row.
   */
  readonly plainPath: string;

  /**
   * The candidate's path positions, outermost first.
   */
  readonly positions: readonly PathPosition[];
}

type CandidateFilter = (candidate: Candidate) => boolean;

/**
 * Where a candidate the query finds goes.
 */
interface CandidatePlacement {
  /**
   * Whether it is listed below all the others.
   */
  readonly checkIsLast: CandidateFilter;

  /**
   * Whether it is listed at all. One the default filters hide is counted instead.
   */
  readonly checkIsListed: CandidateFilter;
}

/**
 * A {@link Suggestion} that actually matched, so it can be ordered.
 */
interface MatchedSuggestion extends UsageRankedCandidate {
  readonly candidate: Candidate;
}

/**
 * One marker on a row, saying which kind of name satisfied a position.
 */
interface SourceFlair {
  /**
   * The tooltip, which Obsidian shows on hover and — since the trigger is `pointerover` — on a touch and
   * hold as well, so the marker is readable on a phone too.
   */
  readonly ariaLabel: string;

  /**
   * The icon to draw inside the flair.
   */
  readonly iconId: string;
}

/**
 * The marker Obsidian puts beside the `aliases` property in its Properties UI, and on an alias hit in its
 * own switcher. Kept verbatim so a plain alias row here is the row the built-in already renders.
 */
const ALIAS_FLAIR_ICON_ID = 'lucide-forward';

/**
 * The marker for a link text: Lucide's plain link glyph. The text that matched is already the row's title, so the
 * marker only has to say that it was a link's text, and the tooltip says so in words.
 */
const LINK_TEXT_FLAIR_ICON_ID = 'lucide-link';

/**
 * The marker Obsidian puts beside a `text`-typed property in its Properties UI, which is what a title is.
 * One glyph covers EVERY configured property: arbitrary property names cannot map to meaningful glyphs, so
 * the symbol answers alias-versus-property and the tooltip answers which property.
 */
const PROPERTY_FLAIR_ICON_ID = 'lucide-text';

/**
 * Shows the notes the default filters hide, for the rest of the switcher session.
 */
const SHOW_HIDDEN_HOTKEY: Hotkey = { key: 'D', modifiers: ['Mod'] };

/**
 * How many rows the modal shows. Obsidian's own switcher settles on a list of this order, and a longer one
 * is scrolling rather than choosing.
 */
const SUGGESTION_LIMIT = 50;

/**
 * Sorts below every real usage level. Finite, because the levels are subtracted.
 */
const UNUSED_LEVEL = Number.MIN_SAFE_INTEGER;

/**
 * How many values a property term offers to complete while its value is typed. Enough to pick from without
 * pushing every note row below the fold.
 */
const VALUE_COMPLETION_LIMIT = 8;

/**
 * The switcher itself.
 *
 * A plain {@link SuggestModal}, following `obsidian-link-picker`'s picker rather than subclassing
 * Obsidian's internal `QuickSwitcherModal`: the built-in switcher is never patched, never subclassed and
 * never rebound, so this is a second switcher the user opts into rather than a replacement of the one
 * their muscle memory already knows.
 */
export class AliasQuickSwitcherModal extends SuggestModal<SwitcherRow> {
  private candidates: readonly Candidate[] = [];
  private candidatesByPath = new Map<string, Candidate>();
  private excludedPaths = new PathSettings();
  private hidingFilters: DefaultFilters;
  private readonly labelIndex: LabelIndex;
  private readonly lastOpenFileIndexMap = new Map<string, number>();
  private listLastFilters: DefaultFilters;
  private readonly openedPaths: readonly string[];
  private readonly propertyFilterContext: PropertyFilterContext;

  /**
   * The values each typed key holds across the vault, collected once per key per switcher session rather
   * than once per keystroke.
   */
  private readonly propertyValuesByKey = new Map<string, readonly PropertyValueCount[]>();

  private readonly settings: SwitcherSettings;

  /**
   * Set once the user asks for the notes the default filters hide, and kept until the switcher closes.
   */
  private shouldShowHidden = false;

  private readonly usageLevels: ReadonlyMap<string, number>;

  public constructor(params: AliasQuickSwitcherModalConstructorParams) {
    super(params.app);
    this.labelIndex = params.labelIndex;
    this.openedPaths = params.openedPaths;
    this.propertyFilterContext = createPropertyFilterContext(params.app, params.labelIndex);
    this.settings = params.settings;
    this.usageLevels = params.usageLevels;
    this.hidingFilters = this.createDefaultFilters(this.settings.defaultFilters);
    this.listLastFilters = this.createDefaultFilters(this.settings.listLastFilters);

    addPluginCssClasses(this.containerEl, 'alias-quick-switcher-modal');
    this.setPlaceholder('Type a path, an alias, or any mixture of the two');
    this.limit = SUGGESTION_LIMIT;
    this.scope.register(SHOW_HIDDEN_HOTKEY.modifiers, SHOW_HIDDEN_HOTKEY.key, () => {
      this.showHidden();
      return false;
    });
  }

  public getSuggestions(query: string): SwitcherRow[] {
    const propertyQuery = parsePropertyQuery(query);

    // The excluded words are a filter over the candidates, applied before any matching, so the segment matcher
    // and its DP state never see them.
    const { excludedWords } = propertyQuery;
    const candidates = excludedWords.length === 0
      ? this.candidates
      : this.candidates.filter((candidate) => excludedWords.every((word) => !candidate.haystack.includes(word)));

    const checkIsHidden = this.hidingFilters.createFailureChecker(propertyQuery);
    const checkIsLast = this.listLastFilters.createFailureChecker(propertyQuery);
    const hiddenPaths = new Set<string>();
    const placement: CandidatePlacement = {
      checkIsLast: (candidate) => checkIsLast(candidate.openTarget),
      checkIsListed: (candidate) => {
        if (!checkIsHidden(candidate.openTarget)) {
          return true;
        }

        // By the file a pick opens, so a folder note found both as a file and as its folder counts once.
        hiddenPaths.add(candidate.openTarget.path);
        return this.shouldShowHidden;
      }
    };

    const completionRows: SwitcherRow[] = [];
    const revealedRows: SwitcherRow[] = [];
    const listedRows: SwitcherRow[] = [];
    const lastRows: SwitcherRow[] = [];

    for (const row of this.collectRows(query, propertyQuery, candidates, placement)) {
      if (!checkIsNoteRow(row)) {
        completionRows.push(row);
      } else if (hiddenPaths.has(row.candidate.openTarget.path)) {
        revealedRows.push(row);
      } else {
        (placement.checkIsLast(row.candidate) ? lastRows : listedRows).push(row);
      }
    }

    // The revealed notes come first, right under any completion: left in their own order, those below the limit would
    // still not be seen.
    const rows = [...completionRows, ...revealedRows, ...listedRows, ...lastRows];

    // Kept inside the limit the base class cuts the list at, or a long list would lose the row.
    return this.shouldShowHidden || hiddenPaths.size === 0 ? rows : [...rows.slice(0, SUGGESTION_LIMIT - 1), { hiddenCount: hiddenPaths.size }];
  }

  public onChooseSuggestion(row: SwitcherRow, event_: KeyboardEvent | MouseEvent): void {
    if (!checkIsNoteRow(row)) {
      return;
    }

    const shouldOpenInNewLeaf = event_.ctrlKey || event_.metaKey;
    invokeAsyncSafely(async () => {
      await this.app.workspace.getLeaf(shouldOpenInNewLeaf).openFile(row.candidate.openTarget);
    });
  }

  public override onOpen(): void {
    this.excludedPaths = new PathSettings();
    this.excludedPaths.excludePaths = [...this.settings.excludedPathPatterns];
    this.hidingFilters = this.createDefaultFilters(this.settings.defaultFilters);
    this.listLastFilters = this.createDefaultFilters(this.settings.listLastFilters);
    this.shouldShowHidden = false;
    this.propertyValuesByKey.clear();
    this.rememberRecentFiles();
    this.candidates = this.buildCandidates();
    this.candidatesByPath = new Map(this.candidates.map((candidate) => [candidate.path, candidate]));
    super.onOpen();
  }

  public renderSuggestion(row: SwitcherRow, el: HTMLElement): void {
    el.empty();

    // The row is the BUILT-IN switcher's own shape, measured off it rather than guessed at: a
    // `mod-complex` item holding `suggestion-content` > `suggestion-title` + `suggestion-note`, with the
    // alias marker in `suggestion-aux` > `suggestion-flair`. Obsidian already renders an alias hit that
    // way, so reusing the structure means this switcher inherits its styling — and every theme's — rather
    // than carrying a private copy that no theme has ever seen.
    el.addClass('mod-complex');

    if (checkIsValueCompletion(row)) {
      renderValueCompletion(row, el);
      return;
    }

    if (!checkIsNoteRow(row)) {
      renderHiddenNotesRow(row, el);
      return;
    }

    this.renderNoteSuggestion(row, el);
  }

  /**
   * Picking a value completion rewrites the query instead of closing the switcher, so the user goes straight on
   * to the notes the completed term finds. Picking the hidden-notes row lists them in place.
   *
   * @param row - The picked row.
   * @param event_ - The pick.
   */
  public override selectSuggestion(row: SwitcherRow, event_: KeyboardEvent | MouseEvent): void {
    if (checkIsNoteRow(row)) {
      super.selectSuggestion(row, event_);
      return;
    }

    if (!checkIsValueCompletion(row)) {
      this.showHidden();
      return;
    }

    this.inputEl.value = row.completion;
    this.inputEl.dispatchEvent(new Event('input'));
  }

  private buildAncestorPositions(abstractFile: TAbstractFile): PathPosition[] {
    const ancestors: TFolder[] = [];

    // The vault root is the one folder with no parent, and it is not a position: no query segment can name
    // it, because it contributes nothing to any vault-relative path.
    let current = abstractFile.parent;
    while (current?.parent) {
      ancestors.unshift(current);
      current = current.parent;
    }

    return ancestors.map((ancestor) => ({ labels: this.labelIndex.getFolderLabels(ancestor) }));
  }

  private buildCandidates(): Candidate[] {
    const candidates: Candidate[] = [];

    // Asked for by type rather than filtered out of `getAllLoadedFiles()`, so neither loop carries a
    // "this is not the other kind" guard that nothing can ever take.
    const files = this.app.vault.getFiles();
    const commonAliasLabelsByPath = this.labelIndex.getCommonAliasLabels(files);

    for (const file of files) {
      const candidate = this.buildFileCandidate(file, commonAliasLabelsByPath.get(file.path) ?? []);

      if (candidate) {
        candidates.push(candidate);
      }
    }

    if (this.settings.shouldIncludeFolders) {
      for (const folder of this.app.vault.getAllFolders()) {
        const candidate = this.buildFolderCandidate(folder);

        if (candidate) {
          candidates.push(candidate);
        }
      }
    }

    return candidates;
  }

  private buildFileCandidate(file: TFile, commonAliasLabels: readonly Label[]): Candidate | null {
    if (this.excludedPaths.isPathIgnored(file.path)) {
      return null;
    }

    if (!this.settings.shouldIncludeNonMarkdownFiles && file.extension !== MARKDOWN_FILE_EXTENSION) {
      return null;
    }

    const ancestorPositions = this.buildAncestorPositions(file);
    const writtenLabels = this.labelIndex.getFileLabels(file);
    const positions = [...ancestorPositions, { labels: [...writtenLabels, ...commonAliasLabels] }];
    const plainPath = buildPlainPath(positions);
    return {
      commonAliasHaystack: joinTexts(commonAliasLabels.map((label) => label.text)),
      // A note's extension is noise the built-in never shows; any other file's is what tells the user
      // what they are about to open, so it stays. `plainPath` is already the path minus the extension —
      // its leaf position is the file's basename — which is what makes this a choice rather than a strip.
      displayPath: file.extension === MARKDOWN_FILE_EXTENSION ? plainPath : file.path,
      haystack: buildHaystack(file.path, [...ancestorPositions, { labels: writtenLabels }]),
      isFolder: false,
      openTarget: file,
      path: file.path,
      plainPath,
      positions
    };
  }

  private buildFolderCandidate(folder: TFolder): Candidate | null {
    // A folder-only entry (one ending in `/`) matches the folder itself only when told it is a folder.
    if (this.excludedPaths.isPathIgnored(folder.path, true)) {
      return null;
    }

    const folderNote = this.labelIndex.resolveFolderNote(folder);

    // A folder with no folder note is not offered. Picking it would have nothing to open, and resolving
    // must never create the note that would give it something.
    if (!folderNote) {
      return null;
    }

    const positions = [...this.buildAncestorPositions(folder), { labels: this.labelIndex.getFolderLabels(folder) }];
    return {
      // The folder note's own row offers them. On a folder they would lift every note inside it by a guess.
      commonAliasHaystack: '',
      // A folder has no extension to drop, so the two are the same string.
      displayPath: folder.path,
      haystack: buildHaystack(folder.path, positions),
      isFolder: true,
      openTarget: folderNote,
      path: folder.path,
      plainPath: buildPlainPath(positions),
      positions
    };
  }

  /**
   * The notes a query with property terms finds.
   *
   * With no path text beside the terms, every note the terms find is listed: the used ones first while the setting asks
   * for that, then the recently opened, then by path. Folder rows are left out there, because the folder note's own row already stands for it.
   *
   * @param candidates - The candidates the excluded words left.
   * @param propertyQuery - The parsed query.
   * @param placement - Where a note the query finds goes.
   * @returns The note rows.
   */
  private collectPropertySuggestions(candidates: readonly Candidate[], propertyQuery: PropertyQuery, placement: CandidatePlacement): Suggestion[] {
    const filtered = candidates.filter((candidate) => checkPropertyQuery({ context: this.propertyFilterContext, file: candidate.openTarget, query: propertyQuery }));
    const tokens = tokenizeQuery(propertyQuery.pathQuery);

    return tokens.length > 0 ? this.matchCandidates(filtered, tokens, placement) : filtered
      .filter((candidate) => !candidate.isFolder && placement.checkIsListed(candidate))
      .sort((left, right) =>
        (this.usageLevels.get(right.path) ?? UNUSED_LEVEL) - (this.usageLevels.get(left.path) ?? UNUSED_LEVEL)
        || (this.lastOpenFileIndexMap.get(left.path) ?? Infinity) - (this.lastOpenFileIndexMap.get(right.path) ?? Infinity)
        || left.path.localeCompare(right.path)
      )
      .map((candidate) => ({ candidate, match: null, path: candidate.path }));
  }

  /**
   * The recently-opened list an empty path query shows, less what the excluded words drop.
   *
   * Obsidian's own list, with the files the user really opened before it while the setting that records them is on:
   * Obsidian also puts every file created in the vault at its top. The file open now is left out of those, because
   * Obsidian lists a file only once the user leaves it, and that is what makes Enter on an empty query go back.
   *
   * @param candidates - The candidates the excluded words left.
   * @param checkIsListed - Whether a recent note is listed.
   * @returns The recent rows, most recent first.
   */
  private collectRecentSuggestions(candidates: readonly Candidate[], checkIsListed: CandidateFilter): Suggestion[] {
    const suggestions: Suggestion[] = [];
    const candidatesByPath = candidates === this.candidates ? this.candidatesByPath : new Map(candidates.map((candidate) => [candidate.path, candidate]));
    const seenPaths = new Set<string>();
    const activePath = this.app.workspace.getActiveFile()?.path;
    const openedPaths = this.openedPaths.filter((path) => path !== activePath);

    // A map rather than a scan per recent path: the candidate list is the whole vault, and the recent list
    // is walked on every open. The base class caps what is rendered, so nothing is capped here.
    for (const path of [...openedPaths, ...this.app.workspace.recentFileTracker.lastOpenFiles]) {
      const candidate = candidatesByPath.get(path);

      if (!candidate || seenPaths.has(path)) {
        continue;
      }

      seenPaths.add(path);

      if (checkIsListed(candidate)) {
        suggestions.push({ candidate, match: null, path: candidate.path });
      }
    }

    return suggestions;
  }

  private collectRows(query: string, propertyQuery: PropertyQuery, candidates: readonly Candidate[], placement: CandidatePlacement): SwitcherRow[] {
    if (propertyQuery.groups.length === 0) {
      const tokens = tokenizeQuery(propertyQuery.pathQuery);
      return tokens.length === 0 ? this.collectRecentSuggestions(candidates, placement.checkIsListed) : this.matchCandidates(candidates, tokens, placement);
    }

    return [...this.collectValueCompletions(query, propertyQuery), ...this.collectPropertySuggestions(candidates, propertyQuery, placement)];
  }

  /**
   * Offers values for the property term whose value is being typed.
   *
   * @param query - The query as typed.
   * @param propertyQuery - The parsed query.
   * @returns The completion rows, most common value first.
   */
  private collectValueCompletions(query: string, propertyQuery: PropertyQuery): PropertyValueCompletion[] {
    const openValueTerm = propertyQuery.openValueTerm;

    if (!openValueTerm) {
      return [];
    }

    let values = this.propertyValuesByKey.get(openValueTerm.keySource);

    if (!values) {
      values = collectPropertyValues({
        context: this.propertyFilterContext,
        files: this.candidates.filter((candidate) => !candidate.isFolder).map((candidate) => candidate.openTarget),
        keyPattern: ensureNonNullable(propertyQuery.groups.at(-1)?.at(-1), 'An open value term is always the last term read').key
      });
      this.propertyValuesByKey.set(openValueTerm.keySource, values);
    }

    const partialValue = openValueTerm.partialValue.toLowerCase();
    const prefix = query.slice(0, openValueTerm.startIndex);

    return values
      .filter(({ value }) => value.toLowerCase().includes(partialValue))
      .slice(0, VALUE_COMPLETION_LIMIT)
      .map(({ count, value }) => ({
        completion: `${prefix}[${openValueTerm.keySource}:${quoteValue(value)}] `,
        count,
        keySource: openValueTerm.keySource,
        value
      }));
  }

  private createDefaultFilters(filters: readonly string[]): DefaultFilters {
    return new DefaultFilters({ context: this.propertyFilterContext, filters });
  }

  private matchCandidates(candidates: readonly Candidate[], tokens: readonly QueryToken[], placement: CandidatePlacement): Suggestion[] {
    const mode = this.settings.segmentMatchMode;
    const matched: MatchedSuggestion[] = [];
    const matchedLast: MatchedSuggestion[] = [];

    for (const candidate of candidates) {
      if (!checkHaystack(candidate, tokens, mode)) {
        continue;
      }

      const match = matchPath({ mode, positions: candidate.positions, tokens });

      // Hidden before the ranking, so a note the user cannot see never decides the order of the ones they can.
      if (match && placement.checkIsListed(candidate)) {
        (placement.checkIsLast(candidate) ? matchedLast : matched).push({ candidate, match, openTargetPath: candidate.openTarget.path, path: candidate.path, positions: candidate.positions });
      }
    }

    // Ranked apart rather than moved afterwards, so a note listed last never decides the order of the others: an ended
    // `Team meeting` would otherwise stop the current one from being the only file with that name.
    return deduplicateByOpenTarget([matched, matchedLast].flatMap((group) =>
      rankCandidates({
        candidates: group,
        lastOpenFileIndexMap: this.lastOpenFileIndexMap,
        mode: this.settings.rankingMode,
        segmentMatchMode: mode,
        tokens,
        usageLevels: this.usageLevels
      })
    ));
  }

  private rememberRecentFiles(): void {
    this.lastOpenFileIndexMap.clear();
    const recentPaths = this.app.workspace.recentFileTracker.lastOpenFiles.slice(0, this.settings.recentFilesBoostCount);

    for (const [index, recentPath] of recentPaths.entries()) {
      if (!this.lastOpenFileIndexMap.has(recentPath)) {
        this.lastOpenFileIndexMap.set(recentPath, index);
      }
    }
  }

  /**
   * Renders one row's path, position by position, with the label that satisfied each position in place of
   * its real name and the matched characters highlighted.
   *
   * @param suggestion - The row.
   * @param labelEl - The element to render into.
   * @returns The rendered path, so the caller can tell whether it differs from the real one.
   */
  private renderLabels(suggestion: Suggestion, labelEl: HTMLElement): string {
    const renderedParts: string[] = [];

    // A leaf-only alias hit renders the ALIAS ALONE, which is exactly what the built-in switcher does with
    // the same match. Rendering the whole path there would put `Alpha/Bravo/Echo` over
    // `Alpha/Bravo/Charlie` — two strings one word apart, where the second line earns its space least and
    // reads as duplication. The full as-matched path is kept for the case that earns it: an ANCESTOR
    // satisfied by an alias, which is the thing no other switcher can show.
    const firstRenderedIndex = checkIsLeafOnlyAliasMatch(suggestion) ? suggestion.candidate.positions.length - 1 : 0;

    for (const [index, position] of suggestion.candidate.positions.entries()) {
      if (index < firstRenderedIndex) {
        continue;
      }

      if (index > firstRenderedIndex) {
        labelEl.appendText('/');
      }

      const positionMatch = suggestion.match?.positions[index] ?? null;
      const label = positionMatch?.label ?? readRealName(position);
      renderedParts.push(label);

      if (!positionMatch) {
        labelEl.appendText(label);
        continue;
      }

      let renderedUpTo = 0;

      for (const range of positionMatch.ranges) {
        labelEl.appendText(label.slice(renderedUpTo, range.startIndex));
        labelEl.createSpan({ cls: 'suggestion-highlight', text: label.slice(range.startIndex, range.startIndex + range.length) });
        renderedUpTo = range.startIndex + range.length;
      }

      labelEl.appendText(label.slice(renderedUpTo));
    }

    return renderedParts.join('/');
  }

  private renderNoteSuggestion(suggestion: Suggestion, el: HTMLElement): void {
    const contentEl = el.createDiv({ cls: 'suggestion-content' });
    const titleEl = contentEl.createDiv({ cls: 'suggestion-title' });

    if (suggestion.candidate.isFolder) {
      el.addClass('alias-quick-switcher-modal__folder');
      setIcon(titleEl.createSpan({ cls: 'alias-quick-switcher-modal__icon' }), 'lucide-folder');
    }

    const renderedPath = this.renderLabels(suggestion, titleEl);

    // The real path is shown ONLY when the rendering above is not already it. Repeating an identical path
    // under itself is noise, while omitting a DIFFERENT one leaves the user unable to tell what they are
    // about to open — which is the whole point of the two-line row.
    if (renderedPath !== suggestion.candidate.plainPath) {
      contentEl.createDiv({ cls: 'suggestion-note', text: suggestion.candidate.displayPath });
    }

    // One flair per distinct kind of name the row was actually reached by, in path order — so they read
    // left to right in the same order as the labels they explain. Obsidian anticipates several flairs on
    // one row and spaces them itself (`.suggestion-flair:not(:last-child)` carries a margin), so this
    // needs no rule in this plugin's stylesheet.
    const flairs = collectSourceFlairs(suggestion);

    if (flairs.length === 0) {
      return;
    }

    const auxEl = el.createDiv({ cls: 'suggestion-aux' });

    for (const flair of flairs) {
      setIcon(auxEl.createSpan({ attr: { 'aria-label': flair.ariaLabel }, cls: 'suggestion-flair' }), flair.iconId);
    }
  }

  /**
   * Lists what the default filters hide until the switcher closes, whatever is typed next.
   */
  private showHidden(): void {
    this.shouldShowHidden = true;
    this.inputEl.dispatchEvent(new Event('input'));
  }
}

function buildHaystack(path: string, positions: readonly PathPosition[]): string {
  const labelTexts = positions.flatMap((position) => position.labels.map((label) => label.text));
  return joinTexts([path, ...labelTexts]);
}

/**
 * Joins everything a candidate answers to into one lower-cased string, so the pre-filter is a handful of
 * substring tests rather than a walk over its positions and labels.
 *
 * @param path - The candidate's vault-relative path.
 * @param positions - Its positions.
 * @returns The haystack.
 */
/**
 * Renders a candidate's path from its real names alone.
 *
 * @param positions - The candidate's positions.
 * @returns The path as the row would render it with nothing matched.
 */
function buildPlainPath(positions: readonly PathPosition[]): string {
  return positions.map((position) => readRealName(position)).join('/');
}

/**
 * Turns one label source into the marker that explains it, or into nothing when there is nothing to
 * explain.
 *
 * Deliberately not a `switch` ending in `assertNever`, for the reason `resolveTier` gives for the same
 * shape: every value that reaches here is produced by this plugin's own index, so an exhaustiveness guard
 * would be a branch nothing can take under a 100% coverage gate. The annotation on the last case is what
 * keeps the check at compile time instead — a new member of {@link LabelSourceKind} stops being assignable
 * to {@link PropertyLabelSource} and the build fails, rather than the new kind silently borrowing the
 * property marker.
 *
 * @param source - Where the label came from.
 * @returns The flair, or `null` for a real name.
 */
function buildSourceFlair(source: LabelSource): null | SourceFlair {
  if (source.kind === LabelSourceKind.RealName) {
    return null;
  }

  if (source.kind === LabelSourceKind.Alias) {
    return { ariaLabel: 'Alias', iconId: ALIAS_FLAIR_ICON_ID };
  }

  if (source.kind === LabelSourceKind.LinkText) {
    return { ariaLabel: 'Link text', iconId: LINK_TEXT_FLAIR_ICON_ID };
  }

  // The property glyph for both, because properties are what the name comes from. The provider does not say which ones.
  if (source.kind === LabelSourceKind.CommonAlias) {
    return { ariaLabel: 'Name from common aliases', iconId: PROPERTY_FLAIR_ICON_ID };
  }

  if (source.kind === LabelSourceKind.Title) {
    return { ariaLabel: 'Name from properties', iconId: PROPERTY_FLAIR_ICON_ID };
  }

  return { ariaLabel: source.propertyName, iconId: PROPERTY_FLAIR_ICON_ID };
}

/**
 * Rejects a candidate the query cannot possibly match, before the far more expensive walk runs.
 *
 * Sound rather than merely fast: every query token must be consumed by exactly one position, and a token
 * consumed by a position appears inside one of that position's labels — which are all in one of the two
 * haystacks. So a candidate rejected here could not have matched.
 *
 * @param candidate - The candidate.
 * @param tokens - The tokenized query.
 * @param mode - The per-segment match rule, which decides what "appears inside" means.
 * @returns `true` when the candidate is worth walking.
 */
function checkHaystack(candidate: Candidate, tokens: readonly QueryToken[], mode: SegmentMatchMode): boolean {
  function checkToken(haystack: string, text: string): boolean {
    return mode === SegmentMatchMode.Fuzzy ? checkSubsequence(haystack, text) : haystack.includes(text);
  }

  return tokens.every(({ text }) => checkToken(candidate.haystack, text) || checkToken(candidate.commonAliasHaystack, text));
}

/**
 * Whether the ONLY position the query reached is the leaf, and an alias is what satisfied it — the exact
 * match the built-in switcher already makes, and renders as the alias alone.
 *
 * A leaf satisfied by a frontmatter property is the same case and takes the same shape, which is why the
 * test is {@link checkIsAliasLike} rather than a look at the source: only the flair may tell the two apart.
 *
 * @param suggestion - The suggestion being rendered.
 * @returns Whether it is a leaf-only alias hit.
 */
function checkIsLeafOnlyAliasMatch(suggestion: Suggestion): boolean {
  if (!suggestion.match) {
    return false;
  }

  const leafIndex = suggestion.candidate.positions.length - 1;
  const leafMatch = suggestion.match.positions[leafIndex];

  // Read off `match.positions` rather than the candidate's, so a leaf satisfied by its REAL name — where
  // the rendering is already the plain path and there is nothing to explain — is not caught by this.
  return leafMatch !== undefined && leafMatch !== null && checkIsAliasLike(leafMatch.source)
    && suggestion.match.positions.every((positionMatch, index) => index === leafIndex || positionMatch === null);
}

function checkIsNoteRow(row: SwitcherRow): row is Suggestion {
  return 'candidate' in row;
}

function checkIsValueCompletion(row: SwitcherRow): row is PropertyValueCompletion {
  return 'completion' in row;
}

function checkSubsequence(haystack: string, token: string): boolean {
  let haystackIndex = 0;

  for (const character of token) {
    haystackIndex = haystack.indexOf(character, haystackIndex) + 1;

    if (haystackIndex === 0) {
      return false;
    }
  }

  return true;
}

/**
 * Works out which markers a row earns — one per distinct kind of name that actually satisfied a position.
 *
 * A row matched by real names alone earns none, because there is nothing to explain. An alias keeps the
 * built-in's own marker verbatim, so a plain alias row stays indistinguishable from the one Obsidian
 * renders for the same match. A frontmatter property gets `lucide-text` — which is not a guess: it is the
 * glyph Obsidian itself puts beside a `text`-typed property in its Properties UI, exactly as
 * `lucide-forward` is the one it puts beside `aliases`. The tooltip carries the property's key, since one
 * glyph has to stand for every configured property and only the key tells them apart.
 *
 * @param suggestion - The suggestion being rendered.
 * @returns The flairs, in path order, without repeats.
 */
function collectSourceFlairs(suggestion: Suggestion): SourceFlair[] {
  const flairs: SourceFlair[] = [];

  // Keyed on the whole flair rather than on its label, so a property a user really did name `Alias` still
  // gets its own marker instead of being swallowed by the alias one.
  const seenKeys = new Set<string>();

  for (const positionMatch of suggestion.match?.positions ?? []) {
    if (!positionMatch) {
      continue;
    }

    const flair = buildSourceFlair(positionMatch.source);

    if (!flair) {
      continue;
    }

    const key = `${flair.iconId}\n${flair.ariaLabel}`;

    if (seenKeys.has(key)) {
      continue;
    }

    seenKeys.add(key);
    flairs.push(flair);
  }

  return flairs;
}

/**
 * Drops rows that would open a file an earlier row already opens.
 *
 * A folder note is reachable twice on purpose — as a file by its own name, and as its folder by the
 * folder's name — so that both `Alpha/Bravo/Bravo` and `Delta` keep working. Only the ROWS are collapsed,
 * and the better-ranked of the two survives because the list is already sorted.
 *
 * @param suggestions - The matched rows, best first.
 * @returns The rows with duplicates of an already-offered target removed.
 */
function deduplicateByOpenTarget(suggestions: readonly MatchedSuggestion[]): Suggestion[] {
  const seenPaths = new Set<string>();
  const result: Suggestion[] = [];

  for (const suggestion of suggestions) {
    if (seenPaths.has(suggestion.candidate.openTarget.path)) {
      continue;
    }

    seenPaths.add(suggestion.candidate.openTarget.path);
    result.push(suggestion);
  }

  return result;
}

function joinTexts(texts: readonly string[]): string {
  return texts.join('\n').toLowerCase();
}

/**
 * Reads a position's real name — always its first label, by construction.
 *
 * @param position - The position.
 * @returns Its real name.
 */
function readRealName(position: PathPosition): string {
  return ensureNonNullable(position.labels[0], 'Every position is built with its real name first').text;
}

/**
 * Renders the row that says the default filters hid something, and how to see it. A phone or a tablet gets no key
 * to press, only the row.
 *
 * @param row - The row.
 * @param el - The row element.
 */
function renderHiddenNotesRow(row: HiddenNotesRow, el: HTMLElement): void {
  el.addClass('alias-quick-switcher-modal__hidden-notes');
  const contentEl = el.createDiv({ cls: 'suggestion-content' });
  contentEl.createDiv({ cls: 'suggestion-title', text: formatHiddenCount(row.hiddenCount) });
  const hotkeyText = Platform.isMobile ? '' : ` or press ${formatHotkey({ hotkey: SHOW_HIDDEN_HOTKEY })}`;
  contentEl.createDiv({ cls: 'suggestion-note', text: `Pick this row${hotkeyText} to show them` });
}

/**
 * Renders a value completion: the term it completes to, and how many notes hold the value — the same two-line
 * shape as a note row, with the property marker a property hit already carries.
 *
 * @param row - The completion.
 * @param el - The row element.
 */
function renderValueCompletion(row: PropertyValueCompletion, el: HTMLElement): void {
  el.addClass('alias-quick-switcher-modal__value-completion');
  const contentEl = el.createDiv({ cls: 'suggestion-content' });
  contentEl.createDiv({ cls: 'suggestion-title', text: `[${row.keySource}:${row.value}]` });
  contentEl.createDiv({ cls: 'suggestion-note', text: row.count === 1 ? '1 note' : `${String(row.count)} notes` });
  const auxEl = el.createDiv({ cls: 'suggestion-aux' });
  setIcon(auxEl.createSpan({ attr: { 'aria-label': row.keySource }, cls: 'suggestion-flair' }), PROPERTY_FLAIR_ICON_ID);
}
