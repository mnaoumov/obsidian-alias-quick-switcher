/**
 * @file
 *
 * Records the README's hero film: a path typed the way the user thinks of it, folder alias and note alias
 * together, finds the real note, and the row says which names matched.
 *
 * It writes PNG frames and a manifest into `demo-films/alias-path/` through `startFilm()`, and
 * `npm run capture:films` then encodes them into `images/films/` with `encode-demo-films`. The frames are
 * ignored by git; the GIF, the MP4 and the poster are committed.
 *
 * The staged vault mirrors the demo vault's worked example: `Alpha/Bravo/Charlie.md` aliased `Echo`, under a
 * `Bravo` folder note aliased `Delta`, so a reader who follows the README meets the same names.
 *
 * **The film ends on the frame it began with**, so the GIF does not jump when it repeats: the last step
 * closes the switcher and reopens the starting note in a fresh tab, since a tab's lit back arrow alone fails
 * `encode-demo-films --loop=fail`.
 *
 * Excluded from `npm run test:integration` by its file name, and routed by file to the
 * `capture-films:desktop` project in `scripts/vitest-config.ts`.
 */

import { startFilm } from '@mnaoumov/obsidian-dev-toolkit/demo-films/film-recorder';
import { join } from 'node:path';
import process from 'node:process';
// Renamed on purpose: a module-scope `sleep` would shadow the Obsidian runtime global the closures call.
import { setTimeout as sleepInNode } from 'node:timers/promises';
import {
  applyObsidianTheme,
  captureObsidianScreenshot,
  evalInObsidian,
  pollInObsidian,
  readPngDimensions
} from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

const PLUGIN_ID = 'alias-quick-switcher';

/**
 * The README film shape: 1200x720 CSS pixels, shown at width 600.
 */
const WIDTH_IN_PIXELS = 1200;
const HEIGHT_IN_PIXELS = 720;

const FILMS_DIRECTORY = join(process.cwd(), 'demo-films');
const FILM_NAME = 'alias-path';

const WAIT_TIMEOUT_IN_MILLISECONDS = 60_000;
const TEST_TIMEOUT_IN_MILLISECONDS = 600_000;

/**
 * A render settle: a poll can say the state behind a frame has arrived, never that its pixels have.
 */
const SETTLE_DELAY_IN_MILLISECONDS = 1500;

const MODAL_SELECTOR = '.alias-quick-switcher-modal';
const ROW_SELECTOR = `${MODAL_SELECTOR} .suggestion-item`;
const NOTICE_SELECTOR = '.notice';

const START_NOTE_PATH = 'Reading list.md';
const TARGET_NOTE_PATH = 'Alpha/Bravo/Charlie.md';

/**
 * The query, typed in two steps: the folder's alias first, then the note's.
 */
const PARTIAL_QUERY = 'Alpha/Delta/';
const FULL_QUERY = 'Alpha/Delta/Echo';

