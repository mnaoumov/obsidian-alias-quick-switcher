/**
 * @file
 *
 * The `folderPath -> labels` and `filePath -> labels` index the switcher matches against.
 *
 * It exists for one measured reason. In the vault this plugin was written for there are 18,763 folders, so
 * resolving each candidate's ancestor folder notes while the user types would be 18,763 `resolveFolderNote`
 * calls PER KEYSTROKE. Every answer here is memoized on first use and invalidated by vault and metadata
 * events, so the work happens once per changed file rather than once per candidate per keystroke.
 *
 * Memoizing on demand rather than building eagerly also sidesteps the metadata cache not being populated when
 * a plugin loads: a label computed before the cache knows about a file would simply be wrong, whereas a
 * label computed on first use is computed against whatever the cache knows by then, and the `changed` event
 * invalidates it if that answer later improves.
 */

import type { FolderNoteConfig } from '@mnaoumov/obsidian-lib/folder-note';
import type {
  App,
  FrontMatterCache,
  TFile,
  TFolder
} from 'obsidian';

import { resolveFolderNote } from '@mnaoumov/obsidian-lib/folder-note';
import { parseFrontMatterAliases } from 'obsidian';

import type { Label } from '../matching/segment-matcher.ts';

import {
  ALIAS_LABEL_SOURCE,
  LabelSourceKind,
  LINK_TEXT_LABEL_SOURCE,
  REAL_NAME_LABEL_SOURCE
} from '../matching/segment-matcher.ts';

/**
 * Constructor parameters for {@link LabelIndex}.
 */
export interface LabelIndexConstructorParams {
  /**
   * The Obsidian app instance whose vault is indexed.
   */
  readonly app: App;

  /**
   * The already-resolved folder-note setup. Resolved by the caller so the whole index shares ONE answer
   * instead of asking per folder.
   */
  readonly folderNoteConfig: FolderNoteConfig;

  /**
   * The frontmatter properties whose values are treated as labels alongside `aliases`, in the order they were
   * configured. Empty means only `aliases` is consulted.
   */
  readonly titlePropertyNames: readonly string[];
}

/**
 * Reads the display texts that links pointing at a file were written with, most used first. `null` means there is
 * nothing to read: the provider's module is off.
 */
export type LinkTextsReader = (file: TFile) => null | readonly string[];

/**
 * Answers what a file or folder is called, counting aliases.
 *
 * Every method is O(1) after the first call for a given path, which is the whole point — see the file
 * comment for the measurement that made it a requirement rather than an optimization.
 */
export class LabelIndex {
  private readonly app: App;
  private readonly fileLabels = new Map<string, readonly Label[]>();
  private readonly folderLabels = new Map<string, readonly Label[]>();
  private folderNoteConfig: FolderNoteConfig;
  private linkTextsReader: LinkTextsReader | null = null;
  private titlePropertyNames: readonly string[];

  public constructor(params: LabelIndexConstructorParams) {
    this.app = params.app;
    this.folderNoteConfig = params.folderNoteConfig;
    this.titlePropertyNames = [...params.titlePropertyNames];
  }

  /**
   * Forgets every memoized answer. Called when something that changes ALL answers changes — the
   * folder-note setup, or the title properties.
   */
  public clear(): void {
    this.fileLabels.clear();
    this.folderLabels.clear();
  }

  /**
   * Names a file: its basename, then its aliases.
   *
   * @param file - The file.
   * @returns Its labels, real name first.
   */
  public getFileLabels(file: TFile): readonly Label[] {
    const memoized = this.fileLabels.get(file.path);

    if (memoized) {
      return memoized;
    }

    const labels = deduplicateLabels([{ source: REAL_NAME_LABEL_SOURCE, text: file.basename }, ...this.readNonRealNameLabels(file)]);
    this.fileLabels.set(file.path, labels);
    return labels;
  }

  /**
   * Names a folder: its own name, then the aliases on its folder note.
   *
   * A folder with no folder note answers with its real name alone. Resolving never creates a note.
   *
   * @param folder - The folder.
   * @returns Its labels, real name first.
   */
  public getFolderLabels(folder: TFolder): readonly Label[] {
    const memoized = this.folderLabels.get(folder.path);

    if (memoized) {
      return memoized;
    }

    const folderNote = resolveFolderNote({ app: this.app, config: this.folderNoteConfig, folder });
    const labels = deduplicateLabels([
      { source: REAL_NAME_LABEL_SOURCE, text: folder.name },
      ...(folderNote ? this.readNonRealNameLabels(folderNote) : [])
    ]);
    this.folderLabels.set(folder.path, labels);
    return labels;
  }

  /**
   * Forgets what is known about one path, and about whatever else that path's existence answered for.
   *
   * @param path - The vault-relative path that changed, was created, or was deleted.
   */
  public invalidate(path: string): void {
    this.fileLabels.delete(path);
    this.folderLabels.delete(path);

    // A note is a candidate folder note for the folder it sits in AND — under the `ParentFolder` setup —
    // for a sibling folder. Neither relationship is knowable from the path alone once the file is gone, so
    // both are dropped rather than resolved.
    const lastSlashIndex = path.lastIndexOf('/');
    const parentPath = lastSlashIndex === -1 ? '' : path.slice(0, lastSlashIndex);
    this.folderLabels.delete(parentPath);

    const lastDotIndex = path.lastIndexOf('.');
    if (lastDotIndex > lastSlashIndex) {
      this.folderLabels.delete(path.slice(0, lastDotIndex));
    }
  }

