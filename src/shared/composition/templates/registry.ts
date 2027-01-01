import type { ComponentEntry } from '../schema';
import { lightTile } from './light-tile';
import { powerTile } from './power-tile';
import { securitySystem } from './security-system';
import { assertGenericTemplateEntry, numberedSuffix } from './parts';
import type { MakerTemplate } from './types';
import { sameJson } from '../../../sameJson';

export const templates: readonly MakerTemplate[] = [lightTile, powerTile, securitySystem];
for (const template of templates) assertGenericTemplateEntry(template.entry);
export const templateById = (id: string): MakerTemplate | undefined => templates.find(template => template.id === id);
export const quickAddTemplate = (domain: string): MakerTemplate | undefined => templates.find(template => template.quickAdd.includes(domain));

/** A fallback may rename its entry or bind a suffixed compatible style; its authored definition must otherwise still match. */
export function matchesTemplateEntry(entry: ComponentEntry, template: MakerTemplate): boolean {
  const comparable = { ...entry, id: template.id, name: template.entry.name };
  if (comparable.node.type === 'state-tile' && template.entry.node.type === 'state-tile') {
    const style = comparable.node.binding.styleId, expected = template.entry.node.binding.styleId;
    if (style && expected && numberedSuffix(style, expected)) comparable.node = { ...comparable.node, binding: { ...comparable.node.binding, styleId: expected } };
  }
  return sameJson(comparable, template.entry);
}

/** Canonical entries may be owner-customized; suffixed IDs are only registered if they still carry the built-in definition. */
export function registeredTemplate(entry: ComponentEntry): MakerTemplate | undefined {
  if (!entry.params?.some(param => param.kind === 'entity-id')) return undefined;
  const canonical = templateById(entry.id);
  if (canonical) return canonical;
  return templates.find(template => numberedSuffix(entry.id, template.id) && matchesTemplateEntry(entry, template));
}

export const isRegisteredEntityTemplate = (entry: ComponentEntry): boolean => Boolean(registeredTemplate(entry));
