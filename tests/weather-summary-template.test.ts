import { expect, it } from 'vitest';
import { weatherSummary } from '../src/shared/composition/templates';
import { installTemplate, templateRef } from '../src/shared/composition/templates/install';
import { templatePreview } from '../src/shared/composition/templates/preview';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { deleteNode } from '../src/workspace2/nodeActions';
import { bodyNodes } from '../src/shared/composition/components';

it('installs two numbered copies and removes the standalone status node without warnings or gaps', () => {
  const initial = createCompositionDocument('weather');
  const one = installTemplate(initial, weatherSummary);
  const two = installTemplate(one.document, weatherSummary);
  expect(two.installed.entry.id).toBe('tpl-weather-summary');
  const ref = templateRef(weatherSummary, 'weather-ref', two.installed, { entityId: 'weather.example' });
  expect(ref.args).toEqual({ entity: 'weather.example', sun: 'sun.sun' });
  const entry = two.installed.entry;
  expect(entry.flows).toHaveLength(2);
  expect(bodyNodes(entry.node).some(node => node.type === 'weather-panel')).toBe(false);
  const path = ['componentLibrary', 0, 'node', 'children', 1] as const;
  const changed = deleteNode({ ...two.document, pages: [{ ...two.document.pages[0], components: [ref] }] }, [...path]);
  expect(compileCompositionDocument(changed).capabilities).toContain('sh.carousel@1');
  expect(templatePreview(weatherSummary).states).toHaveLength(5);
  const collision = { ...entry, id: 'tpl-weather-summary', params: [{ name: 'title', kind: 'text' as const }], bindings: [] };
  const numbered = installTemplate({ ...initial, componentLibrary: [collision] }, weatherSummary);
  expect(numbered.installed.entry.id).toBe('tpl-weather-summary-2');
  const second = installTemplate({ ...initial, componentLibrary: [collision, { ...collision, id: 'tpl-weather-summary-2' }] }, weatherSummary);
  expect(second.installed.entry.id).toBe('tpl-weather-summary-3');
});
