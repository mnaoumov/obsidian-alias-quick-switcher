/**
 * @file
 *
 * The global setup of the capture projects: the desktop and Android one (`vitest-global-setup.ts`), with the
 * plugin's `data.json` seeded before Obsidian opens the vault.
 *
 * `@mnaoumov/obsidian-lib`'s `CoreCommandReplacementComponent` offers once at load to replace the built-in
 * `Quick switcher`, as a notice with three buttons. A fresh vault has never answered it, so without the seed the
 * notice sits over the top of every frame. The seed marks it answered, and the plugin reads it at its first load:
 * no reload is needed, and none is allowed on Android.
 *
 * It is `getPluginDataPopulate` rather than the turnkey `withPluginData`, because that one brings a global setup
 * of its own and this vault needs the fixture plugins too.
 */

import type { PopulateFilesParams } from 'obsidian-integration-testing';

import { getPluginDataPopulate } from '@mnaoumov/obsidian-dev-toolkit/test-runners/plugin-data';
import { createAnsweredCoreCommandReplacementData } from '@mnaoumov/obsidian-lib/core-command-replacement-answers';
import { createSetup } from 'obsidian-integration-testing/vitest-global-setup-plugin';

import {
  getIntegrationFixturePopulate,
  INTEGRATION_FIXTURE_PLUGIN_IDS
} from './helpers/integration-fixture-plugins.ts';

const REPLACEMENT_ID = 'quick-switcher';

export const { setup, teardown } = createSetup({
  enableCommunityPlugins: INTEGRATION_FIXTURE_PLUGIN_IDS,
  populate: async (): Promise<PopulateFilesParams> => ({
    ...(await getIntegrationFixturePopulate()),
    ...getPluginDataPopulate(createAnsweredCoreCommandReplacementData([REPLACEMENT_ID]))
  })
});
