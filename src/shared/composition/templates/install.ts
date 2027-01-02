import type { ComponentEntry, ComponentRefNode, CompositionDocument, CompositionNode } from '../schema';
import type { StateStyleDefinition } from '../state-styles';
import { bodyNodes, COMPONENT_LIMITS, mapChildren } from '../components';
import { defaultArgs, numberedSuffix } from './parts';
import { resolveRequiredStyle } from './power-styles';
import { matchesTemplateEntry, templateById } from './registry';
import type { InstalledTemplate, MakerTemplate, TemplateEntity } from './types';
import type { Json } from '../../types';
import type { LocalField } from '../shell';

export type TemplateNeed = MakerTemplate | string | readonly [MakerTemplate | string, string] | { template: MakerTemplate | string; entityId?: string } | { id: string; entityId?: string } | { templateId: string; entityId?: string };
type Result = { document: CompositionDocument; installed: InstalledTemplate };
const templateOf = (value: MakerTemplate | string): MakerTemplate => {
  const template = typeof value === 'string' ? templateById(value) : value;
  if (!template) throw new Error(`Unknown template: ${value}`);
  return template;
};
const freeId = (id: string, taken: ReadonlySet<string>): string => {
  if (!taken.has(id)) return id;
  for (let n = 2; ; n++) if (!taken.has(`${id}-${n}`)) return `${id}-${n}`;
};
const entityOf = (entity: string | TemplateEntity): TemplateEntity => typeof entity === 'string' ? { entityId: entity } : entity;
const styleFor = (template: MakerTemplate, entity: TemplateEntity): StateStyleDefinition | undefined => {
  const question = template.questions.find(item => item.role === 'style');
  const id = question?.initial?.(entity);
  return template.styles.find(style => style.id === id);
};
function stateFields(document: CompositionDocument, template: MakerTemplate): { fields: LocalField[]; names: Map<string, string> } {
  const fields = [...document.localState ?? []], names = new Map<string, string>();
  const taken = new Set(fields.map(field => field.id));
  for (const field of template.localState ?? []) {
    const same = fields.find(item => JSON.stringify(item) === JSON.stringify(field));
    if (same) { if (same.id !== field.id) names.set(field.id, same.id); continue; }
    const existing = fields.find(item => item.id === field.id);
    if (existing?.type === field.type && field.type !== 'choice') continue;
    const id = existing ? freeId(field.id, taken) : field.id;
    if (fields.length >= 100) throw new Error('The document can hold at most 100 local state fields.');
    if (id !== field.id) names.set(field.id, id);
    fields.push({ ...field, id }); taken.add(id);
  }
  return { fields, names };
}
function stateBody(node: CompositionNode, names: ReadonlyMap<string, string>): CompositionNode {
  if (!names.size) return node;
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== 'object') return value;
    if ('type' in value && value.type === 'local-state' && 'stateId' in value && typeof value.stateId === 'string' && names.has(value.stateId)) return { ...value, stateId: names.get(value.stateId) };
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'stateId' && typeof item === 'string' ? names.get(item) ?? item : walk(item)]));
  };
  return walk(node) as CompositionNode;
}

/** Library bodies and authored surfaces share the compiler's node ID catalog. Keep free IDs, and reserve every original ID before allocating a suffix. */
function fallbackBody(document: CompositionDocument, entry: ComponentEntry): ComponentEntry {
  const taken = new Set<string>();
  for (const item of document.componentLibrary ?? []) for (const node of bodyNodes(item.node)) taken.add(node.id);
  for (const surface of [...document.pages, ...document.modals, ...(document.levels ?? [])]) for (const root of surface.components) for (const node of bodyNodes(root)) taken.add(node.id);
  const nodes = bodyNodes(entry.node), reserved = new Set(nodes.map(node => node.id)), names = new Map<string, string>();
  for (const node of nodes) {
    if (!taken.has(node.id)) continue;
    const id = freeId(node.id, new Set([...taken, ...reserved]));
    names.set(node.id, id);
    taken.add(id);
  }
  if (!names.size) return entry;
  const rename = (id: string) => names.get(id) ?? id;
  const list = (value: unknown): unknown => Array.isArray(value) ? value.map(item => typeof item === 'string' ? rename(item) : item) : value;
  const fields = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(fields);
    if (!value || typeof value !== 'object') return value;
    if ('type' in value && value.type === 'literal') return value;
    const pairs = Object.entries(value).map(([key, item]) => {
      if (key === 'childId' && typeof item === 'string') return [key, rename(item)];
      if (key === 'fits' || (key === 'targets' && 'mode' in value && 'display' in value) || (key === 'children' && Array.isArray(item) && item.every(child => typeof child === 'string'))) return [key, list(item)];
      if (key === 'children' && Array.isArray(item)) return [key, item];
      return [key, fields(item)];
    });
    return pairs.some(([key, item]) => Reflect.get(value, key as string) !== item) ? Object.fromEntries(pairs) : value;
  };
  const visit = (node: CompositionNode): CompositionNode => {
    const next = fields(node) as CompositionNode;
    const children = mapChildren(next, visit);
    return { ...children, id: rename(node.id) } as CompositionNode;
  };
  return { ...entry, node: visit(entry.node), ...(entry.bindings ? { bindings: entry.bindings.map(binding => binding.nodeId ? { ...binding, nodeId: rename(binding.nodeId) } : binding) } : {}) };
}

