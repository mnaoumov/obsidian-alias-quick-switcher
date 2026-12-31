import {
  evalInObsidian,
  pollInObsidian
} from 'obsidian-integration-testing';
import {
  describe,
  expect,
  it
} from 'vitest';

/*
 * The `defaultFilters` and `listLastFilters` settings, end to end against a real Obsidian: a note a filter hides is
 * counted in the last row and listed by a tap on it, a note whose date has passed is listed last, and a query that names
 * the filter's property finds the note as if there were no filter.
 *
 * Cross-platform: the manifest declares `isDesktopOnly: false`, and the row exists because a phone has no key to
 * press. Split across calls because one `evalInObsidian` is one `execute/sync`, which the transport caps at ~30s.
 */

const PLUGIN_ID = 'alias-quick-switcher';

const MODAL_SELECTOR = '.alias-quick-switcher-modal';
const ROW_SELECTOR = `${MODAL_SELECTOR} .suggestion-item`;
const HIDDEN_ROW_SELECTOR = '.alias-quick-switcher-modal__hidden-notes';
const NOTICE_SELECTOR = '.notice';

const CENTRE_DIVISOR = 2;

const TEST_TIMEOUT_IN_MILLISECONDS = 300_000;

const WAIT_TIMEOUT_IN_MILLISECONDS = 60_000;

const STAMP_RANGE = 1000;

interface FilterSettings {
  readonly defaultFilters: string[];
  readonly listLastFilters: string[];
}

describe('The default filters setting', () => {
  it('counts the notes it hides, lists them on a tap, and stands aside for a query that names its property', async () => {
    const stamp = `${String(Date.now())}${String(Math.floor(Math.random() * STAMP_RANGE))}`;
    const draftName = `Tale${stamp} draft`;
    const finalName = `Tale${stamp} final`;

    await pollInObsidian({
      input: { draftPath: `${draftName}.md`, finalPath: `${finalName}.md` },
      poll({ app, draftPath }): boolean {
        const file = app.vault.getFileByPath(draftPath);
        return file !== null && app.metadataCache.getFileCache(file)?.frontmatter?.['draft'] === true;
      },
      async start({ app, draftPath, finalPath }): Promise<void> {
        await app.vault.create(draftPath, '---\ndraft: true\n---\n');
        await app.vault.create(finalPath, 'body');
      },
      timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
      timeoutMessage: 'the draft never reached the metadata cache',
      until: (isCached: boolean): boolean => isCached
    });

    await saveFilters({ defaultFilters: ['-[draft:true]'], listLastFilters: [] });

    try {
      await openSwitcher();
      await typeQuery(`Tale${stamp}`);
      const filteredRows = await waitForRows(2);

      await tapHiddenRow();
      const revealedRows = await waitForRows(2, draftName);
      await closeSwitcher();

      await openSwitcher();
      await typeQuery(`[draft:true] Tale${stamp}`);
      const namedRows = await waitForRows(1);
      await closeSwitcher();

      expect(filteredRows).toStrictEqual([finalName, '1 hidden by default filters']);
      expect([...revealedRows].sort()).toStrictEqual([draftName, finalName]);
      expect(namedRows).toStrictEqual([draftName]);
    } finally {
      // Left as it was found, because these suites share one Obsidian and one settings file.
      await saveFilters({ defaultFilters: [], listLastFilters: [] });
    }
  }, TEST_TIMEOUT_IN_MILLISECONDS);

  it('lists the notes whose date has passed last, until a query names the property', async () => {
    const stamp = `${String(Date.now())}${String(Math.floor(Math.random() * STAMP_RANGE))}`;
    const endedName = `Lease${stamp}`;
    const runningName = `Lease${stamp} renewed`;

    await pollInObsidian({
      input: { paths: [`${endedName}.md`, `${runningName}.md`] },
      poll({ app, paths }): boolean {
        return paths.every((path) => {
          const file = app.vault.getFileByPath(path);
          return file !== null && Boolean(app.metadataCache.getFileCache(file)?.frontmatter);
        });
      },
      async start({ app, paths: [endedPath = '', runningPath = ''] }): Promise<void> {
        await app.vault.create(endedPath, '---\nendDate: 2019-12-31\n---\n');
        await app.vault.create(runningPath, '---\nendDate: 2099-12-31\n---\n');
      },
      timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
      timeoutMessage: 'the leases never reached the metadata cache',
      until: (isCached: boolean): boolean => isCached
    });

    await saveFilters({ defaultFilters: [], listLastFilters: ['-[endDate < today]'] });

    try {
      await openSwitcher();
      await typeQuery(endedName);
      const filteredRows = await waitForRows(2);
      await typeQuery(`[endDate] ${endedName}`);
      // The same two rows in another order, so the wait is for the order rather than the count.
      const namedRows = await waitForRows(2, endedName, 0);
      await closeSwitcher();

      expect(filteredRows).toStrictEqual([runningName, endedName]);
      expect(namedRows).toStrictEqual([endedName, runningName]);
    } finally {
      // Left as it was found, because these suites share one Obsidian and one settings file.
      await saveFilters({ defaultFilters: [], listLastFilters: [] });
    }
  }, TEST_TIMEOUT_IN_MILLISECONDS);
});

