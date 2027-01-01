import { averageFixed, catalogByKey, catalogAvailability, lift, type BlockCatalogEntry, type CanvasHost, type GraphJSON, type GraphNode, type GraphScopeKind, type LogicGraph, type PortType } from '../../shared/composition/graph';
import { mathArity, type Operand, type Predicate } from '../../shared/composition/expression';
import type { Json } from '../../shared/types';
import type { FragmentKind } from '../../shared/composition/graph/grammar';
import { newStep, stepNames } from '../data/flow';
import type { PipelineStep } from '../../shared/composition/pipeline/schema';
import { copy, record } from '../../shared/composition/graph/json';
import { indexGraph, type CanvasGraphIndex } from './graph-index';

const words: Record<string, string> = {
  'boolean': 'Yes / No', 'entity-id': 'Entity ID', 'structured': 'Structured Value', 'source': 'Entity',
  'read': 'Attribute', 'raw-state': 'Raw State', 'last-changed': 'Last Changed', 'list-count': 'List Size', 'list-includes': 'List Contains',
  'viewer': 'Viewer Value', 'control': 'Control Value', 'item': 'This Item', 'index': 'Item Position', 'section': 'Section Value', 'param': 'Flow Setting',
  'today': 'Today', 'now': 'Now', 'now-second': 'Now Each Second', 'days-between': 'Days Between', 'seconds-between': 'Seconds Between',
  'progress': 'Progress Between', 'map': 'Match Value', 'choose': 'If / Otherwise', 'list': 'Make List', 'object': 'Make Record',
  'count': 'How Many Checks', 'format': 'Format', 'state': 'Entity State', 'numeric': 'Entity Number',
  'viewer-person': "Viewer's Person State", 'eq': 'Is', 'ne': 'Is Not', 'above': 'Is Above', 'below': 'Is Below', 'entities': 'Many Entities',
  'before': 'Is Before', 'after': 'Is After', 'in': 'Is One Of', 'exists': 'Has a Value', 'all': 'All Of', 'any': 'Any Of', 'not': 'Not',
  'logic-ref': 'Use Output', 'hole': 'Template Setting', 'text': 'Text Slot', 'look-rules': 'Look Rules', 'action-rules': 'Action Rules',
  'bound-symbol': 'Bound Symbol', 'field': 'Field', 'for-each': 'For Each', 'bundle-outputs': 'Output Bundle', 'group': 'Group',
  'trim': 'Trim Text', 'lower': 'Lowercase', 'upper': 'Uppercase', 'length': 'Text Length', 'starts-with': 'Starts With', 'split': 'Split Text', 'slice': 'Slice Text',
  'flat-map': 'Flat Map', 'find': 'Find Item', 'at': 'Item At', 'join': 'Join List', 'concat': 'Join Lists', 'toggle-member': 'Toggle List Member',
  'start-of-day': 'Start of Day', 'add-days': 'Add Days', 'parse-time': 'Parse Time', 'format-pattern': 'Format Pattern', 'weekday': 'Weekday', 'present-arg': 'Passed Value',
};
const title = (text: string) => text.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
export function blockFields(value: GraphJSON | undefined): Readonly<Record<string, GraphJSON>> | undefined {
  return record(value) ? value : undefined;
}
export function blockName(key: string): string {
  const entry = catalogByKey.get(key);
  if (!entry) return key === 'opaque' ? 'Preserved JSON' : title(key.replaceAll('.', ' '));
  if (entry.grammar === 'step') return stepNames[entry.variant as PipelineStep['op']];
  if (entry.grammar === 'operand.viewer') return 'Viewer Value';
  if (entry.grammar === 'predicate.viewer') return 'Viewer Matches';
  if (entry.key === 'recipe.average-fixed') return 'Average Fixed Values';
  if (entry.grammar.startsWith('destination')) return words[entry.variant] ?? title(entry.variant);
  const keyName = ['value', 'operand', 'condition'].includes(entry.variant) ? entry.grammar.split('.').at(-1)! : entry.variant;
  if (entry.grammar === 'operand.literal' && entry.variant === 'text') return 'Text';
  return words[keyName] ?? title(keyName);
}
export function fixedAverage(graph: LogicGraph, node: GraphNode, index?: CanvasGraphIndex): boolean {
  if (node.catalogKey !== 'operand.math.divide') return false;
  const indexed = index ?? indexGraph(graph);
  const sum = indexed.source(node.id, '/args/0'), divisor = indexed.source(node.id, '/args/1');
  const value = blockFields(divisor?.payload.value);
  return sum?.catalogKey === 'operand.math.add' && sum.inputs.length >= 2 && sum.inputs.length <= 8
    && value !== undefined && value.type === 'literal' && value.value === sum.inputs.length;
}
export function generatedName(node: GraphNode, graph?: LogicGraph, index?: CanvasGraphIndex): string { return graph && fixedAverage(graph, node, index) ? 'Average' : blockName(node.catalogKey); }
export function settingLabel(node: GraphNode, graph?: LogicGraph): string | undefined {
  if (node.payload.kind !== 'hole') return undefined;
  const name = node.payload.value.name;
  const owner = graph?.nodes.find(candidate => candidate.payload.kind === 'logic-entry' && candidate.scopeId === node.scopeId);
  if (owner?.payload.kind === 'logic-entry') return owner.payload.value.params.find(param => param.name === name)?.label ?? name;
  for (const root of graph?.roots ?? []) {
    const document = blockFields(root.destination.context?.document);
    const library = document?.logicLibrary;
    const entry = Array.isArray(library) ? library.map(blockFields).find(entry => entry?.id === root.anchor.id) : undefined;
    const params = entry?.params;
    const param = Array.isArray(params) ? params.map(blockFields).find(param => param?.name === name) : undefined;
    if (typeof param?.label === 'string') return param.label;
  }
  return name;
}
export function nodeTitle(node: GraphNode, graph?: LogicGraph, index?: CanvasGraphIndex): string {
  return node.annotation?.label ?? settingLabel(node, graph) ?? generatedName(node, graph, index);
}
export function nodeName(node: GraphNode, graph?: LogicGraph, index?: CanvasGraphIndex): string {
  const generated = generatedName(node, graph, index);
  const title = nodeTitle(node, graph, index);
  return title !== generated ? `${title}, ${generated}` : generated;
}
export function portLabel(binding: string, node?: GraphNode, graph?: LogicGraph, index?: CanvasGraphIndex): string {
  if (node) {
    if (binding === 'value') return 'Result';
    if (graph && fixedAverage(graph, node, index)) return binding === '/args/0' ? 'Total' : 'Count';
    if (['predicate.all.value', 'predicate.any.value'].includes(node.catalogKey) && binding.startsWith('/of/')) {
      const source = graph && (index ?? indexGraph(graph)).source(node.id, binding);
      return source ? nodeName(source, graph, index) : `Check ${Number(binding.split('/').at(-1)) + 1}`;
    }
    const value = blockFields(node.payload.value);
    if (value?.type === 'math') {
      const index = Number(binding.split('/').at(-1));
      const labels: Record<string, string[]> = { add: ['Value', 'Plus'], subtract: ['Value', 'Minus'], multiply: ['Value', 'Times'], divide: ['Value', 'By'], clamp: ['Value', 'Minimum', 'Maximum'], scale: ['Value', 'From minimum', 'From maximum', 'To minimum', 'To maximum'] };
      return labels[String(value.op)]?.[index] ?? (index ? `Value ${index + 1}` : 'Value');
    }
    if (value?.type === 'compare') return binding === '/left' ? 'Value' : ['above', 'below', 'before', 'after'].includes(String(value.op)) ? 'Than' : 'Equals';
    if (binding === '/cases/0/when') return 'If';
    if (binding === '/cases/0/then') return 'Then';
  }
  const parts = binding.split('/').filter(Boolean);
  if (parts[0] === 'cases') return `Rule ${Number(parts[1]) + 1} ${parts[2] === 'when' ? 'If' : 'Then'}`;
  if (parts[0] === 'of' && parts.length === 1) return 'Check';
  if (['of', 'args'].includes(parts[0]) && /^\d+$/.test(parts[1] ?? '')) return `Value ${Number(parts[1]) + 1}`;
  if (binding.endsWith('/sourceId')) return 'Entity';
  return parts.map(part => title(part.replaceAll('~1', '/').replaceAll('~0', '~'))).join(' ');
}
export function blockGroup(entry: BlockCatalogEntry): string {
  if (entry.grammar.startsWith('predicate')) return ['all', 'any', 'not'].some(name => entry.grammar === `predicate.${name}`) ? 'Combine' : ['viewer', 'viewer-person'].some(name => entry.grammar === `predicate.${name}`) ? 'App' : ['predicate.state', 'predicate.numeric'].includes(entry.grammar) ? 'From Home' : 'Compare';
  if (entry.grammar === 'operand.math' || entry.grammar === 'recipe' && entry.variant.startsWith('average')) return 'Math';
  if (entry.grammar === 'operand.date' || entry.grammar === 'operand.clock' || entry.grammar === 'operand.format') return 'Text & Time';
  if (entry.grammar.startsWith('template')) return 'Templates';
  if (entry.grammar.startsWith('destination') || ['operand.viewer', 'operand.control'].includes(entry.grammar)) return 'App';
  if (entry.grammar.startsWith('request') || entry.key === 'selection.source' || ['read', 'raw-state', 'last-changed'].some(name => entry.grammar === `operand.${name}`)) return 'From Home';
  if (['step', 'output', 'frame', 'renderer.repeat', 'recipe', 'operand.list', 'operand.list-count', 'operand.list-includes', 'operand.count'].includes(entry.grammar)) return 'Lists & Repeats';
  if (entry.grammar === 'operand.choose' || entry.grammar === 'operand.map') return 'Choose';
  return 'Values';
}
export const paletteGroups = ['In This Flow', 'From Home', 'Compare', 'Combine', 'Math', 'Choose', 'Lists & Repeats', 'Text & Time', 'App', 'Values', 'Templates'] as const;
export function blockResult(entry: BlockCatalogEntry, sourceId?: string): PortType | undefined {
  const seed = blockSeed(entry, sourceId);
  return seed ? lift(seed.value, { kind: seed.kind }).graph.nodes[0]?.outputs[0]?.type : undefined;
}
const literal = (value: Json = 0): Operand => ({ type: 'literal', value });
const check = (): Predicate => ({ type: 'compare', op: 'eq', left: literal(1), right: literal(1) });
export interface BlockSeed { value: Json; kind: FragmentKind; readonly recipe?: 'average-fixed' }
export function blockSeed(entry: BlockCatalogEntry, sourceId = 'entity'): BlockSeed | undefined {
  if (entry.key === 'recipe.average-fixed') {
    const recipe = averageFixed([literal(0), literal(0)]);
    if (!recipe.ok) throw new Error(recipe.errors.map(error => error.message).join('; '));
    return { value: copy(recipe.value.ast), kind: 'operand', recipe: 'average-fixed' };
  }
  const name = entry.grammar.split('.').at(-1)!;
  if (entry.grammar === 'selection.source' || entry.key === 'selection.source') return { value: sourceId, kind: 'source-selection' };
  if (entry.grammar.startsWith('operand.')) {
    let value: Json;
    switch (name) {
      case 'literal': value = literal(entry.variant === 'number' ? 0 : entry.variant === 'boolean' ? true : entry.variant === 'entity-id' ? 'light.example' : entry.variant === 'structured' ? {} : entry.variant === 'null' ? null : 'Text'); break;
      case 'math': value = { type: 'math', op: entry.variant, args: Array.from({ length: mathArity[entry.variant as keyof typeof mathArity][0] }, () => literal(1)) }; break;
      case 'read': value = { type: 'read', from: { type: 'source', sourceId, path: ['state'] }, as: 'number', missing: 'unavailable' }; break;
      case 'raw-state': case 'last-changed': value = { type: name, sourceId }; break;
      case 'list-count': case 'list-includes': value = { type: name, from: { type: 'source', sourceId, path: ['attributes', 'items'] }, ...(name === 'list-includes' ? { value: literal('on') } : {}) }; break;
      case 'viewer': value = { type: name, field: 'userId' }; break;
      case 'control': case 'index': value = { type: name }; break;
      case 'item': value = { type: name, path: [] }; break;
      case 'param': value = { type: name, name: 'value' }; break;
      case 'clock': value = { type: name, part: entry.variant }; break;
      case 'date': value = { type: name, op: entry.variant, from: { type: 'clock', part: 'today' }, to: { type: 'clock', part: 'now' } }; break;
      case 'format': value = { type: name, pattern: '{value}', args: { value: literal('Text') } }; break;
      case 'choose': value = { type: name, cases: [{ when: check(), then: literal('Yes') }], otherwise: literal('No') }; break;
      case 'map': value = { type: name, of: literal(1), cases: [{ equals: 1, then: literal('Yes') }], otherwise: literal('No') }; break;
      case 'list': value = { type: name, items: [literal(1)] }; break;
      case 'object': value = { type: name, fields: { value: literal(1) } }; break;
      case 'count': value = { type: name, of: [{ test: check() }] }; break;
      default: return undefined;
    }
    return { value, kind: 'operand' };
  }
  if (entry.grammar.startsWith('predicate.')) {
    const value: Json = name === 'state' ? { type: name, sourceId, path: ['state'], in: ['on'] }
      : name === 'numeric' ? { type: name, sourceId, path: ['state'], above: literal(0) }
        : name === 'viewer' ? { type: name, isAdmin: true }
          : name === 'viewer-person' ? { type: name, in: ['home'] }
            : name === 'compare' ? { ...check(), op: entry.variant }
              : name === 'in' ? { type: name, value: literal(1), in: [literal(1)] }
                : name === 'exists' ? { type: name, value: literal(1) }
                  : name === 'not' ? { type: name, of: check() } : { type: name, of: [check(), check()] };
    return { value, kind: 'condition' };
  }
  if (entry.grammar === 'step') return { value: newStep(entry.variant as PipelineStep['op'], 'step'), kind: 'step' };
  if (entry.grammar === 'output') return { value: { kind: entry.variant, ...(['rows', 'records'].includes(entry.variant) ? { row: { title: literal('Text') } } : {}) }, kind: 'output' };
  if (entry.grammar === 'request') return { kind: 'request', value: entry.variant === 'none' ? { type: 'none', value: { type: 'list', items: [] } }
    : entry.variant === 'entities' ? { type: 'entities', entityIds: [literal('light.example')], attributes: [] }
      : entry.variant === 'entity-attribute' ? { type: 'entity-attribute', entityId: literal('sensor.example'), attribute: 'items' }
        : { type: 'service-response', domain: 'calendar', service: 'get_events', responseShape: { kind: 'object', fields: {} } } };
  if (entry.grammar === 'destination' && entry.variant === 'text') return { kind: 'slot', value: { type: 'expr', value: literal('Text'), fallback: '' } };
  return undefined;
}
export function paletteAvailability(entry: BlockCatalogEntry, scope: GraphScopeKind, capabilities: readonly string[], sourceId?: string): { enabled: boolean; reason?: string } {
  const available = catalogAvailability(entry.key, scope, capabilities);
  if (!available.enabled) return available;
  return blockSeed(entry, sourceId) ? available : { enabled: false, reason: 'Requires a destination or template supplied by the workspace host. Existing blocks remain preserved and editable in the canvas.' };
}
/**
 * The source a block reads: the wired source block's selection when one is connected, else the id written in the block itself (a block
 * lifted whole, such as a text slot whose read keeps its fallback). `graph-setting` marks a source that lives on a wired block, so a
 * disconnected port still reads as unchosen.
 */
