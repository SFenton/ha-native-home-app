import type { ComponentEntry } from '../schema';
import { lightTile } from './light-tile';
import { powerTile } from './power-tile';
import { securitySystem } from './security-system';
import { assertGenericTemplateEntry, numberedSuffix } from './parts';
import type { MakerTemplate } from './types';
import { findNode, readField } from '../components';

export const templates: readonly MakerTemplate[] = [lightTile, powerTile, securitySystem];
for (const template of templates) assertGenericTemplateEntry(template.entry);
export const templateById = (id: string): MakerTemplate | undefined => templates.find(template => template.id === id);
export const quickAddTemplate = (domain: string): MakerTemplate | undefined => templates.find(template => template.quickAdd.includes(domain));

const entityParams = (entry: ComponentEntry) => entry.params?.filter(param => param.kind === 'entity-id') ?? [];
const bound = (entry: ComponentEntry, param: string, nodeId: string, field: string) => entry.bindings?.some(binding => binding.param === param && binding.nodeId === nodeId && binding.field === field);
const action = (node: unknown, field: string) => {
  const value = readField(node, field);
  return value && typeof value === 'object' && 'type' in value && value.type === 'call-service' ? value : undefined;
};

/** A numbered fallback keeps its identity through presentation edits; its entity wiring and core interaction must still match. */
export function matchesTemplateEntry(entry: ComponentEntry, template: MakerTemplate): boolean {
  if (!numberedSuffix(entry.id, template.id) || entry.node.type !== template.entry.node.type) return false;
  const entity = entityParams(entry);
  if (!entity.length) return false;
  const node = entry.node, expected = template.entry.node;
  if (node.type === 'state-tile' && expected.type === 'state-tile') {
    const wired = entity.find(param => bound(entry, param.name, node.id, 'binding/entityId'));
    if (!wired || !node.binding.entityId) return false;
    if (expected.props.swipe) {
      const swipe = node.props.swipe;
      if (!swipe) return false;
      for (const key of ['action', 'zeroAction'] as const) {
        const original = expected.props.swipe[key], current = swipe[key];
        if (original?.type !== 'call-service' || current?.type !== 'call-service' || current.domain !== original.domain || current.service !== original.service) return false;
        if (!bound(entry, wired.name, node.id, `props/swipe/${key}/target/entity_id/value`)) return false;
      }
      return true;
    }
    const style = template.questions.find(question => question.role === 'style');
    if (!style) return false;
    return Boolean(node.binding.styleId && entry.params?.some(param => param.name === style.param && param.kind === 'value' && bound(entry, param.name, node.id, 'binding/styleId'))
      && node.filledWhen?.type === 'state' && node.filledWhen.path.length === 1 && node.filledWhen.path[0] === 'state' && node.filledWhen.in.includes('on'));
  }
  if (expected.type === 'stack') {
    const bindings = template.entry.bindings?.filter(binding => binding.nodeId && binding.field.startsWith('action/')) ?? [];
    if (!bindings.length) return false;
    return bindings.every(binding => {
      if (!binding.nodeId) return false;
      const original = findNode(expected, binding.nodeId), current = findNode(node, binding.nodeId);
      if (!current || !original || current.type !== original.type || !entity.some(param => bound(entry, param.name, binding.nodeId!, binding.field))) return false;
      const field = binding.field.slice(0, binding.field.indexOf('/target/')), before = action(original, field), after = action(current, field);
      return Boolean(before && after && 'domain' in before && 'domain' in after && before.domain === after.domain && 'service' in before && 'service' in after && before.service === after.service);
    });
  }
  return false;
}

/** Canonical entries may be owner-customized; suffixed IDs are only registered if they still carry the built-in definition. */
export function registeredTemplate(entry: ComponentEntry): MakerTemplate | undefined {
  if (!entry.params?.some(param => param.kind === 'entity-id')) return undefined;
  const canonical = templateById(entry.id);
  if (canonical) return canonical;
  return templates.find(template => numberedSuffix(entry.id, template.id) && matchesTemplateEntry(entry, template));
}

export const isRegisteredEntityTemplate = (entry: ComponentEntry): boolean => Boolean(registeredTemplate(entry));