export function installTemplate(document: CompositionDocument, template: MakerTemplate, input: string | TemplateEntity = template.sample.entityId, saved?: ComponentEntry): Result {
  const entity = entityOf(input);
  const entries = document.componentLibrary ?? [], styles = document.stateStyles?.styles ?? [];
  const canonical = entries.find(entry => entry.id === template.id);
  const reused = canonical?.params?.some(param => param.kind === 'entity-id') ? canonical : undefined;
  const existing = reused ?? (canonical ? entries.find(entry => numberedSuffix(entry.id, template.id) && matchesTemplateEntry(entry, template)) : undefined);
  const entry = saved ?? reused ?? existing;
  const states = stateFields(document, template);
  const withStates = (next: CompositionDocument): CompositionDocument => states.fields.length === (document.localState?.length ?? 0) ? next : { ...next, localState: states.fields };
  if (entry) {
    const node = stateBody(entry.node, states.names), rewritten = node === entry.node ? entry : { ...entry, node };
    if (states.names.size || states.fields.length !== (document.localState?.length ?? 0)) {
      const next = { ...document, localState: states.fields, ...(rewritten.node !== entry.node ? { componentLibrary: entries.map(item => item.id === entry.id ? rewritten : item) } : {}) };
      document = next;
    }
    const updated = rewritten;
    const question = template.questions.find(item => item.role === 'style');
    if (question && entry.params?.some(param => param.name === question.param && param.kind === 'value')) {
      const required = styleFor(template, entity);
      if (required) {
        const resolved = resolveRequiredStyle(styles, required);
        if (resolved.add && styles.length >= 32) throw new Error('The document can hold at most 32 state styles.');
        return { document: withStates(resolved.add ? { ...document, stateStyles: { type: 'state-styles@1', styles: [...styles, resolved.add] } } : document),
          installed: { entry: updated, params: updated.params ?? [], styleIds: { [required.id]: resolved.id } } };
      }
    }
    return { document: withStates(document), installed: { entry: updated, params: updated.params ?? [], styleIds: {} } };
  }
  if (entries.length >= COMPONENT_LIMITS.entries) throw new Error('The document can hold at most 100 component library entries.');
  const required = new Set<StateStyleDefinition>();
  for (const style of template.styles) if (bodyNodes(template.entry.node).some(node => node.type === 'state-tile' && node.binding.styleId === style.id)) required.add(style);
  const selected = styleFor(template, entity);
  if (selected) required.add(selected);
  if (!template.questions.some(question => question.role === 'style')) for (const style of template.styles) required.add(style);
  const next = [...styles], styleIds: Record<string, string> = {};
  for (const style of required) {
    const resolved = resolveRequiredStyle(next, style);
    if (resolved.add) {
      if (next.length >= 32) throw new Error('The document can hold at most 32 state styles.');
      next.push(resolved.add);
    }
    styleIds[style.id] = resolved.id;
  }
  const id = freeId(template.id, new Set(entries.map(item => item.id)));
  const node = stateBody(template.entry.node, states.names);
  const rewrite = (node: CompositionNode): CompositionNode => {
    const next = mapChildren(node, rewrite);
    return next.type === 'state-tile' && next.binding.styleId && styleIds[next.binding.styleId] ? { ...next, binding: { ...next.binding, styleId: styleIds[next.binding.styleId] } } : next;
  };
  const body = rewrite(node);
  const built = fallbackBody(document, { ...template.entry, id, node: body });
  return { document: { ...withStates(document), ...(next.length !== styles.length ? { stateStyles: { type: 'state-styles@1', styles: next } } : {}), componentLibrary: [...entries, built] },
    installed: { entry: built, params: built.params ?? [], styleIds } };
}

