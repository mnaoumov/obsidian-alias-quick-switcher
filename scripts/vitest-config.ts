import type { ObsidianPluginVitestConfigContext } from '@mnaoumov/obsidian-dev-toolkit/test-runners/vitest-config';
import type { TestProjectConfiguration } from 'vitest/config';

import { defineObsidianPluginVitestConfig } from '@mnaoumov/obsidian-dev-toolkit/test-runners/vitest-config';

/**
 * The demo-vault button suite. It drives a real desktop Obsidian like the desktop project, but opens
 * a copy of the in-repo `demo-vault/` rather than an empty vault — hence its own `globalSetup` — and
 * needs its own suffix so the desktop project does not also collect it and open it against a vault
 * with no notes in it.
 */
const DEMO_VAULT_TEST_FILES = 'src/**/*.demo-vault.integration.test.ts';

/**
 * The frames of the matched row, desktop and mobile.
 *
 * Named `*.desktop-capture.` / `*.android-capture.` rather than `*.desktop.` / `*.android.` so they match
 * NONE of the standard project globs: capturing is an explicit operation (`npm run capture:screenshots`),
 * not something every test run does, and it opens a window and leaves a modal on screen to photograph it.
 */
const DESKTOP_CAPTURE_TEST_FILES = 'src/screenshots/*.desktop-capture.integration.test.ts';
const ANDROID_CAPTURE_TEST_FILES = 'src/**/*.android-capture.integration.test.ts';

/**
 * The README's demo films, which write PNG frames into `demo-films/` for `encode-demo-films`
 * (`npm run capture:films`).
 *
 * They share the `*.desktop-capture.` suffix with the desktop store shots, so each of the two desktop
 * capture projects names its folder: refreshing the screenshots must not re-record the film, and the other
 * way round.
 */
const FILMS_CAPTURE_DESKTOP_TEST_FILES = 'src/captures/*.desktop-capture.integration.test.ts';

/**
 * The AVD the mobile frames are taken on: 900x1600 at density 320, which is exactly the size the community
 * store asks for, so the capture needs no crop, no rescale and no letterbox.
 *
 * The shared `obsidian_test` AVD the integration suites drive is a Pixel 10 Pro XL at 1344x2992 and cannot
 * produce it. Resizing it at runtime is not an option either: the display change recreates the activity,
 * and with it the WebView the Appium session is attached to.
 */
const SCREENSHOT_AVD_NAME = 'obsidian_screenshots';

const APPIUM_URL = 'http://localhost:4723';

/**
 * The desktop and Android projects' global setup: the harness's own, plus the dependency this plugin cannot
 * load without.
 */
const GLOBAL_SETUP_FILE = './scripts/vitest-global-setup.ts';

/**
 * The capture projects' global setup: {@link GLOBAL_SETUP_FILE}, with the plugin's `data.json` seeded so the
 * core-command replacement offer is already answered when the plugin loads.
 */
const CAPTURE_GLOBAL_SETUP_FILE = './scripts/capture-global-setup.ts';

/**
 * Registers the renderer-side resolver that merges `@mnaoumov/obsidian-lib` into an `evalInObsidian` closure's
 * `lib`, read from the harness plugin the global setups seed.
 */
const INTEGRATION_TEST_SETUP_FILE = '@mnaoumov/obsidian-dev-toolkit/integration-test-setup';

/**
 * Closes a switcher that a failed test left open, so one failure does not fail the suites after it.
 */
const CLOSE_SWITCHER_SETUP_FILE = './scripts/vitest-setup-close-switcher.ts';

/**
 * The screenshots AVD is cold-booted and rarely used, so Obsidian's first layout on it is far slower than
 * on the well-warmed shared one; the 90s default expires while it is still starting up.
 */
const LAYOUT_READY_TIMEOUT_IN_MILLISECONDS = 240_000;

/**
 * A capture is a walk — open the switcher, type, settle, photograph, dismiss — repeated once per frame,
 * with a full-screen PNG crossing the transport each time. The standard projects' budgets cover a single
 * assertion, not that.
 */
