import type { ComponentEntry } from '../schema';
import { lightTile } from './light-tile';
import { powerTile } from './power-tile';
import { securitySystem } from './security-system';
import { binarySensorTile } from './binary-sensor-tile';
import { cameraTile } from './camera-tile';
import { cameraViewer } from './camera-viewer';
import { lightDetail } from './light-detail';
import { lockTile } from './lock-tile';
import { doorTile } from './door-tile';
import { coverTile } from './cover-tile';
import { weatherSummary } from './weather-summary';
import { robotCard } from './robot-card';
import { robotSheet } from './robot-sheet';
import { assertGenericTemplateEntry, numberedSuffix } from './parts';
import type { MakerTemplate } from './types';
import { bodyNodes, findNode, readField } from '../components';
import { roomOverview } from './room-overview';
import { weatherForecast } from './weather-forecast';
import { mediaPlayerCard } from './media-player-card';
import { remoteDpad } from './remote-dpad';
import { todoList } from './todo-list';

export const templates: readonly MakerTemplate[] = [lightTile, powerTile, securitySystem, binarySensorTile, lightDetail, lockTile, doorTile, coverTile, cameraTile, cameraViewer, roomOverview, weatherSummary, weatherForecast, mediaPlayerCard, remoteDpad, robotCard, robotSheet, todoList];
for (const template of templates) assertGenericTemplateEntry(template.entry, template.localState);
export const templateById = (id: string): MakerTemplate | undefined => templates.find(template => template.id === id);
export const quickAddTemplate = (domain: string, deviceClass?: string): MakerTemplate | undefined => templates.find(template => template.quickAdd.includes(domain) && (!template.quickAddClasses || template.quickAddClasses.includes(deviceClass ?? '')) && (!template.quickAddExcept || !template.quickAddExcept.includes(deviceClass ?? '')));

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
  if (node.type === 'section' && expected.type === 'section') {
    const flows = template.entry.flows ?? [];
    return flows.every(flow => entry.flows?.some(item => item.id === flow.id && item.model === 'pipeline@1' && item.inputs.request.type === flow.inputs.request.type))
      && template.questions.filter(question => question.role === 'entity').every(question => {
        const parameter = entity.find(param => param.name === question.param);
        return parameter && question.fields.every(field => entry.bindings?.some(binding => binding.param === parameter.name && binding.field === field.field && (field.node ? binding.nodeId === field.node || Boolean(binding.nodeId && numberedSuffix(binding.nodeId, field.node)) : binding.sourceId === field.source)));
      });
  }
  if (node.type === 'state-tile' && expected.type === 'state-tile') {
    const wired = entity.find(param => bound(entry, param.name, node.id, 'binding/entityId'));
    if (!wired || !node.binding.entityId) return false;
    if (expected.binding.styleId && !node.binding.styleId) return false;
    if (expected.binding.styleId && node.binding.styleId !== expected.binding.styleId && !numberedSuffix(node.binding.styleId ?? '', expected.binding.styleId) && !template.questions.some(question => question.role === 'style' && bound(entry, question.param, node.id, 'binding/styleId'))) return false;
    for (const binding of template.entry.bindings ?? []) {
      if (binding.nodeId !== expected.id || !binding.field.includes('/target/') || !entity.some(param => param.name === binding.param)) continue;
      if (!bound(entry, binding.param, node.id, binding.field)) return false;
      const field = binding.field.slice(0, binding.field.indexOf('/target/')), before = action(expected, field), after = action(node, field);
      if (!before || !after || !('domain' in before) || !('domain' in after) || before.domain !== after.domain || !('service' in before) || !('service' in after) || before.service !== after.service) return false;
    }
    if (expected.props.swipe && !node.props.swipe) return false;
    const style = template.questions.find(question => question.role === 'style');
    if (style && !(node.binding.styleId && entry.params?.some(param => param.name === style.param && param.kind === 'value' && bound(entry, param.name, node.id, 'binding/styleId')))) return false;
    return !expected.filledWhen || node.filledWhen?.type === 'state' && node.filledWhen.path.length === 1 && node.filledWhen.path[0] === 'state' && node.filledWhen.in.includes('on');
  }
  if (expected.type === 'stack' && expected.children.some(child => child.type === 'overlay')) {
    return node.type === 'stack' && node.children.some(child => child.type === 'overlay') && Boolean(entry.sources?.some(source => source.kind === 'model' && source.model === 'stream@1'));
  }
  if (expected.type === 'stack') {
    const bindings = template.entry.bindings?.filter(binding => binding.nodeId && binding.field.startsWith('action/') && binding.field.includes('/target/')) ?? [];
    if (!bindings.length) {
      return Boolean(template.entry.sources?.length && template.entry.sources.every(source => entry.sources?.some(owned => owned.id === source.id))) && (template.entry.flows ?? []).every(flow => entry.flows?.some(owned => owned.id === flow.id)) && (template.entry.bindings ?? []).every(binding => entry.bindings?.some(own => own.param === binding.param && own.sourceId === binding.sourceId && own.field === binding.field));
    }
    const currentBindings = new Map<string, string>();
    for (const binding of bindings) {
      if (!binding.nodeId) return false;
      const original = findNode(expected, binding.nodeId);
      if (!original) return false;
      const field = binding.field.slice(0, binding.field.indexOf('/target/')), before = action(original, field);
      const id = findNode(node, binding.nodeId) ? binding.nodeId : bodyNodes(node).find(candidate => {
        if (!numberedSuffix(candidate.id, binding.nodeId!) || candidate.type !== original.type || !entity.some(param => bound(entry, param.name, candidate.id, binding.field))) return false;
        const after = action(candidate, field);
        return before && after && 'domain' in before && 'domain' in after && before.domain === after.domain && 'service' in before && 'service' in after && before.service === after.service;
      })?.id;
      if (!id) return false;
      currentBindings.set(binding.nodeId, id);
    }
    return bindings.every(binding => {
      if (!binding.nodeId) return false;
      const id = currentBindings.get(binding.nodeId);
      const original = findNode(expected, binding.nodeId), current = id ? findNode(node, id) : undefined;
      if (!current || !original || current.type !== original.type || !id || !entity.some(param => bound(entry, param.name, id, binding.field))) return false;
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