export function withTemplates(document: CompositionDocument, needs: readonly TemplateNeed[] | Readonly<Record<string, string>>): { document: CompositionDocument; installed: ReadonlyMap<string, InstalledTemplate> } {
  const list: readonly TemplateNeed[] = Array.isArray(needs) ? needs : Object.entries(needs).map(([id, entityId]) => ({ id, entityId }));
  const installed = new Map<string, InstalledTemplate>();
  for (const need of list) {
    const template = templateOf(typeof need === 'string' ? need : 'entry' in need ? need : 'template' in need ? need.template : 'id' in need ? need.id : 'templateId' in need ? need.templateId : (need as readonly [MakerTemplate | string, string])[0]);
    const entityId = typeof need === 'object' && 'entityId' in need ? need.entityId : Array.isArray(need) ? need[1] : undefined;
    const result = installTemplate(document, template, entityId);
    document = result.document;
    const previous = installed.get(template.id);
    installed.set(template.id, previous ? { ...result.installed, styleIds: { ...previous.styleIds, ...result.installed.styleIds } } : result.installed);
  }
  return { document, installed };
}

export function templateRef(template: MakerTemplate, id: string, installed: InstalledTemplate, options: { entityId?: string; entities?: Readonly<Record<string, string>>; deviceClass?: string; name?: string; title?: string; icon?: string; styleId?: string; follow?: Json; values?: Record<string, Json> } = {}): ComponentRefNode {
  const entry = installed.entry, params = entry.params ?? installed.params;
  const entityId = options.entityId ?? template.sample.entityId;
  const entity = { entityId, deviceClass: options.deviceClass };
  const args = defaultArgs(entry) ?? {}, values: Record<string, Json> = {};
  const first = template.questions.find(question => question.role === 'entity');
  for (const question of template.questions) {
    const param = params.find(item => item.name === question.param);
    if (!param) continue;
    if (question.role === 'entity' && param.kind === 'entity-id') {
      const supplied = options.entities?.[question.param] ?? (question === first ? options.entityId ?? template.sample.entityId : undefined);
      const blank = typeof supplied === 'string' && (!supplied.trim() || supplied.trim().toLowerCase() === 'none');
      args[param.name] = question.optional && (supplied === undefined || blank) ? 'sensor.placeholder_unconfigured'
        : supplied ?? (question.initial?.(entity) ?? template.sample.entities?.[question.param]?.entityId ?? args[param.name]);
    }
    if (question.role === 'title' && param.kind !== 'value') args[param.name] = options.name?.trim() || options.title?.trim() || (typeof args[param.name] === 'string' && args[param.name] ? args[param.name] : question.initial?.(entity) || template.name);
    if (question.role === 'icon' && param.kind !== 'value') args[param.name] = options.icon ?? question.initial?.(entity) ?? args[param.name] ?? '';
    if (question.role === 'style' && param.kind === 'value') {
      const style = question.initial?.(entity);
      if (style && (options.styleId || installed.styleIds[style])) values[param.name] = options.styleId ?? installed.styleIds[style];
    }
    if (question.role === 'option' && param.kind === 'value' && question.initial) values[param.name] = question.initial(entity);
    if (question.role === 'state' && param.kind === 'state-id' && options.values?.[param.name] !== undefined) args[param.name] = String(options.values[param.name]);
  }
  if (!template.questions.some(question => question.role === 'entity' && params.some(param => param.name === question.param && param.kind === 'entity-id'))) {
    const entities = params.filter(param => param.kind === 'entity-id');
    if (entities.length === 1) args[entities[0].name] = entityId;
  }
  if (options.follow && params.some(param => param.name === 'swipeFollow')) values.swipeFollow = options.follow;
  for (const [key, value] of Object.entries(options.values ?? {})) if (params.some(param => param.name === key && param.kind === 'value')) values[key] = value;
  return { id, type: 'component-ref', layout: { span: 1 }, componentId: entry.id, ...(Object.keys(args).length ? { args } : {}), ...(Object.keys(values).length ? { values } : {}) };
}
