import type { ComponentEntry, ComponentRefNode, CompositionDocument } from '../schema';
import type { StateStyleDefinition } from '../state-styles';
import { COMPONENT_LIMITS } from '../components';
import { defaultArgs, numberedSuffix } from './parts';
import { resolveRequiredStyle } from './power-styles';
import { matchesTemplateEntry, templateById } from './registry';
import type { InstalledTemplate, MakerTemplate } from './types';
import type { Json } from '../../types';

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
const styleFor = (template: MakerTemplate, entityId: string): StateStyleDefinition | undefined => {
  const question = template.questions.find(item => item.role === 'style');
  const id = question?.initial?.(entityId);
  return template.styles.find(style => style.id === id);
};

export function installTemplate(document: CompositionDocument, template: MakerTemplate, entityId = template.sample.entityId, saved?: ComponentEntry): Result {
  const entries = document.componentLibrary ?? [], styles = document.stateStyles?.styles ?? [];
  const canonical = entries.find(entry => entry.id === template.id);
  const reused = canonical?.params?.some(param => param.kind === 'entity-id') ? canonical : undefined;
  const existing = reused ?? (canonical ? entries.find(entry => numberedSuffix(entry.id, template.id) && matchesTemplateEntry(entry, template)) : undefined);
  const entry = saved ?? reused ?? existing;
  if (entry) {
    const question = template.questions.find(item => item.role === 'style');
    if (question && entry.params?.some(param => param.name === question.param && param.kind === 'value')) {
      const required = styleFor(template, entityId);
      if (required) {
        const resolved = resolveRequiredStyle(styles, required);
        if (resolved.add && styles.length >= 32) throw new Error('The document can hold at most 32 state styles.');
        return { document: resolved.add ? { ...document, stateStyles: { type: 'state-styles@1', styles: [...styles, resolved.add] } } : document,
          installed: { entry, params: entry.params ?? [], styleIds: { [required.id]: resolved.id } } };
      }
    }
    return { document, installed: { entry, params: entry.params ?? [], styleIds: {} } };
  }
  if (entries.length >= COMPONENT_LIMITS.entries) throw new Error('The document can hold at most 100 component library entries.');
  const required = new Set<StateStyleDefinition>();
  for (const style of template.styles) if (style.id === (template.entry.node.type === 'state-tile' ? template.entry.node.binding.styleId : undefined)) required.add(style);
  const selected = styleFor(template, entityId);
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
  const node = template.entry.node;
  const body = node.type === 'state-tile' && node.binding.styleId && styleIds[node.binding.styleId] ? { ...node, binding: { ...node.binding, styleId: styleIds[node.binding.styleId] } } : node;
  const built: ComponentEntry = { ...template.entry, id, node: body };
  return { document: { ...document, ...(next.length !== styles.length ? { stateStyles: { type: 'state-styles@1', styles: next } } : {}), componentLibrary: [...entries, built] },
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

export function templateRef(template: MakerTemplate, id: string, installed: InstalledTemplate, options: { entityId?: string; name?: string; title?: string; icon?: string; styleId?: string; follow?: Json; values?: Record<string, Json> } = {}): ComponentRefNode {
  const entry = installed.entry, params = entry.params ?? installed.params;
  const entityId = options.entityId ?? template.sample.entityId;
  const args = defaultArgs(entry) ?? {}, values: Record<string, Json> = {};
  for (const question of template.questions) {
    const param = params.find(item => item.name === question.param);
    if (!param) continue;
    if (question.role === 'entity' && param.kind === 'entity-id') args[param.name] = entityId;
    if (question.role === 'title' && param.kind !== 'value') args[param.name] = options.name?.trim() || options.title?.trim() || (typeof args[param.name] === 'string' && args[param.name] ? args[param.name] : question.initial?.(entityId) || template.name);
    if (question.role === 'icon' && param.kind !== 'value') args[param.name] = options.icon ?? question.initial?.(entityId) ?? args[param.name] ?? '';
    if (question.role === 'style' && param.kind === 'value') {
      const style = question.initial?.(entityId);
      if (style && (options.styleId || installed.styleIds[style])) values[param.name] = options.styleId ?? installed.styleIds[style];
    }
  }
  if (!template.questions.some(question => question.role === 'entity' && params.some(param => param.name === question.param && param.kind === 'entity-id'))) {
    const entities = params.filter(param => param.kind === 'entity-id');
    if (entities.length === 1) args[entities[0].name] = entityId;
  }
  if (options.follow && params.some(param => param.name === 'swipeFollow')) values.swipeFollow = options.follow;
  for (const [key, value] of Object.entries(options.values ?? {})) if (params.some(param => param.name === key && param.kind === 'value')) values[key] = value;
  return { id, type: 'component-ref', layout: { span: 1 }, componentId: entry.id, ...(Object.keys(args).length ? { args } : {}), ...(Object.keys(values).length ? { values } : {}) };
}
