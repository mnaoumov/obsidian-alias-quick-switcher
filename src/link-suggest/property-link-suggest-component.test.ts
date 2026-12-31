import type { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type {
  App as AppOriginal,
  EditorSuggest,
  EditorSuggestContext
} from 'obsidian';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { LabelIndexComponent } from '../label-index/label-index-component.ts';
import { PluginSettings } from '../settings/plugin-settings.ts';
import { PropertyLinkSuggestComponent } from './property-link-suggest-component.ts';
import { PropertyLinkSuggest } from './property-link-suggest.ts';

interface EditorSuggestManagerLike {
  readonly suggests: EditorSuggest<unknown>[];
}

interface WorkspaceWithEditorSuggest {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup installs the manager the mock lacks.
  editorSuggest: EditorSuggestManagerLike;
}

let app: AppOriginal;
let builtInSuggest: EditorSuggest<unknown>;
let settings: PluginSettings;
let suggests: EditorSuggest<unknown>[];

beforeEach(async () => {
  const { App: AppMock } = await import('obsidian-test-mocks/obsidian');
  app = AppMock.createConfigured__({ files: { 'Note.md': '---\nisoCode: uk\n---\n' } }).asOriginalType__();
  builtInSuggest = castTo<EditorSuggest<unknown>>({ name: 'built-in' });
  settings = new PluginSettings();
  suggests = [builtInSuggest];
  castTo<WorkspaceWithEditorSuggest>(app.workspace).editorSuggest = { suggests };
});

describe('PropertyLinkSuggestComponent', () => {
  it('should put its suggester in front of the built-in one, which the manager would otherwise ask first', () => {
    createComponent().load();
    expect(suggests).toHaveLength(2);
    expect(suggests[0]).toBeInstanceOf(PropertyLinkSuggest);
    expect(suggests[1]).toBe(builtInSuggest);
  });

  it('should take its suggester out again, and close it, on unload', () => {
    const closeSpy = vi.spyOn(PropertyLinkSuggest.prototype, 'close');
    const component = createComponent();
    component.load();
    component.unload();
    expect(suggests).toStrictEqual([builtInSuggest]);
    expect(closeSpy).toHaveBeenCalled();
  });

  it('should refresh the label index when a suggester session starts', () => {
    const labelIndexComponent = createLabelIndexComponent();
    const refreshSpy = vi.spyOn(labelIndexComponent, 'refresh');
    createComponent(labelIndexComponent).load();
    const suggest = castTo<PropertyLinkSuggest>(suggests[0]);
    const editor = { getLine: (): string => '[[[isoCode:u' };
    suggest.onTrigger({ ch: 12, line: 0 }, castTo<Parameters<PropertyLinkSuggest['onTrigger']>[1]>(editor));
    expect(refreshSpy).toHaveBeenCalledOnce();
  });

  it('should hold links to the default filters only once their own toggle is on', () => {
    settings.defaultFilters = ['-[isoCode:uk]'];
    expect(readRows()).toStrictEqual([{ file: expect.objectContaining({ path: 'Note.md' }) as unknown }]);

    settings.shouldApplyDefaultFiltersToLinks = true;
    expect(readRows()).toStrictEqual([{ hiddenCount: 1 }]);
  });

  it('should hold links to the filters that list last by the same toggle', async () => {
    await app.vault.create('Plain.md', 'body');
    settings.listLastFilters = ['-[isoCode:uk]'];
    const note = { file: expect.objectContaining({ path: 'Note.md' }) as unknown };
    const plain = { file: expect.objectContaining({ path: 'Plain.md' }) as unknown };
    expect(readRows()).toStrictEqual([note, plain]);

    settings.shouldApplyDefaultFiltersToLinks = true;
    expect(readRows()).toStrictEqual([plain, note]);
  });
});

function createComponent(labelIndexComponent = createLabelIndexComponent()): PropertyLinkSuggestComponent {
  return new PropertyLinkSuggestComponent({ app, labelIndexComponent, pluginSettingsComponent: createPluginSettingsComponent() });
}

function createLabelIndexComponent(): LabelIndexComponent {
  return new LabelIndexComponent({
    app,
    pluginSettingsComponent: createPluginSettingsComponent()
  });
}

function createPluginSettingsComponent(): PluginSettingsComponentBase<PluginSettings> {
  return strictProxy<PluginSettingsComponentBase<PluginSettings>>({ settings });
}

/**
 * The rows of a fresh session for a term that finds the note without naming the property it is filtered by.
 *
 * @returns The rows.
 */
function readRows(): unknown[] {
  const component = createComponent();
  component.load();
  const rows = castTo<PropertyLinkSuggest>(suggests[0]).getSuggestions(castTo<EditorSuggestContext>({ query: '-[missing]' }));
  component.unload();
  return rows;
}