beforeAll(async () => {
  const vault = getTemporaryVault();

  vault.populate({
    'Alpha/Bravo/Bravo.md': '---\naliases:\n  - Delta\n---\n\n# Bravo\n\nThe folder note of `Alpha/Bravo`, aliased **Delta**.\n',
    'Alpha/Bravo/Charlie.md': '---\naliases:\n  - Echo\n---\n\n# Charlie\n\nThis note lives at `Alpha/Bravo/Charlie.md` and is aliased **Echo**.\n',
    'Alpha/Bravo/Foxtrot.md': '# Foxtrot\n',
    'Alpha/Golf/Hotel.md': '# Hotel\n',
    'Meetings/Charlie handover.md': '# Charlie handover\n',
    [START_NOTE_PATH]: '# Reading list\n\nThe folder `Alpha/Bravo` is aliased **Delta**, and the note `Charlie` in it **Echo**.\n'
  });
  await vault.syncToDevice();

  await applyObsidianTheme({ theme: 'dark', vaultPath: vaultPath() });

  // Set through the harness rather than `vault.setConfig`, so a late `vault.reloadConfig` cannot undo them
  // before the film is shot. The vault is a throwaway, so nothing restores them.
  await evalInObsidian({
    async callback({ app, lib: { useVaultConfig } }): Promise<void> {
      await useVaultConfig({ values: { propertiesInDocument: 'hidden', showInlineTitle: false } });
      app.updateInlineTitleDisplay();
      app.workspace.updateOptions();
    },
    vaultPath: vaultPath()
  });

  await pollInObsidian({
    input: { pluginId: PLUGIN_ID },
    poll({ app, pluginId }): boolean {
      const folderNote = app.vault.getFileByPath('Alpha/Bravo/Bravo.md');
      const leaf = app.vault.getFileByPath('Alpha/Bravo/Charlie.md');
      // The dependency gate registers the plugin's commands only once it opens, after which nothing raises
      // its startup notice again.
      return app.commands.findCommand(`${pluginId}:open`) !== undefined
        && folderNote !== null && leaf !== null
        && Boolean(app.metadataCache.getFileCache(folderNote)?.frontmatter)
        && Boolean(app.metadataCache.getFileCache(leaf)?.frontmatter);
    },
    start({ app }): void {
      // The vault switcher would show the harness's generated `temp-vault-XXXXXX` name.
      const style = createEl('style');
      style.textContent = '.workspace-drawer-vault-switcher, .workspace-drawer-header-switcher, .workspace-sidedock-vault-profile { visibility: hidden; }';
      document.head.append(style);

      // The switcher is the subject, so the sidebars give it the frame.
      app.workspace.leftSplit.collapse();
      app.workspace.rightSplit.collapse();
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the dependency gate never opened, or both aliases never reached the metadata cache',
    until: (isReady: boolean): boolean => isReady,
    vaultPath: vaultPath()
  });

  await sleepInNode(SETTLE_DELAY_IN_MILLISECONDS);
}, TEST_TIMEOUT_IN_MILLISECONDS);

describe('desktop demo film', () => {
  it('alias-path - a path of aliases finds the real note', async () => {
    await openStartNoteInFreshTab();

    const film = await startFilm({ filmsFolder: FILMS_DIRECTORY, name: FILM_NAME, theme: 'dark' });

    await film.shot(await shoot(), { caption: 'Folder Bravo is aliased Delta, note Charlie is aliased Echo', hold: 2 });

    await openSwitcher();
    await typeQuery(PARTIAL_QUERY);
    await film.shot(await shoot(), { caption: 'Type the folder by its alias', hold: 1.5 });

    const rows = await typeQuery(FULL_QUERY);
    expect(rows[0]).toContain('Echo');
    await film.shot(await shoot(), { caption: 'Then the note by its alias: the row shows the real path', hold: 2.5 });

    await pickFirstRow();
    await film.shot(await shoot(), { caption: 'Pick it: the real note opens', hold: 2 });

    await openStartNoteInFreshTab();
    await film.shot(await shoot(), { caption: 'Folder Bravo is aliased Delta, note Charlie is aliased Echo', hold: 0.5 });

    const manifest = await film.finish();
    expect(manifest.frames).toHaveLength(5);
  }, TEST_TIMEOUT_IN_MILLISECONDS);
});

/**
 * Opens the starting note in a fresh tab in reading view and closes every other tab, so no tab carries a
 * history whose lit back arrow would differ between the first and the last frame.
 */
async function openStartNoteInFreshTab(): Promise<void> {
  await pollInObsidian({
    input: { path: START_NOTE_PATH },
    poll({ app, path: expectedPath }): boolean {
      return app.workspace.getActiveFile()?.path === expectedPath && Boolean(document.querySelector('.markdown-preview-view'));
    },
    async start({ app, path: filePath }): Promise<void> {
      const file = app.vault.getFileByPath(filePath);
      if (!file) {
        throw new Error(`The note is missing: ${filePath}`);
      }

      const previousLeaves = [...app.workspace.getLeavesOfType('markdown'), ...app.workspace.getLeavesOfType('empty')];
      const leaf = app.workspace.getLeaf('tab');
      await leaf.openFile(file, { active: true, state: { mode: 'preview' } });
      for (const previousLeaf of previousLeaves) {
        if (previousLeaf !== leaf) {
          previousLeaf.detach();
        }
      }
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: `the note never opened: ${START_NOTE_PATH}`,
    until: (isOpen: boolean): boolean => isOpen,
    vaultPath: vaultPath()
  });

  await sleepInNode(SETTLE_DELAY_IN_MILLISECONDS);
}

/**
 * Opens the switcher through the plugin's command.
 */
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
    until: (isOpen: boolean): boolean => isOpen,
    vaultPath: vaultPath()
  });
}

