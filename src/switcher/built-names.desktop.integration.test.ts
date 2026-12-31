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
 * The names `Advanced Metadata Cache` builds from a note's name parts, end to end against its real release: nobody wrote
 * them down, so only that plugin can answer them, and only its settings say in which orders.
 *
 * The second half is what a unit test cannot show: a pattern changed there raises no event about any note, so an index
 * that trusted its remembered answers would go on finding the person by the old order only.
 *
 * DESKTOP rather than cross-platform for the reason `source-flairs.desktop.integration.test.ts` gives: nothing here
 * depends on the platform.
 */

const PLUGIN_ID = 'alias-quick-switcher';
const ADVANCED_METADATA_CACHE_PLUGIN_ID = 'advanced-metadata-cache';

const MODAL_SELECTOR = '.alias-quick-switcher-modal';
const SUGGESTION_SELECTOR = '.suggestion-item';

const TEST_TIMEOUT_IN_MILLISECONDS = 300_000;
const WAIT_TIMEOUT_IN_MILLISECONDS = 60_000;
const STAMP_RANGE = 1000;

const FIRST_NAME_PROPERTY = 'firstName';
const LAST_NAME_PROPERTY = 'lastName';

interface FoundRow {
  readonly flairLabels: (null | string)[];
  readonly note: null | string;
  readonly title: null | string;
}

describe('The names built from name parts', () => {
  it('finds a person by each order the patterns give, and by a changed one the next time it opens', async () => {
    const stamp = `${String(Date.now())}-${String(Math.floor(Math.random() * STAMP_RANGE))}`;
    const noteName = `Person-${stamp}`;
    const firstName = `Romeo-${stamp}`;
    const lastName = `Quebec-${stamp}`;

    await pollInObsidian({
      input: { firstName, lastName, noteName },
      poll({ app, noteName: name }): boolean {
        const file = app.vault.getFileByPath(`${name}.md`);
        return file !== null && Boolean(app.metadataCache.getFileCache(file)?.frontmatter);
      },
      async start({ app, firstName: first, lastName: last, noteName: name }): Promise<void> {
        await app.vault.create(`${name}.md`, `---\nfirstName: ${first}\nlastName: ${last}\n---\n`);
      },
      timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
      timeoutMessage: 'the name parts never reached the metadata cache',
      until: (isCached: boolean): boolean => isCached
    });

    await setNamePatterns([[LAST_NAME_PROPERTY, FIRST_NAME_PROPERTY]]);
    const lastFirstRows = await findRows(`${lastName} ${firstName}`);
    const missingRows = await findRows(`${firstName} ${lastName}`);

    // Nothing but the setting changes here: the note is not touched, so no event about it can drop its names.
    await setNamePatterns([[FIRST_NAME_PROPERTY, LAST_NAME_PROPERTY]]);
    const firstLastRows = await findRows(`${firstName} ${lastName}`);
    const staleRows = await findRows(`${lastName} ${firstName}`);

    // Left as it was found, because these suites share one Obsidian and one settings file.
    await setNamePatterns([]);

    expect(lastFirstRows).toStrictEqual([{ flairLabels: ['Name from properties'], note: noteName, title: `${lastName} ${firstName}` }]);
    expect(missingRows).toStrictEqual([]);
    expect(firstLastRows).toStrictEqual([{ flairLabels: ['Name from properties'], note: noteName, title: `${firstName} ${lastName}` }]);
    expect(staleRows).toStrictEqual([]);
  }, TEST_TIMEOUT_IN_MILLISECONDS);
});

/**
 * Opens the switcher, types a query and reads the rows it lists, then closes it.
 *
 * The list is rebuilt synchronously by the `input` event, so the rows can be read right after it.
 *
 * @param query - The query.
 * @returns The rows.
 */
async function findRows(query: string): Promise<FoundRow[]> {
  await pollInObsidian({
    input: { modalSelector: MODAL_SELECTOR, pluginId: PLUGIN_ID },
    poll({ modalSelector }): boolean {
      return document.querySelector(`${modalSelector} .prompt-input`) !== null;
    },
    start({ app, pluginId }): void {
      app.commands.executeCommandById(`${pluginId}:open`);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the switcher never opened',
    until: (isOpen: boolean): boolean => isOpen
  });

  const rows = await evalInObsidian({
    callback({ modalSelector, query: currentQuery, suggestionSelector }): FoundRow[] {
      const input = document.querySelector(`${modalSelector} .prompt-input`);
      if (!(input instanceof HTMLInputElement)) {
        throw new TypeError('The switcher has no input.');
      }

      input.value = currentQuery;
      input.dispatchEvent(new Event('input', { bubbles: true }));

      return [...document.querySelectorAll(`${modalSelector} ${suggestionSelector}`)].map((row) => ({
        flairLabels: [...row.querySelectorAll('.suggestion-flair')].map((flair) => flair.getAttribute('aria-label')),
        note: row.querySelector('.suggestion-note')?.textContent ?? null,
        title: row.querySelector('.suggestion-title')?.textContent ?? null
      }));
    },
    input: { modalSelector: MODAL_SELECTOR, query, suggestionSelector: SUGGESTION_SELECTOR }
  });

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

  return rows;
}

/**
 * Sets the provider's name patterns, with its Titles module on only while there are any.
 *
 * @param namePatterns - The patterns.
 */
async function setNamePatterns(namePatterns: string[][]): Promise<void> {
  await evalInObsidian({
    async callback({ app, namePatterns: newNamePatterns, pluginId }): Promise<void> {
      interface SettingsEditor {
        readonly editAndSave: (this: void, settingsEditor: (settings: TitlesSettingsLike) => void) => Promise<void>;
      }

      interface TitlesSettingsLike {
        // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns this property when saving or restoring settings.
        isTitlesModuleEnabled: boolean;
        // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns this property when saving or restoring settings.
        titleNamePatterns: string[][];
      }

      const plugin = app.plugins.getPlugin(pluginId);
      if (!plugin || !('pluginSettingsComponent' in plugin)) {
        throw new Error('The plugin is not enabled, or exposes no settings component.');
      }

      const candidate: unknown = plugin.pluginSettingsComponent;
      if (typeof candidate !== 'object' || candidate === null || !('editAndSave' in candidate)) {
        throw new TypeError('The settings component cannot save.');
      }

      await (candidate as SettingsEditor).editAndSave((settings) => {
        settings.isTitlesModuleEnabled = newNamePatterns.length > 0;
        settings.titleNamePatterns = newNamePatterns;
      });
    },
    input: { namePatterns, pluginId: ADVANCED_METADATA_CACHE_PLUGIN_ID }
  });
}
