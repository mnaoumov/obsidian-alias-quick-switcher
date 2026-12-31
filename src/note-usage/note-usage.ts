/**
 * @file
 *
 * How much each file is used, as one decaying number per path: every opening adds one, and what is there halves
 * every {@link HALF_LIFE_IN_DAYS} days. So the number answers "how recently" and "how often" together.
 *
 * Headless on purpose: paths, times and plain records in and out, no `App`. `NoteUsageComponent` feeds it.
 */

/**
 * One file's use, as it is stored.
 */
export interface NoteUsageRecord {
  /**
   * When the last counted opening happened, in milliseconds since the epoch.
   */
  readonly openedAt: number;

  /**
   * The file's vault-relative path.
   */
  readonly path: string;

  /**
   * When the file was last opened again too soon after {@link openedAt} to be counted, in milliseconds since the epoch.
   * Absent when it was not.
   */
  readonly repeatedAt?: number;

  /**
   * The decayed number of openings, as of {@link openedAt}.
   */
  readonly score: number;
}

const MILLISECONDS_PER_HOUR = 3_600_000;
const HOURS_PER_DAY = 24;
const HALF_LIFE_IN_DAYS = 7;
const HALF_LIFE_IN_MILLISECONDS = HALF_LIFE_IN_DAYS * HOURS_PER_DAY * MILLISECONDS_PER_HOUR;

/**
 * Openings of one file closer together than this count once. Obsidian reports an opening on every switch between
 * two tabs, so without it an afternoon of comparing two notes would weigh as much as a month of daily use.
 */
const REPEAT_INTERVAL_IN_MILLISECONDS = MILLISECONDS_PER_HOUR;

/**
 * The lowest level that still counts as used. One opening reaches it after a month, a daily habit about eight weeks
 * after its last day.
 */
const MIN_LEVEL = -4;

/**
 * The most files kept, so a script that opens a whole vault cannot fill the device's local storage.
 */
const MAX_RECORD_COUNT = 1000;

/**
 * The usage of every file opened lately.
 */
export class NoteUsage {
  private readonly records: Map<string, NoteUsageRecord>;

  /**
   * Creates a {@link NoteUsage}.
   *
   * @param stored - What {@link NoteUsage.toRecords} returned earlier, as read back from storage. Anything that is
   *   not such a record is dropped.
   */
  public constructor(stored: unknown) {
    const records = Array.isArray(stored) ? stored.filter((record) => checkIsNoteUsageRecord(record)) : [];
    this.records = new Map(records.map((record) => [record.path, record]));
  }

  /**
   * Reads how much each file is used, on a scale where one step is twice as much.
   *
   * Steps rather than the raw numbers, so two files used about equally tie and the query decides between them.
   *
   * @param now - The current time, in milliseconds since the epoch.
   * @returns The level of every file that still counts as used, by path.
   */
  public getLevels(now: number): Map<string, number> {
    const levels = new Map<string, number>();

    for (const record of this.records.values()) {
      const level = Math.round(Math.log2(computeScore(record, now)));

      if (level >= MIN_LEVEL) {
        levels.set(record.path, level);
      }
    }

    return levels;
  }

  /**
   * Lists the files that still count as used by when each was last opened, a repeated opening included.
   *
   * @param now - The current time, in milliseconds since the epoch.
   * @returns The paths, last opened first.
   */
  public getOpenedPaths(now: number): string[] {
    const levels = this.getLevels(now);
    return [...this.records.values()]
      .filter(({ path }) => levels.has(path))
      .sort((left, right) => computeTimeSinceOpened(left, now) - computeTimeSinceOpened(right, now))
      .map(({ path }) => path);
  }

  /**
   * Records one opening. It adds to the file's use unless the previous counted one was too close.
   *
   * @param path - The opened file's path.
   * @param now - The current time, in milliseconds since the epoch.
   */
  public recordOpening(path: string, now: number): void {
    const record = this.records.get(path);

    if (record && Math.abs(now - record.openedAt) < REPEAT_INTERVAL_IN_MILLISECONDS) {
      this.records.set(path, { ...record, repeatedAt: now });
      return;
    }

    this.records.set(path, { openedAt: now, path, score: (record ? computeScore(record, now) : 0) + 1 });
  }

  /**
   * Follows a rename or a move, of a file or of a folder with everything in it.
   *
   * @param oldPath - The path before.
   * @param newPath - The path after.
   * @returns Whether any record moved.
   */
  public rename(oldPath: string, newPath: string): boolean {
    const moved = [...this.records.values()].filter(({ path }) => path === oldPath || path.startsWith(`${oldPath}/`));

    for (const record of moved) {
      this.records.delete(record.path);
      const path = newPath + record.path.slice(oldPath.length);
      this.records.set(path, { ...record, path });
    }

    return moved.length > 0;
  }

  /**
   * Returns what to store: the files that still count as used, most used first.
   *
   * @param now - The current time, in milliseconds since the epoch.
   * @returns The records.
   */
  public toRecords(now: number): NoteUsageRecord[] {
    const levels = this.getLevels(now);
    return [...this.records.values()]
      .filter(({ path }) => levels.has(path))
      .sort((left, right) => computeScore(right, now) - computeScore(left, now))
      .slice(0, MAX_RECORD_COUNT);
  }
}

function checkIsNoteUsageRecord(value: unknown): value is NoteUsageRecord {
  return typeof value === 'object' && value !== null
    && 'openedAt' in value && typeof value.openedAt === 'number'
    && 'path' in value && typeof value.path === 'string'
    && (!('repeatedAt' in value) || typeof value.repeatedAt === 'number')
    && 'score' in value && typeof value.score === 'number';
}

function computeScore(record: NoteUsageRecord, now: number): number {
  // A record from the future was stamped by a wrong clock. It decays by its distance from now, so it neither grows nor
  // stays at full weight until that time comes.
  const age = Math.abs(now - record.openedAt);
  return record.score * Math.exp(-Math.LN2 * age / HALF_LIFE_IN_MILLISECONDS);
}

function computeTimeSinceOpened(record: NoteUsageRecord, now: number): number {
  // The distance again, so a record from the future does not stay first until its time comes.
  return Math.abs(now - (record.repeatedAt ?? record.openedAt));
}