/**
 * Picks the first row with a click, and waits until its note is the active file and the switcher is gone.
 */
async function pickFirstRow(): Promise<void> {
  await pollInObsidian({
    input: { modalSelector: MODAL_SELECTOR, rowSelector: ROW_SELECTOR, targetPath: TARGET_NOTE_PATH },
    poll({ app, modalSelector, targetPath }): boolean {
      return document.querySelector(modalSelector) === null && app.workspace.getActiveFile()?.path === targetPath;
    },
    start({ rowSelector }): void {
      const row = document.querySelector(rowSelector);
      if (!(row instanceof HTMLElement)) {
        throw new TypeError('The switcher offers no row.');
      }

      row.click();
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: `picking the row never opened ${TARGET_NOTE_PATH}`,
    until: (isOpen: boolean): boolean => isOpen,
    vaultPath: vaultPath()
  });

  await evalInObsidian({
    async callback({ app }): Promise<void> {
      const view = app.workspace.getActiveFileView();
      if (view && 'setState' in view) {
        await view.setState({ ...view.getState(), mode: 'preview' }, { history: false });
      }
    },
    vaultPath: vaultPath()
  });

  await sleepInNode(SETTLE_DELAY_IN_MILLISECONDS);
}

/**
 * Captures the window, after removing any notice on screen.
 *
 * @returns The PNG bytes.
 */
async function shoot(): Promise<Uint8Array> {
  await evalInObsidian({
    callback({ noticeSelector }): void {
      for (const noticeEl of document.querySelectorAll(noticeSelector)) {
        noticeEl.remove();
      }
    },
    input: { noticeSelector: NOTICE_SELECTOR },
    vaultPath: vaultPath()
  });

  const bytes = await captureObsidianScreenshot({
    heightInPixels: HEIGHT_IN_PIXELS,
    vaultPath: vaultPath(),
    widthInPixels: WIDTH_IN_PIXELS
  });

  expect(readPngDimensions(bytes)).toStrictEqual({
    heightInPixels: HEIGHT_IN_PIXELS,
    widthInPixels: WIDTH_IN_PIXELS
  });

  return bytes;
}

/**
 * Types a query into the open switcher and waits for its rows.
 *
 * A notification `input` event, not a pretend keystroke, as in the screenshot suites: `SuggestModal` rebuilds
 * its list from this event exactly as a real keystroke makes it.
 *
 * @param query - The whole query to show.
 * @returns The text of the rows offered.
 */
async function typeQuery(query: string): Promise<string[]> {
  await evalInObsidian({
    callback({ modalSelector, query: currentQuery }): void {
      const input = document.querySelector(`${modalSelector} .prompt-input`);
      if (!(input instanceof HTMLInputElement)) {
        throw new TypeError('The switcher has no input.');
      }

      input.value = currentQuery;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    input: { modalSelector: MODAL_SELECTOR, query },
    vaultPath: vaultPath()
  });

  await pollInObsidian({
    input: { rowSelector: ROW_SELECTOR },
    poll({ rowSelector }): boolean {
      return document.querySelector(rowSelector) !== null;
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: `no row was ever offered for ${query}`,
    until: (isOffered: boolean): boolean => isOffered,
    vaultPath: vaultPath()
  });

  await sleepInNode(SETTLE_DELAY_IN_MILLISECONDS);

  return await evalInObsidian({
    callback({ rowSelector }): string[] {
      return [...document.querySelectorAll(rowSelector)].map((el) => el.textContent);
    },
    input: { rowSelector: ROW_SELECTOR },
    vaultPath: vaultPath()
  });
}

function vaultPath(): string {
  return getTemporaryVault().path;
}
