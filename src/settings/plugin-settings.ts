import { RankingMode } from '../matching/ranking.ts';
import { SegmentMatchMode } from '../matching/segment-matcher.ts';

export class PluginSettings {
  /**
   * Property terms every query is held to without typing them, one filter per entry, in the query syntax:
   * `-[draft:true]` hides the notes with `draft: true` (and `draftOf: true`, which `-["draft":true]` does not). A query that names a filter's property turns that filter
   * off for itself.
   *
   * Empty by default: nothing is hidden until the user asks for it.
   */
  public defaultFilters: string[] = [];

  /**
   * Paths matching any of these are never offered as results. Matched against the whole vault-relative
   * path, so a pattern can exclude a folder or a single note. An entry is a plain path, a glob (it holds an
   * unescaped `*`, `?` or `[`), or a regular expression written `/pattern/flags`; every form matches
   * case-insensitively.
   */
  public excludedPathPatterns: string[] = [];

  /**
   * Property terms like {@link PluginSettings.defaultFilters}, but a note that fails one is listed below all the others
   * instead of being hidden: `-[endDate < today]` puts the notes whose `endDate` has passed last.
   *
   * Empty by default.
   */
  public listLastFilters: string[] = [];

  /**
   * The extra label property a user configured before `Advanced Metadata Cache` took the setting over, waiting to
   * be proposed to it.
   *
   * Not a setting anyone edits: it is filled once, from the retired `extraLabelPropertyName`, and cleared only
   * when the user applies the migration in that plugin's dialog. `null` means there is nothing to hand over.
   */
  public proposedTitlePropertyName: null | string = null;

  /**
   * Which order matching results are shown in.
   *
   * @default {@link RankingMode.Tiered}
   */
  public rankingMode: RankingMode = RankingMode.Tiered;

  /**
   * How many recently-opened files rank above the rest when scores are otherwise tied. Zero turns the
   * recency tiebreak off entirely.
   */
  /* eslint-disable-next-line no-magic-numbers -- In plugin settings magic numbers are allowed. */
  public recentFilesBoostCount = 10;

  /**
   * How one segment of the query is tested against one name.
   *
   * @default {@link SegmentMatchMode.Substring}
   */
  public segmentMatchMode: SegmentMatchMode = SegmentMatchMode.Substring;

  /**
   * Whether {@link PluginSettings.defaultFilters} and {@link PluginSettings.listLastFilters} also hold for the notes a property term in a `[[` link offers.
   *
   * Off by default: a link may point at any note, finished or not.
   */
  public shouldApplyDefaultFiltersToLinks = false;

  /**
   * Whether folders themselves appear as results, opening their folder note when picked.
   *
   * On by default: in a vault whose folder notes all share one name, the folder note is unreachable by
   * name and its folder's alias is the only handle on it.
   */
  public shouldIncludeFolders = true;

  /**
   * Whether non-markdown files are offered too, the way Obsidian's own switcher does when asked.
   */
  public shouldIncludeNonMarkdownFiles = false;

  /**
   * Whether a file is also found by the display texts that links pointing at it were written with — `alpha` for
   * `[alpha](bravo.md)` — as `Advanced Metadata Cache`'s `Link texts` module reports them.
   *
   * On by default: it only adds results, every one ranked below the names the note was given.
   */
  public shouldMatchLinkTexts = true;

  /**
   * Whether the notes the user opens recently and often rank above notes whose names fit the query better, and an empty
   * query lists the notes opened last before Obsidian's own recent list. Turning it on is also what starts the counting:
   * nothing is recorded while it is off.
   *
   * Off by default: the default order never reorders the matches the built-in switcher already gives.
   */
  public shouldRankUsedNotesFirst = false;

  /**
   * Whether the built-in Quick switcher's `switcher:open` command, and every hotkey on it (`Mod+O` by default), opens
   * this plugin's switcher instead.
   *
   * Off by default: installing the plugin leaves the built-in switcher exactly as it was.
   */
  public shouldReplaceQuickSwitcher = false;
}
