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
 * The common aliases of `Advanced Metadata Cache`, end to end against its real release: a person found by a form of the
 * first name that stands nowhere in the note, because the user listed it once for the whole vault.
 *
 * What a unit test cannot show is that the release really builds these names, that it says so when only its settings
 * changed, and that a guess stays below a note whose own `aliases` hold the same words.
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

interface SetTitlesSettingsParams {
  readonly commonAliases: string[][];
  readonly namePatterns: string[][];
}

describe('The common aliases', () => {
  it('find a person by another form of the first name, once, and below a note that holds it', async () => {
    const stamp = `${String(Date.now())}-${String(Math.floor(Math.random() * STAMP_RANGE))}`;
    const guessedName = `Guessed-${stamp}`;
    const writtenName = `Written-${stamp}`;
    const firstName = `Romeo-${stamp}`;
    const lastName = `Quebec-${stamp}`;
    const shortForm = `Ron-${stamp}`;
    const shortAlias = `The real ${shortForm}`;

    await pollInObsidian({
      input: { firstName, guessedName, lastName, shortAlias, writtenName },
      poll({ app, guessedName: guessed, writtenName: written }): boolean {
        return [guessed, written].every((name) => {
          const file = app.vault.getFileByPath(`${name}.md`);
          return file !== null && Boolean(app.metadataCache.getFileCache(file)?.frontmatter);
        });
      },
      async start({ app, firstName: first, guessedName: guessed, lastName: last, shortAlias: alias, writtenName: written }): Promise<void> {
        await app.vault.create(`${guessed}.md`, `---\nfirstName: ${first}\nlastName: ${last}\n---\n`);
        await app.vault.create(`${written}.md`, `---\naliases:\n  - ${alias}\n---\n`);
      },
      timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
      timeoutMessage: 'the notes never reached the metadata cache',
      until: (isCached: boolean): boolean => isCached
    });

    // Two patterns, so the short form stands in two names of one note.
    const namePatterns = [[FIRST_NAME_PROPERTY, LAST_NAME_PROPERTY], [LAST_NAME_PROPERTY, FIRST_NAME_PROPERTY]];
    const writtenRow: FoundRow = { flairLabels: ['Alias'], note: writtenName, title: shortAlias };

    await setTitlesSettings({ commonAliases: [], namePatterns });
    const rowsWithoutCommonAliases = await findRows(shortForm);

    await setTitlesSettings({ commonAliases: [[firstName, shortForm]], namePatterns });
    const shortFormRows = await findRows(shortForm);
    const wholeNameRows = await findRows(`${shortForm} ${lastName}`);
    const lastNameRows = await findRows(lastName);
    const excludingRows = await findRows(`${lastName} -${shortForm}`);

    // Left as it was found, because these suites share one Obsidian and one settings file.
    await setTitlesSettings({ commonAliases: [], namePatterns: [] });

    expect(rowsWithoutCommonAliases).toStrictEqual([writtenRow]);
    expect(shortFormRows).toHaveLength(2);
    expect(shortFormRows[0]).toStrictEqual(writtenRow);
    expect(shortFormRows[1]).toMatchObject({ flairLabels: ['Name from common aliases'], note: guessedName });
    expect(wholeNameRows).toStrictEqual([{ flairLabels: ['Name from common aliases'], note: guessedName, title: `${shortForm} ${lastName}` }]);

    // What is written finds the person too, so no guess is shown, and a guess never drops the note.
    expect(lastNameRows).toHaveLength(1);
    expect(lastNameRows[0]).toMatchObject({ flairLabels: ['Name from properties'], note: guessedName });
    expect(excludingRows).toStrictEqual(lastNameRows);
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
 * Sets the provider's common aliases and name patterns, with its Titles module on only while there are patterns.
 *
 * @param params - The settings.
 */
async function setTitlesSettings(params: SetTitlesSettingsParams): Promise<void> {
  await evalInObsidian({
    async callback({ app, commonAliases, namePatterns, pluginId }): Promise<void> {
      interface SettingsEditor {
        readonly editAndSave: (this: void, settingsEditor: (settings: TitlesSettingsLike) => void) => Promise<void>;
      }

      interface TitlesSettingsLike {
        // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns this property when saving or restoring settings.
        commonAliases: string[][];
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
        settings.commonAliases = commonAliases;
        settings.isTitlesModuleEnabled = namePatterns.length > 0;
        settings.titleNamePatterns = namePatterns;
      });
    },
    input: { ...params, pluginId: ADVANCED_METADATA_CACHE_PLUGIN_ID }
  });
}
