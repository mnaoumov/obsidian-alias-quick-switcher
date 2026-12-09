/**
 * @file
 *
 * The global setup of the desktop and Android projects, and of the capture projects built from them:
 * `obsidian-integration-testing`'s own, plus `Advanced Metadata Cache`, which this plugin declares as a dependency
 * and cannot load without, plus `obsidian-dev-toolkit`'s integration-test harness plugin, which puts the
 * `@mnaoumov/obsidian-lib` surface on `lib.<helper>` inside an `evalInObsidian` closure (`lib.getLoadedViewOfType`).
 *
 * The dependency is enabled after this plugin, so every run also drives the live path: this plugin loads
 * blocked, and finishes loading the moment its dependency's API appears.
 */

import { createSetup } from 'obsidian-integration-testing/vitest-global-setup-plugin';

import {
  getIntegrationFixturePopulate,
  INTEGRATION_FIXTURE_PLUGIN_IDS
} from './helpers/integration-fixture-plugins.ts';

export const { setup, teardown } = createSetup({
  enableCommunityPlugins: INTEGRATION_FIXTURE_PLUGIN_IDS,
  populate: getIntegrationFixturePopulate
});
