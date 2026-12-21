import type { ComponentEntry, ComponentRefNode, CompositionDocument } from './schema';
import type { Operand, Predicate } from './expression';
import type { StateStyleDefinition } from './state-styles';
import type { CommitPolicy } from './continuous-commit';
import type { FollowPolicy } from './continuous-follow';
import { LIGHT_FADE_SECONDS, recommendedLightFade, transitionField } from './commit-fade';

const literal = <T extends string | number | boolean>(value: T): { type: 'literal'; value: T } => ({ type: 'literal', value });
const state = (value: string, sourceId = 'src-entity'): Predicate => ({ type: 'state', sourceId, path: ['state'], in: [value] });
const read = (sourceId: string, path: string[]): Operand => ({ type: 'read', from: { type: 'source', sourceId, path }, as: 'number', missing: 'unavailable' });
const brightness = (sourceId = 'src-entity') => read(sourceId, ['attributes', 'brightness']);
const modes = ['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww'] as const;
const includes = (mode: string, sourceId = 'src-entity'): Predicate => ({ type: 'compare', op: 'eq', left: { type: 'list-includes', from: { type: 'source', sourceId, path: ['attributes', 'supported_color_modes'] }, value: literal(mode) }, right: literal(true) });
const above = (sourceId = 'src-entity'): Predicate => ({ type: 'compare', op: 'above', left: brightness(sourceId), right: literal(-1) });
export const lightDimmable = (sourceId = 'src-entity'): Predicate => ({ type: 'all', of: [{ type: 'any', of: modes.map(mode => includes(mode, sourceId)) }, above(sourceId)] });
export const lightSwipeEnabled = (sourceId = 'src-entity') => ({ condition: { type: 'any' as const, of: [...modes.map(mode => includes(mode, sourceId)), above(sourceId)] }, whenUnknown: 'disabled' as const });
const rounded = (sourceId = 'src-entity'): Operand => ({ type: 'math', op: 'round', args: [{ type: 'math', op: 'divide', args: [{ type: 'math', op: 'multiply', args: [brightness(sourceId), literal(100)] }, literal(255)] }] });
export const lightSwipeValue = (sourceId = 'src-entity'): Operand => ({ type: 'choose', cases: [
  { when: state('off', sourceId), then: literal(0) },
  { when: { type: 'all', of: [state('on', sourceId), lightDimmable(sourceId)] }, then: rounded(sourceId) },
  { when: state('on', sourceId), then: literal(100) },
], otherwise: brightness(sourceId) });
const subtitle = (sourceId = 'src-entity'): Extract<Operand, { type: 'choose' }> => ({ type: 'choose', cases: [
  { when: state('off', sourceId), then: literal('Off') },
  { when: { type: 'all', of: [state('on', sourceId), lightDimmable(sourceId)] }, then: { type: 'format', pattern: '{value}%', args: { value: rounded(sourceId) } } },
  { when: state('on', sourceId), then: literal('On') },
], otherwise: literal('Unavailable') });

const solid = (red: number, green: number, blue: number) => ({ type: 'solid-rgb' as const, red, green, blue });
const neutral = { type: 'solid-appearance' as const, light: solid(110, 110, 115), dark: solid(142, 142, 147) };
const style = (id: string, domain: string): StateStyleDefinition => ({
  id, name: id === 'light-power' ? 'Light Power' : id === 'switch-power' ? 'Switch Power' : 'Boolean Power', domain, actionId: 'power',
  rules: [
    { states: ['on'], class: 'resting', active: true, text: 'On', action: { verb: 'Turn Off', icon: 'power', service: 'turn_off' } },
    { states: ['off'], class: 'resting', active: false, text: 'Off', glyphTint: neutral, action: { verb: 'Turn On', icon: 'power', service: 'turn_on' } },
    { states: ['unavailable', 'unknown'], class: 'unknown', active: false, icon: 'lightbulb.slash', text: 'Unavailable' },
  ],
  fallback: { class: 'unknown', active: false, icon: 'lightbulb.slash', text: 'Unavailable' },
});
export const lightPowerStyles = [style('light-power', 'light'), style('switch-power', 'switch'), style('boolean-power', 'input_boolean')];

