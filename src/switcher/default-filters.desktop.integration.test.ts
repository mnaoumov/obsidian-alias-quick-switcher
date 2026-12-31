import {
  evalInObsidian,
  pollInObsidian
} from 'obsidian-integration-testing';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

/*
 * The halves of the default filters that need a keyboard or an editor: `Mod+D` in the switcher, and the row the
 * `[[` suggester shows once the filters hold for links too. Its pick asks Obsidian's own suggester to run again on
 * an unchanged text, which only a real one can show.
 */

const PLUGIN_ID = 'alias-quick-switcher';

const MODAL_TITLE_SELECTOR = '.alias-quick-switcher-modal .suggestion-title';
const SUGGESTER_TITLE_SELECTOR = '.suggestion-container .suggestion-title';

const TEST_TIMEOUT_IN_MILLISECONDS = 120_000;
const WAIT_TIMEOUT_IN_MILLISECONDS = 20_000;
const STAMP_RANGE = 1000;

interface FilterSettings {
  readonly defaultFilters: string[];
  readonly shouldApplyDefaultFiltersToLinks: boolean;
}

let stamp = '';

beforeEach(async () => {
  stamp = `${String(Date.now())}${String(Math.floor(Math.random() * STAMP_RANGE))}`;

  await pollInObsidian({
    input: { stamp },
    poll({ app, stamp: currentStamp }): boolean {
      const file = app.vault.getFileByPath(`Tale${currentStamp} draft.md`);
      return file !== null && Boolean(app.metadataCache.getFileCache(file)?.frontmatter);
    },
    async start({ app, stamp: currentStamp }): Promise<void> {
      await app.vault.create(`Tale${currentStamp} draft.md`, `---\ndraft: true\ntale: ${currentStamp}\n---\n`);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the draft never reached the metadata cache',
    until: (isCached: boolean): boolean => isCached
  });

  await saveSettings({ defaultFilters: ['-[draft:true]'], shouldApplyDefaultFiltersToLinks: true });
});

afterEach(async () => {
  // Left as it was found, because these suites share one Obsidian and one settings file.
  await saveSettings({ defaultFilters: [], shouldApplyDefaultFiltersToLinks: false });
});

describe('The default filters', () => {
  it('should list the hidden notes on Mod+D', async () => {
    await evalInObsidian({
      callback({ app, pluginId, query }): void {
        app.commands.executeCommandById(`${pluginId}:open`);
        const input = document.querySelector('.alias-quick-switcher-modal .prompt-input');
        if (!(input instanceof HTMLInputElement)) {
          throw new TypeError('The switcher has no input.');
        }

        // A NOTIFICATION event, not a pretend keystroke: `docs/agents/cross-platform-suites.md` says why the suites type this way.
        input.value = query;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      },
      input: { pluginId: PLUGIN_ID, query: `Tale${stamp}` }
    });
    await waitForTitles(MODAL_TITLE_SELECTOR, ['1 hidden by default filters']);

    await evalInObsidian({
      async callback({ lib: { pressKey } }): Promise<void> {
        await pressKey({ key: 'D', modifiers: ['Mod'] });
      }
    });

    expect(await waitForTitles(MODAL_TITLE_SELECTOR, [`Tale${stamp} draft`])).toStrictEqual([`Tale${stamp} draft`]);
  }, TEST_TIMEOUT_IN_MILLISECONDS);

  it('should list the hidden notes of a [[ term on a pick, and link the one picked next', async () => {
    const sourcePath = `Source${stamp}.md`;

    await pollInObsidian({
      input: { sourcePath },
      poll({ app, sourcePath: source }): boolean {
        return app.workspace.activeEditor?.file?.path === source;
      },
      async start({ app, sourcePath: source }): Promise<void> {
        const leaf = app.workspace.getLeaf(true);
        await leaf.openFile(await app.vault.create(source, ''), { active: true });
        app.workspace.setActiveLeaf(leaf, { focus: true });
      },
      timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
      timeoutMessage: 'the source note never opened',
      until: (isOpen: boolean): boolean => isOpen
    });

    await evalInObsidian({
      async callback({ app, lib: { typeIntoEditor }, text }): Promise<void> {
        const editor = app.workspace.activeEditor?.editor;
        if (!editor) {
          throw new Error('No editor is active.');
        }

        await typeIntoEditor({ editor, text });
      },
      input: { text: `[[[tale:${stamp}]` }
    });

    for (const title of ['1 hidden by default filters', `Tale${stamp} draft`]) {
      await waitForTitles(SUGGESTER_TITLE_SELECTOR, [title]);
      await evalInObsidian({
        async callback({ lib: { pressKey } }): Promise<void> {
          await pressKey({ key: 'Enter' });
        }
      });
    }

    const line = await pollInObsidian({
      poll({ app }): string {
        return app.workspace.activeEditor?.editor?.getLine(0) ?? '';
      },
      timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
      timeoutMessage: 'the link was never inserted',
      until: (currentLine: string): boolean => currentLine.includes('draft')
    });
    expect(line).toBe(`[[Tale${stamp} draft]]`);
  }, TEST_TIMEOUT_IN_MILLISECONDS);
});

async function saveSettings(newSettings: FilterSettings): Promise<void> {
  await evalInObsidian({
    async callback({ app, newSettings: values, pluginId }): Promise<void> {
      interface SettingsEditor {
        readonly editAndSave: (this: void, settingsEditor: (settings: object) => void) => Promise<void>;
      }

      const plugin = app.plugins.getPlugin(pluginId);

      // Read structurally rather than asserted through `unknown`: this reaches a member the plugin base keeps
      // protected, so a version that renamed it must fail loudly here rather than at the first property access.
      if (!plugin || !('pluginSettingsComponent' in plugin)) {
        throw new Error('The plugin is not enabled, or exposes no settings component.');
      }

      const candidate: unknown = plugin.pluginSettingsComponent;
      if (typeof candidate !== 'object' || candidate === null || !('editAndSave' in candidate)) {
        throw new TypeError('The settings component cannot save.');
      }

      await (candidate as SettingsEditor).editAndSave((settings) => {
        Object.assign(settings, values);
      });
    },
    input: { newSettings, pluginId: PLUGIN_ID }
  });
}

async function waitForTitles(selector: string, expectedTitles: string[]): Promise<string[]> {
  return await pollInObsidian({
    input: { selector },
    poll({ selector: titleSelector }): string[] {
      return [...document.querySelectorAll(titleSelector)].map((el) => el.textContent);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: `the list never read ${expectedTitles.join(', ')}`,
    until: (titles: string[]): boolean => titles.join('\n') === expectedTitles.join('\n')
  });
}
