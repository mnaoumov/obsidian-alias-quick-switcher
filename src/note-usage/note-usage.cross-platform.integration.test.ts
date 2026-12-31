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
 * The `shouldRankUsedNotesFirst` setting, end to end against a real Obsidian: opening a note, through Obsidian's own
 * `file-open` event, puts it above a note whose name fits the query better, and a name typed in full still wins. With
 * nothing typed, the note opened before the current one comes above a file that was only created.
 *
 * Cross-platform: the manifest declares `isDesktopOnly: false`. Split across calls because one
 * `evalInObsidian` is one `execute/sync`, which the transport caps at ~30s.
 */

const PLUGIN_ID = 'alias-quick-switcher';

const MODAL_SELECTOR = '.alias-quick-switcher-modal';
const SUGGESTION_SELECTOR = '.suggestion-item';

const TEST_TIMEOUT_IN_MILLISECONDS = 300_000;

const WAIT_TIMEOUT_IN_MILLISECONDS = 60_000;

const STAMP_RANGE = 1000;

describe('The setting that ranks used notes first', () => {
  it('puts an opened note above a better match and a created file, but not above a name typed in full', async () => {
    const stamp = `${String(Date.now())}${String(Math.floor(Math.random() * STAMP_RANGE))}`;
    const oldNote = `Kilo${stamp}Old`;
    const usedNote = `Lima Kilo${stamp}Old`;
    const otherNote = `Mike${stamp}`;
    const createdNote = `November${stamp}`;
    const partialQuery = `Kilo${stamp}`;

    await evalInObsidian({
      async callback({ app, oldNote: old, otherNote: other, usedNote: used }): Promise<void> {
        await app.vault.create(`${used}.md`, 'body');
        await app.vault.create(`${old}.md`, 'body');
        await app.vault.create(`${other}.md`, 'body');
      },
      input: { oldNote, otherNote, usedNote }
    });

    async function readFirstRow(query: string, expectedNotes: readonly string[] = [oldNote, usedNote]): Promise<string> {
      await pollInObsidian({
        input: { modalSelector: MODAL_SELECTOR },
        poll({ modalSelector }): boolean {
          return document.querySelector(modalSelector) === null;
        },
        timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
        timeoutMessage: 'a switcher was left open',
        until: (isClosed: boolean): boolean => isClosed
      });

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

      await evalInObsidian({
        callback({ modalSelector, query: currentQuery }): void {
          const input = document.querySelector(`${modalSelector} .prompt-input`);
          if (!(input instanceof HTMLInputElement)) {
            throw new TypeError('The switcher has no input.');
          }

          // A NOTIFICATION event, not a pretend keystroke: nothing on this path gates on `isTrusted`, and
          // `SuggestModal` rebuilds its list from this `input` event exactly as a real keystroke makes it.
          // Kept over a per-character trusted `pressKey` deliberately — `docs/agents/cross-platform-suites.md` says what that costs.
          input.value = currentQuery;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        },
        input: { modalSelector: MODAL_SELECTOR, query }
      });

      await pollInObsidian({
        input: { expectedNotes, suggestionSelector: SUGGESTION_SELECTOR },
        poll({ expectedNotes: expected, suggestionSelector }): boolean {
          const rows = [...document.querySelectorAll(suggestionSelector)];
          return expected.every((note) => rows.some((el) => el.textContent === note));
        },
        timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
        timeoutMessage: 'both notes were never offered together',
        until: (areBothOffered: boolean): boolean => areBothOffered
      });

      // The row is read in ONE closure: reading it after a separate round trip would let a re-render
      // reorder the list under the assertion.
      const firstRowText = await evalInObsidian({
        callback({ suggestionSelector }): string {
          const text = document.querySelector(suggestionSelector)?.textContent ?? '';

          return text;
        },
        input: { suggestionSelector: SUGGESTION_SELECTOR }
      });

      await pollInObsidian({
        input: { modalSelector: MODAL_SELECTOR },
        poll({ modalSelector }): boolean {
          return document.querySelector(modalSelector) === null;
        },
        async start({ lib: { pressKey } }): Promise<void> {
          /*
           * Closed with a trusted Escape, which the harness delivers on Android too since 12.0.0. A click on
           * `.modal-bg` was the old answer and is the wrong one now: a TRUSTED tap is hit-tested at the
           * element's centre, and the background's centre lies behind the switcher, so the tap would land on
           * the switcher and dismiss nothing.
           */
          await pressKey({ key: 'Escape' });
        },
        timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
        timeoutMessage: 'the switcher never closed',
        until: (isClosed: boolean): boolean => isClosed
      });

      return firstRowText;
    }

    async function setRankUsedNotesFirst(shouldRankUsedNotesFirst: boolean): Promise<void> {
      await evalInObsidian({
        async callback({ app, pluginId, shouldRankUsedNotesFirst: newValue }): Promise<void> {
          interface SwitcherSettingsLike {
            // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns this property when saving or restoring settings.
            shouldRankUsedNotesFirst: boolean;
          }

          interface SettingsEditor {
            readonly editAndSave: (this: void, settingsEditor: (settings: SwitcherSettingsLike) => void) => Promise<void>;
          }

          const plugin = app.plugins.getPlugin(pluginId);
          if (!plugin) {
            throw new Error('The plugin is not enabled.');
          }

          // Read structurally rather than asserted through `unknown`: this reaches a member the plugin
          // base keeps protected, so a version that renamed it must fail loudly here.
          if (!('pluginSettingsComponent' in plugin)) {
            throw new Error('The plugin exposes no settings component.');
          }

          const candidate: unknown = plugin.pluginSettingsComponent;
          if (typeof candidate !== 'object' || candidate === null || !('editAndSave' in candidate)) {
            throw new TypeError('The settings component cannot save.');
          }

          await (candidate as SettingsEditor).editAndSave((settings) => {
            settings.shouldRankUsedNotesFirst = newValue;
          });
        },
        input: { pluginId: PLUGIN_ID, shouldRankUsedNotesFirst }
      });
    }

    async function openNote(name: string): Promise<void> {
      await pollInObsidian({
        input: { path: `${name}.md` },
        poll({ app, path }): boolean {
          return app.workspace.getActiveFile()?.path === path;
        },
        async start({ app, path }): Promise<void> {
          const file = app.vault.getFileByPath(path);
          if (!file) {
            throw new Error(`${path} was not created.`);
          }

          await app.workspace.getLeaf(false).openFile(file);
        },
        timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
        timeoutMessage: 'the note never opened',
        until: (isOpen: boolean): boolean => isOpen
      });
    }

    await openNote(usedNote);
    const firstRowWhileOff = await readFirstRow(partialQuery);

    await setRankUsedNotesFirst(true);
    // Opened again now that the setting counts openings, with another note in between so the event fires.
    await openNote(otherNote);
    await openNote(usedNote);
    const firstRowWhileOn = await readFirstRow(partialQuery);
    const firstRowForFullName = await readFirstRow(oldNote);

    // What a sync or a script does: the file is created, never opened, and Obsidian puts it at the top of its list.
    await evalInObsidian({
      async callback({ app, createdNote: created }): Promise<void> {
        await app.vault.create(`${created}.md`, 'body');
      },
      input: { createdNote }
    });
    const firstEmptyRowWhileOn = await readFirstRow('', [createdNote, otherNote]);
    // Left as it was found, because these suites share one Obsidian and one settings file.
    await setRankUsedNotesFirst(false);
    const firstEmptyRowWhileOff = await readFirstRow('', [createdNote, otherNote]);

    expect(firstRowWhileOff).toBe(oldNote);
    expect(firstRowWhileOn).toBe(usedNote);
    expect(firstRowForFullName).toBe(oldNote);
    // `usedNote` is the note open now, so the first row is the one open before it.
    expect(firstEmptyRowWhileOn).toBe(otherNote);
    expect(firstEmptyRowWhileOff).toBe(createdNote);
  }, TEST_TIMEOUT_IN_MILLISECONDS);
});