const symbol = (name: string) => ({ type: 'sf-symbol' as const, name, rendering: 'canonical' as const, unavailable: 'fallback' as const });
const service = (name: string, data = false) => ({
  type: 'call-service' as const, domain: 'light', service: name, target: { entity_id: { type: 'literal' as const, value: 'light.example' } },
  ...(data ? { data: { type: 'object' as const, fields: { brightness_pct: { type: 'control' as const }, transition: literal(LIGHT_FADE_SECONDS) } } } : {}),
});
const param = (name: string, kind: 'entity-id' | 'text' | 'symbol' | 'value') => ({ name, kind });
const binding = (param: string, field: string, nodeId = 'tile', sourceId?: string) => ({ param, field, ...(sourceId ? { sourceId } : { nodeId }) });
const common = [
  param('entity', 'entity-id'), param('title', 'text'), param('icon', 'symbol'),
];
const commonBindings = [
  binding('entity', 'entityId/value', 'tile', 'src-entity'), binding('entity', 'binding/entityId'), binding('title', 'title'), binding('icon', 'icon/name'),
];
const root = (title: string, styleId: string) => ({
  id: 'tile', title, type: 'state-tile' as const, layout: { span: 1 }, icon: symbol('lightbulb'),
  binding: { entityId: 'light.example', styleId },
  props: { glyphPlacement: 'leading' as const },
  filledWhen: state('on'),
});
export const lightTileTemplate: ComponentEntry = {
  id: 'tpl-light-tile', name: 'Light Tile', params: [...common, param('swipeEnabled', 'value'), param('swipeFollow', 'value')],
  sources: [{ id: 'src-entity', kind: 'ha-entity', entityId: { type: 'literal', value: 'light.example' } }],
  bindings: [...commonBindings, binding('entity', 'props/swipe/action/target/entity_id/value'), binding('entity', 'props/swipe/zeroAction/target/entity_id/value'), binding('swipeEnabled', 'props/swipe/enabledWhen'), binding('swipeFollow', 'props/swipe/follow')],
  node: { ...root('Light', 'light-power'), props: { ...root('Light', 'light-power').props, subtitle: { type: 'expr', value: subtitle() }, swipe: {
    axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, value: lightSwipeValue(), action: service('turn_on', true), zeroAction: service('turn_off'),
    commit: 'release', detent: 10, haptic: 'detent', band: true, rest: 'grabber', zeroWord: 'Off', label: 'brightness', format: '{value}%', enabledWhen: lightSwipeEnabled(),
  } } },
};
export const powerTileTemplate: ComponentEntry = {
  id: 'tpl-power-tile', name: 'Power Light Tile', params: [...common, param('styleId', 'value')],
  sources: [{ id: 'src-entity', kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.example' } }],
  bindings: [...commonBindings.map(item => ({ ...item, ...('nodeId' in item ? { nodeId: 'power-tile' } : {}) })), binding('styleId', 'binding/styleId', 'power-tile')],
  node: { ...root('Power', 'switch-power'), id: 'power-tile', binding: { entityId: 'switch.example', styleId: 'switch-power' } },
};
export const lightTemplates = [lightTileTemplate, powerTileTemplate];
export function installLightTemplates(
  document: CompositionDocument,
  options: { overwrite?: boolean; commit?: CommitPolicy; transition?: number } = {},
): CompositionDocument {
  const styles = document.stateStyles?.styles ?? [];
  const entries = document.componentLibrary ?? [];
  const previous = entries.find(item => item.id === 'tpl-light-tile');
  const oldCommit = previous?.node.type === 'state-tile' ? previous.node.props.swipe?.commit : undefined;
  const commit = options.commit ?? oldCommit ?? 'release';
  const oldAction = previous?.node.type === 'state-tile' ? previous.node.props.swipe?.action : undefined;
  const oldTransition = oldAction?.data && 'fields' in oldAction.data ? oldAction.data.fields.transition : undefined;
  const transition = options.transition !== undefined ? options.transition > 0 ? literal(options.transition) : undefined
    : options.commit !== undefined ? literal(recommendedLightFade(options.commit))
      : previous ? (transitionField(oldAction).present ? oldTransition : undefined) : literal(LIGHT_FADE_SECONDS);
  const templates = lightTemplates.map(entry => {
    if (entry.id !== 'tpl-light-tile' || entry.node.type !== 'state-tile' || !entry.node.props.swipe) return entry;
    const swipe = entry.node.props.swipe, action = swipe.action;
    const data = action?.data && 'fields' in action.data ? action.data : undefined;
    const fields = { ...data?.fields };
    if (transition !== undefined) fields.transition = transition; else delete fields.transition;
    const nextAction = action && { ...action, ...(data ? { data: { ...data, fields } } : {}) };
    return { ...entry, node: { ...entry.node, props: { ...entry.node.props, swipe: { ...swipe, commit, ...(nextAction ? { action: nextAction } : {}) } } } };
  });
  let authored: ComponentEntry | undefined;
  if (!options.overwrite && previous?.node.type === 'state-tile' && previous.node.props.swipe && (options.commit !== undefined || options.transition !== undefined)) {
    const node = previous.node, swipe = node.props.swipe!, action = swipe.action;
    const data = action?.data && 'fields' in action.data ? action.data : undefined;
    const fields = { ...data?.fields };
    if (transition !== undefined) fields.transition = transition; else delete fields.transition;
    const nextAction = action && { ...action, ...(Object.keys(fields).length ? { data: { type: 'object' as const, fields } } : { data: undefined }) };
    if (nextAction && !Object.keys(fields).length) delete nextAction.data;
    authored = { ...previous, node: { ...node, props: { ...node.props, swipe: { ...swipe, commit, ...(nextAction ? { action: nextAction } : {}) } } } };
  }
  if (options.overwrite) {
    const styleIds = new Set(lightPowerStyles.map(item => item.id));
    const templateIds = new Set(lightTemplates.map(item => item.id));
    return {
      ...document,
      stateStyles: { type: 'state-styles@1', styles: [...styles.filter(item => !styleIds.has(item.id)), ...lightPowerStyles] },
      componentLibrary: [...entries.filter(item => !templateIds.has(item.id)), ...templates],
    };
  }
  const styleIds = new Set(styles.map(item => item.id));
  const templateIds = new Set(entries.map(item => item.id));
  return {
    ...document,
    stateStyles: { type: 'state-styles@1', styles: [...styles, ...lightPowerStyles.filter(item => !styleIds.has(item.id))] },
    componentLibrary: [...entries.map(item => item.id === authored?.id ? authored : item), ...templates.filter(item => !templateIds.has(item.id))],
  };
}
export interface InstalledLightIds {
  styles: { light: string; switch: string; boolean: string };
  templates: { light: string; power: string };
}
/**
 * Ensures the canonical light styles and templates, replacing stale definitions at their canonical ids.
 */
export function ensureLightTemplates(document: CompositionDocument): { document: CompositionDocument; ids: InstalledLightIds } {
  return {
    document: installLightTemplates(document, { overwrite: true }),
    ids: {
      styles: { light: 'light-power', switch: 'switch-power', boolean: 'boolean-power' },
      templates: { light: 'tpl-light-tile', power: 'tpl-power-tile' },
    },
  };
}
export function lightTemplateRef(
  id: string,
  title: string,
  entity: string,
  options: { icon?: string; styleId?: string; ids?: InstalledLightIds; follow?: FollowPolicy } = {},
): ComponentRefNode {
  const light = entity.startsWith('light.');
  const componentId = light ? (options.ids?.templates.light ?? 'tpl-light-tile') : (options.ids?.templates.power ?? 'tpl-power-tile');
  const powerStyleId = options.styleId ?? (entity.startsWith('input_boolean.')
    ? (options.ids?.styles.boolean ?? 'boolean-power')
    : (options.ids?.styles.switch ?? 'switch-power'));
  return { id, type: 'component-ref', layout: { span: 1 }, componentId,
    args: { entity, title, icon: options.icon ?? 'lightbulb' },
    ...(light ? options.follow ? { values: { swipeFollow: options.follow } } : {} : { values: { styleId: powerStyleId } }) };
}
