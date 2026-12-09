/**
 * @file
 *
 * The desktop suites with this plugin enabled after layout ready, as when a user enables it in settings.
 * Keep the dependency fixture and enable order aligned with the startup-timed global setup.
 */

import { createSetup } from 'obsidian-integration-testing/vitest-global-setup-plugin';

import {
  getIntegrationFixturePopulate,
  INTEGRATION_FIXTURE_PLUGIN_IDS
} from './helpers/integration-fixture-plugins.ts';

export const { setup, teardown } = createSetup({
  enableCommunityPlugins: INTEGRATION_FIXTURE_PLUGIN_IDS,
  pluginEnableTiming: 'after-layout-ready',
  populate: getIntegrationFixturePopulate
});
