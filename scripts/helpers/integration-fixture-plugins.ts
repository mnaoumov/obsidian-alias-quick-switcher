/**
 * @file
 *
 * The community plugins every desktop and Android integration vault carries beside this plugin, shared by the
 * startup-timed and the after-layout-ready global setups so the two cannot drift apart.
 *
 * - `Advanced Metadata Cache`, the dependency this plugin loads nothing without.
 * - `obsidian-dev-toolkit`'s integration-test harness plugin, which publishes `@mnaoumov/obsidian-lib` so an
 *   `evalInObsidian` closure reaches it as `lib.<helper>` (`lib.getLoadedViewOfType` among them). The setup file
 *   `@mnaoumov/obsidian-dev-toolkit/integration-test-setup` is the other half, wired in `scripts/vitest-config.ts`.
 */

import type { PopulateFilesParams } from 'obsidian-integration-testing';

import {
  getIntegrationTestPluginPopulate,
  OBSIDIAN_DEV_TOOLKIT_INTEGRATION_TEST_PLUGIN_ID
} from '@mnaoumov/obsidian-dev-toolkit/test-runners/integration-test-plugin';

import {
  ADVANCED_METADATA_CACHE_PLUGIN_ID,
  getAdvancedMetadataCachePopulate
} from './advanced-metadata-cache-seed.ts';

/**
 * The plugin ids to enable after this plugin, in that order.
 */
export const INTEGRATION_FIXTURE_PLUGIN_IDS = [ADVANCED_METADATA_CACHE_PLUGIN_ID, OBSIDIAN_DEV_TOOLKIT_INTEGRATION_TEST_PLUGIN_ID];

/**
 * Builds the files that install both fixture plugins into a vault.
 *
 * @returns The populate map.
 */
export async function getIntegrationFixturePopulate(): Promise<PopulateFilesParams> {
  return {
    ...(await getAdvancedMetadataCachePopulate()),
    ...getIntegrationTestPluginPopulate()
  };
}