const CAPTURE_TIMEOUT_IN_MILLISECONDS = 600_000;

/**
 * One `it` per note runs every button in that note, and each button re-opens the note, walks the
 * preview to find itself and then waits up to 15s for a result. A note with a dozen buttons therefore
 * blows well past the desktop project's 30s default — which fails the whole note with a bare vitest
 * timeout instead of naming the button that actually misbehaved.
 */
const DEMO_VAULT_TIMEOUT_IN_MILLISECONDS = 600_000;

export const config = defineObsidianPluginVitestConfig({
  customProjects(context: ObsidianPluginVitestConfigContext): TestProjectConfiguration[] {
    // The baseline `integration-tests:desktop-performance` project is declared for every plugin and opens
    // an EMPTY vault, which would measure nothing here — the whole question is what a query costs across
    // tens of thousands of notes. So its setup is OVERRIDDEN in place; returning a second project of the
    // same name is rejected by vitest as a duplicate rather than treated as an override.
    context.desktopPerformance.globalSetup = ['./scripts/vitest-global-setup-performance.ts'];

    // Every vault must carry `Advanced Metadata Cache`, which this plugin declares as a dependency and loads
    // nothing without. Replaced BEFORE the capture projects below spread these two, so they inherit it.
    context.desktop.globalSetup = [GLOBAL_SETUP_FILE];
    context.desktopAfterLayoutReadyGlobalSetup = ['./scripts/vitest-global-setup-after-layout-ready.ts'];
    context.android.globalSetup = [GLOBAL_SETUP_FILE];
    for (const project of [context.android, context.desktop]) {
      project.setupFiles = [...toArray(project.setupFiles), INTEGRATION_TEST_SETUP_FILE];
    }

    const customProjects: TestProjectConfiguration[] = [
      {
        test: {
          ...context.android,
          environmentOptions: {
            obsidianTransport: {
              appiumUrl: APPIUM_URL,
              avdName: SCREENSHOT_AVD_NAME,
              layoutReadyTimeoutInMilliseconds: LAYOUT_READY_TIMEOUT_IN_MILLISECONDS,
              type: 'obsidian-android-appium'
            }
          },
          globalSetup: [CAPTURE_GLOBAL_SETUP_FILE],
          include: [ANDROID_CAPTURE_TEST_FILES],
          name: 'capture-screenshots:android',
          testTimeout: CAPTURE_TIMEOUT_IN_MILLISECONDS
        }
      },
      {
        test: {
          ...context.desktop,
          globalSetup: [CAPTURE_GLOBAL_SETUP_FILE],
          include: [DESKTOP_CAPTURE_TEST_FILES],
          name: 'capture-screenshots:desktop',
          testTimeout: CAPTURE_TIMEOUT_IN_MILLISECONDS
        }
      },
      {
        test: {
          ...context.desktop,
          globalSetup: [CAPTURE_GLOBAL_SETUP_FILE],
          hookTimeout: CAPTURE_TIMEOUT_IN_MILLISECONDS,
          include: [FILMS_CAPTURE_DESKTOP_TEST_FILES],
          name: 'capture-films:desktop',
          testTimeout: CAPTURE_TIMEOUT_IN_MILLISECONDS
        }
      },
      {
        test: {
          ...context.desktop,
          globalSetup: ['./scripts/demo-vault-global-setup.ts'],
          include: [DEMO_VAULT_TEST_FILES],
          name: 'integration-tests:demo-vault',
          testTimeout: DEMO_VAULT_TIMEOUT_IN_MILLISECONDS
        }
      }
    ];

    // Added AFTER the projects above spread these two: a capture leaves its switcher on screen on purpose, and
    // the next frame puts it away itself.
    for (const project of [context.android, context.desktop]) {
      project.setupFiles = [...toArray(project.setupFiles), CLOSE_SWITCHER_SETUP_FILE];
    }

    return customProjects;
  }
});

function toArray(value: string | string[] | undefined): string[] {
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}