async function closeSwitcher(): Promise<void> {
  await pollInObsidian({
    input: { modalSelector: MODAL_SELECTOR },
    poll({ modalSelector }): boolean {
      return document.querySelector(modalSelector) === null;
    },
    async start({ lib: { pressKey } }): Promise<void> {
      await pressKey({ key: 'Escape' });
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the switcher never closed',
    until: (isClosed: boolean): boolean => isClosed
  });
}

async function openSwitcher(): Promise<void> {
  await pollInObsidian({
    input: { modalSelector: MODAL_SELECTOR, pluginId: PLUGIN_ID },
    poll({ modalSelector }): boolean {
      return document.querySelector(modalSelector) !== null;
    },
    start({ app, pluginId }): void {
      app.commands.executeCommandById(`${pluginId}:open`);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the switcher never opened',
    until: (isOpen: boolean): boolean => isOpen
  });
}

async function saveFilters(filters: FilterSettings): Promise<void> {
  await evalInObsidian({
    async callback({ app, filters: newFilters, pluginId }): Promise<void> {
      interface SwitcherSettingsLike {
        // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns this property when saving or restoring settings.
        defaultFilters: string[];
        // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns this property when saving or restoring settings.
        listLastFilters: string[];
      }

      interface SettingsEditor {
        readonly editAndSave: (this: void, settingsEditor: (settings: SwitcherSettingsLike) => void) => Promise<void>;
      }

      const plugin = app.plugins.getPlugin(pluginId);
      if (!plugin) {
        throw new Error('The plugin is not enabled.');
      }

      // Read structurally rather than asserted through `unknown`: this reaches a member the plugin base keeps
      // protected, so a version that renamed it must fail loudly here rather than at the first property access.
      if (!('pluginSettingsComponent' in plugin)) {
        throw new Error('The plugin exposes no settings component.');
      }

      const candidate: unknown = plugin.pluginSettingsComponent;
      if (typeof candidate !== 'object' || candidate === null || !('editAndSave' in candidate)) {
        throw new TypeError('The settings component cannot save.');
      }

      await (candidate as SettingsEditor).editAndSave((settings) => {
        settings.defaultFilters = newFilters.defaultFilters;
        settings.listLastFilters = newFilters.listLastFilters;
      });
    },
    input: { filters, pluginId: PLUGIN_ID }
  });
}

async function tapHiddenRow(): Promise<void> {
  await evalInObsidian({
    async callback({ centreDivisor, hiddenRowSelector, lib: { clickElement }, noticeSelector }): Promise<void> {
      const row = document.querySelector(hiddenRowSelector);
      if (!(row instanceof HTMLElement)) {
        throw new TypeError('The list has no row for the hidden notes.');
      }

      // On a phone a notice is as wide as the screen and covers the first rows, so any is removed in the same
      // closure as the tap, which leaves no time for a new one.
      for (const noticeEl of document.querySelectorAll(noticeSelector)) {
        noticeEl.remove();
      }

      // `clickElement` taps the centre and checks nothing, so a covered row would pass silently.
      const rect = row.getBoundingClientRect();
      if (!row.contains(document.elementFromPoint(rect.left + rect.width / centreDivisor, rect.top + rect.height / centreDivisor))) {
        throw new Error('The row for the hidden notes is covered, so a tap would not reach it.');
      }

      await clickElement({ element: row });
    },
    input: { centreDivisor: CENTRE_DIVISOR, hiddenRowSelector: HIDDEN_ROW_SELECTOR, noticeSelector: NOTICE_SELECTOR }
  });
}

async function typeQuery(query: string): Promise<void> {
  await evalInObsidian({
    callback({ modalSelector, query: newQuery }): void {
      const input = document.querySelector(`${modalSelector} .prompt-input`);
      if (!(input instanceof HTMLInputElement)) {
        throw new TypeError('The switcher has no input.');
      }

      // A NOTIFICATION event, not a pretend keystroke: `docs/agents/cross-platform-suites.md` says why the suites type this way.
      input.value = newQuery;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    input: { modalSelector: MODAL_SELECTOR, query }
  });
}

/**
 * Waits for the list to settle on a number of rows, which the queries here reach only once they have run.
 *
 * @param count - How many rows.
 * @param requiredTitle - A row that must be among them, for a list whose length does not change.
 * @param requiredIndex - Where that row must stand, when its place is what changes.
 * @returns The rows' titles.
 */
async function waitForRows(count: number, requiredTitle?: string, requiredIndex?: number): Promise<string[]> {
  return await pollInObsidian({
    input: { rowSelector: ROW_SELECTOR },
    poll({ rowSelector }): string[] {
      return [...document.querySelectorAll(`${rowSelector} .suggestion-title`)].map((el) => el.textContent);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: `the list never came to ${String(count)} rows`,
    until: (titles: string[]): boolean => titles.length === count && (requiredTitle === undefined || (requiredIndex === undefined ? titles.includes(requiredTitle) : titles[requiredIndex] === requiredTitle))
  });
}