function wiredSourceId(node: GraphNode, port: string, inline: unknown, index?: CanvasGraphIndex): unknown {
  const wired = index?.source(node.id, port)?.payload.value;
  if (wired !== undefined) return wired;
  return typeof inline === 'string' && inline !== 'graph-setting' ? inline : undefined;
}
function wiredSettingLabel(node: GraphNode, port: string, graph?: LogicGraph, index?: CanvasGraphIndex): string | undefined {
  const wired = index?.source(node.id, port);
  return wired?.payload.kind === 'hole' ? nodeTitle(wired, graph, index) : undefined;
}
export function nodeDetail(node: GraphNode, sources: CanvasHost['data']['sources'] = [], graph?: LogicGraph, index?: CanvasGraphIndex): string {
  index ??= graph ? indexGraph(graph) : undefined;
  const value = blockFields(node.payload.value);
  if (node.payload.kind === 'source-selection') return sources.find(source => source.id === node.payload.value)?.name ?? String(node.payload.value);
  if (!value) return '';
  if (graph && fixedAverage(graph, node, index)) return 'Fixed values · total divided by count';
  if (value.type === 'literal') return '';
  if (value.type === 'state') return [wiredSettingLabel(node, '/sourceId', graph, index), `State is ${Array.isArray(value.in) ? value.in.join(' or ') : ''}`].filter(Boolean).join(' · ');
  const from = value.from;
  const fromFields = blockFields(from);
  if (fromFields && typeof fromFields.sourceId === 'string') {
    const sourceId = wiredSourceId(node, '/from/sourceId', fromFields.sourceId, index);
    return [wiredSettingLabel(node, '/from/sourceId', graph, index) ?? sources.find(source => source.id === sourceId)?.name ?? (typeof sourceId === 'string' ? sourceId : 'Choose an entity'), Array.isArray(fromFields.path) ? fromFields.path.join(' · ') : ''].filter(Boolean).join(' · ');
  }
  if (typeof value.sourceId === 'string') {
    const sourceId = wiredSourceId(node, '/sourceId', value.sourceId, index);
    return wiredSettingLabel(node, '/sourceId', graph, index) ?? sources.find(source => source.id === sourceId)?.name ?? (typeof sourceId === 'string' ? sourceId : 'Choose an entity');
  }
  if (value.type === 'math' || value.type === 'compare' || value.type === 'all' || value.type === 'any') return '';
  return String(value.part ?? value.field ?? value.pattern ?? '');
}
