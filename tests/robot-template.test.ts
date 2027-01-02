import { expect, it } from 'vitest';
import { robotCard, robotSheet } from '../src/shared/composition/templates';
import { assertGenericTemplateEntry } from '../src/shared/composition/templates/parts';
import { matchesTemplateEntry } from '../src/shared/composition/templates/registry';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { installTemplate } from '../src/shared/composition/templates/install';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
it('installs generic robot templates and matches a renamed entry', () => {
  const doc = createCompositionDocument('robots');
  for (const template of [robotCard, robotSheet]) { const installed = installTemplate(doc, template, 'vacuum.example_robot'); expect(() => assertGenericTemplateEntry(installed.installed.entry)).not.toThrow(); expect(matchesTemplateEntry({ ...installed.installed.entry, id: `${template.id}-2` }, template)).toBe(true); expect(compileCompositionDocument(installed.document).capabilities).not.toContain('sh.vacuum@1'); }
});
