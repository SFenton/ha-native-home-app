import type { ComponentEntry, CompositionNode } from '../schema';
import type { Predicate } from '../expression';
import { findNode, ownedSources, readField } from '../components';
import { compositionChildren } from '../schema';
import { TEMPLATE_NODE_TYPES, type MakerTemplate } from './types';

export const SOURCE = 'src-entity';
export const literal = <T extends string | number | boolean>(value: T) => ({ type: 'literal' as const, value });
export const symbol = (name: string) => ({ type: 'sf-symbol' as const, name, rendering: 'canonical' as const, unavailable: 'fallback' as const });
export const points = (value: number) => ({ type: 'points' as const, value });
export const token = (name: 'xs' | 's' | 'm' | 'l') => ({ type: 'token' as const, name });
export const insets = (top: number, side: number, bottom = top) => ({ top: points(top), bottom: points(bottom), leading: points(side), trailing: points(side) });
export const rgb = (red: number, green: number, blue: number) => ({ type: 'solid-rgb' as const, red, green, blue });
export const rgba = (red: number, green: number, blue: number, alpha: number) => ({ type: 'rgba' as const, red, green, blue, alpha });
export const pair = <T extends ReturnType<typeof rgb> | ReturnType<typeof rgba>>(light: T, dark: T) => ({ type: 'solid-appearance' as const, light, dark });
export const is = (...states: string[]): Predicate => ({ type: 'state', sourceId: SOURCE, path: ['state'], in: states });
export const entitySource = (entityId: string) => ({ id: SOURCE, kind: 'ha-entity' as const, entityId: literal(entityId) });

export const numberedSuffix = (id: string, base: string): boolean => id.startsWith(`${base}-`) && /^\d+$/.test(id.slice(base.length + 1));

export function defineTemplate(template: Omit<MakerTemplate, 'entry'> & { entry: Omit<ComponentEntry, 'params' | 'bindings'> }): MakerTemplate {
  const { id, name, sources, node, ...rest } = template.entry;
  return { ...template, entry: { id, name, params: template.questions.map(({ param, kind, label }) => ({ name: param, kind, label })),
    ...(sources ? { sources } : {}), bindings: template.questions.flatMap(question => question.fields.map(field => ({
      param: question.param, ...(field.node ? { nodeId: field.node } : {}), ...(field.source ? { sourceId: field.source } : {}), field: field.field,
    }))), node, ...rest } };
}

export function assertGenericTemplateEntry(entry: ComponentEntry, localState?: MakerTemplate['localState']): void {
  const action = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    if ('type' in value && (value.type === 'domain' || value.type === 'model')) throw new Error('Template actions must be generic.');
    if ('model' in value) throw new Error('Template actions must not name a model.');
    for (const child of Object.values(value)) action(child);
  };
  const walk = (node: CompositionNode) => {
    if (!(TEMPLATE_NODE_TYPES as readonly string[]).includes(node.type)) throw new Error(`Template node ${node.type} is not generic.`);
    if ('binding' in node && node.binding && typeof node.binding === 'object' && 'projection' in node.binding) throw new Error(`Template node ${node.id} has a model projection.`);
    if (node.type === 'state-tile') for (const [key, value] of Object.entries(node.props)) if (key.toLowerCase().includes('action') || key === 'swipe' || key === 'discs') action(value);
    if (node.type === 'bound-control') for (const key of ['onAction', 'offAction', 'color', 'options', 'optionsFrom'] as const) action(key in node ? (node as unknown as Record<string, unknown>)[key] : (node.props as unknown as Record<string, unknown>)[key]);
    if (node.type === 'repeat') { action(node.props.checkable); action(node.props.swipeActions); }
    if ('action' in node) action(node.action);
    if (node.type === 'local-tabs' && !localState?.some(field => field.id === node.props.stateId) && !(entry.id === 'tpl-weather-forecast' && node.props.stateId === 'weather-mode')) throw new Error(`Template tab state ${node.props.stateId} is not declared.`);
    compositionChildren(node).forEach(walk);
  };
  walk(entry.node);
  if (entry.sources?.some(source => source.kind !== 'ha-entity' && source.model !== 'stream@1')) throw new Error('Template sources must be ha-entity or stream@1.');
  if (entry.flows?.some(source => source.kind !== 'model' || source.model !== 'pipeline@1' || !['ha-subscription', 'entity-attribute', 'entities', 'none'].includes(source.inputs.request.type))) throw new Error('Template flows must be read-only.');
}

/** The first bound field is the argument's default, as for any other saved component. */
export function defaultArgs(entry: ComponentEntry): Record<string, string> | undefined {
  const params = entry.params?.filter(param => param.kind !== 'value');
  if (!params?.length) return undefined;
  const args: Record<string, string> = {};
  for (const param of params) {
    const binding = entry.bindings?.find(item => item.param === param.name);
    const owner = binding?.nodeId ? findNode(entry.node, binding.nodeId) : ownedSources(entry).find(source => source.id === binding?.sourceId);
    const value = binding ? readField(owner, binding.field) : undefined;
    args[param.name] = typeof value === 'string' ? value : '';
  }
  return args;
}
