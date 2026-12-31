/**
 * @file
 *
 * The setup file of the desktop and Android projects: after every test it closes a switcher the test left open.
 *
 * The suites share one Obsidian, and each opens its switcher only once no other is on screen. A test that failed
 * between opening its switcher and closing it used to leave it up, and every suite after it then timed out on
 * `a switcher was left open`.
 */

import {
  evalInObsidian,
  pollInObsidian
} from 'obsidian-integration-testing';
import { afterEach } from 'vitest';

const HOOK_TIMEOUT_IN_MILLISECONDS = 60_000;
const MODAL_SELECTOR = '.alias-quick-switcher-modal';
const WAIT_TIMEOUT_IN_MILLISECONDS = 30_000;

afterEach(async () => {
  const isSwitcherOpen = await evalInObsidian({
    callback({ modalSelector }): boolean {
      return document.querySelector(modalSelector) !== null;
    },
    input: { modalSelector: MODAL_SELECTOR }
  });
  if (!isSwitcherOpen) {
    return;
  }

  await pollInObsidian({
    input: { modalSelector: MODAL_SELECTOR },
    poll({ modalSelector }): boolean {
      return document.querySelector(modalSelector) === null;
    },
    async start({ lib: { pressKey } }): Promise<void> {
      await pressKey({ key: 'Escape' });
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the switcher a test left open would not close',
    until: (isClosed: boolean): boolean => isClosed
  });
}, HOOK_TIMEOUT_IN_MILLISECONDS);