  /**
   * Forgets a whole subtree, for when a folder is renamed or deleted.
   *
   * @param path - The vault-relative path of the folder.
   */
  public invalidateSubtree(path: string): void {
    this.invalidate(path);

    const prefix = `${path}/`;
    for (const key of this.fileLabels.keys()) {
      if (key.startsWith(prefix)) {
        this.fileLabels.delete(key);
      }
    }

    for (const key of this.folderLabels.keys()) {
      if (key.startsWith(prefix)) {
        this.folderLabels.delete(key);
      }
    }
  }

  /**
   * Finds the folder note of a folder, using the setup this index already holds.
   *
   * Exposed because picking a folder in the switcher opens its folder note, and re-resolving the setup at
   * that point would be a second, possibly different answer to a question already settled.
   *
   * @param folder - The folder.
   * @returns Its folder note, or `null` when it has none.
   */
  public resolveFolderNote(folder: TFolder): null | TFile {
    return resolveFolderNote({ app: this.app, config: this.folderNoteConfig, folder });
  }

  /**
   * Adopts a freshly-resolved folder-note setup.
   *
   * The folder answers are dropped unconditionally rather than compared against the previous setup: the
   * setup's naming rule is a closure, so two setups cannot be compared for equality, and dropping is cheap
   * — the answers are rebuilt on demand, once per folder the user's next query actually walks.
   *
   * @param folderNoteConfig - The newly-resolved setup.
   */
  public setFolderNoteConfig(folderNoteConfig: FolderNoteConfig): void {
    this.folderNoteConfig = folderNoteConfig;
    this.folderLabels.clear();
  }

  /**
   * Sets where link texts are read from, forgetting every memoized answer when that actually changes.
   *
   * Compared by identity for the same reason {@link setTitlePropertyNames} compares its list: it is re-set on
   * every switcher open, and the reader only changes when the provider reloads or the setting is toggled.
   *
   * @param linkTextsReader - The reader, or `null` to match no link texts.
   */
  public setLinkTextsReader(linkTextsReader: LinkTextsReader | null): void {
    if (linkTextsReader === this.linkTextsReader) {
      return;
    }

    this.linkTextsReader = linkTextsReader;
    this.clear();
  }

  /**
   * Sets the title properties, forgetting every memoized answer when the list actually changes.
   *
   * Compared rather than adopted blindly because it is re-read on every switcher open and almost never changes
   * between two of them — dropping every memoized label each time would rebuild the index once per session.
   *
   * @param titlePropertyNames - The new property names, in configured order.
   */
  public setTitlePropertyNames(titlePropertyNames: readonly string[]): void {
    if (
      titlePropertyNames.length === this.titlePropertyNames.length
      && titlePropertyNames.every((titlePropertyName, index) => titlePropertyName === this.titlePropertyNames[index])
    ) {
      return;
    }

    this.titlePropertyNames = [...titlePropertyNames];
    this.clear();
  }

  /**
   * Reads every name a file answers to BESIDES its real one, each stamped with where it came from.
   *
   * Aliases and titles rank and render identically — that is {@link checkIsAliasLike}'s job — and are kept
   * apart here for one reason only: the row's flair says WHICH of them matched, and a title marked as an
   * alias tells the user something untrue about their own vault. Link texts come last, because they rank last,
   * and the caller's deduplication drops any that only repeat a name declared above them.
   *
   * @param file - The file to read. Not necessarily a note: an attachment has no frontmatter, and link texts are
   *   often the only other name it has.
   * @returns Its aliases, then the values of each title property in configured order, then its link texts.
   */
  private readNonRealNameLabels(file: TFile): Label[] {
    const frontmatter: FrontMatterCache | undefined = this.app.metadataCache.getFileCache(file)?.frontmatter ?? undefined;
    const labels: Label[] = (parseFrontMatterAliases(frontmatter) ?? []).map((alias) => ({ source: ALIAS_LABEL_SOURCE, text: alias }));

    for (const titlePropertyName of this.titlePropertyNames) {
      // Built once per property rather than once per value: every label read in one pass names the same property.
      const source = { kind: LabelSourceKind.Property, propertyName: titlePropertyName } as const;
      const rawTitle: unknown = frontmatter?.[titlePropertyName];

      for (const title of Array.isArray(rawTitle) ? rawTitle : [rawTitle]) {
        if (typeof title === 'string' && title) {
          labels.push({ source, text: title });
        }
      }
    }

    for (const linkText of this.linkTextsReader?.(file) ?? []) {
      labels.push({ source: LINK_TEXT_LABEL_SOURCE, text: linkText });
    }

    return labels;
  }
}

/**
 * Drops labels that repeat one already in the list, case-insensitively.
 *
 * A note aliased with its own name, or twice with the same word in different casing, would otherwise render
 * as `Charlie -> Charlie` and be matchable twice at the same position for no gain.
 *
 * @param labels - The labels, real name first.
 * @returns The labels with repeats removed, order preserved.
 */
function deduplicateLabels(labels: readonly Label[]): readonly Label[] {
  const seen = new Set<string>();
  const result: Label[] = [];

  for (const label of labels) {
    const key = label.text.toLowerCase();

    if (!label.text || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(label);
  }

  return result;
}
