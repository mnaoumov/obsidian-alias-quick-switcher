/**
 * @file
 *
 * The global setup of the capture projects: the desktop and Android one (`vitest-global-setup.ts`), with the
 * plugin's `data.json` seeded before Obsidian opens the vault.
 *
 * `@mnaoumov/obsidian-lib`'s `CoreCommandReplacementComponent` offers once at load to replace the built-in
 * `Quick switcher`, as a notice with three buttons. A fresh vault has never answered it, so without the seed the
 * notice sits over the top of every frame. The seed marks it answered in the library's reserved record
 * (`__obsidianLib.coreCommandReplacement`, keyed by the replacement id), which the plugin reads at its first
 * load: no reload is needed, and none is allowed on Android.
 */

import type { PopulateFilesParams } from 'obsidian-integration-testing';

import { createSetup } from 'obsidian-integration-testing/vitest-global-setup-plugin';

import {
  getIntegrationFixturePopulate,
  INTEGRATION_FIXTURE_PLUGIN_IDS
} from './helpers/integration-fixture-plugins.ts';

const PLUGIN_ID = 'alias-quick-switcher';
const REPLACEMENT_ID = 'quick-switcher';

export const { setup, teardown } = createSetup({
  enableCommunityPlugins: INTEGRATION_FIXTURE_PLUGIN_IDS,
  populate: async (): Promise<PopulateFilesParams> => ({
    ...(await getIntegrationFixturePopulate()),
    [`.obsidian/plugins/${PLUGIN_ID}/data.json`]: JSON.stringify({
      __obsidianLib: {
        coreCommandReplacement: {
          [REPLACEMENT_ID]: { isAnswered: true }
        }
      }
    })
  })
});
