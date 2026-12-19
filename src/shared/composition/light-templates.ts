import type { ComponentEntry, ComponentRefNode, CompositionDocument } from './schema';
import type { Operand, Predicate } from './expression';
import type { StateStyleDefinition } from './state-styles';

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
  ...(data ? { data: { type: 'object' as const, fields: { brightness_pct: { type: 'control' as const } } } } : {}),
});
const param = (name: string, kind: 'entity-id' | 'text' | 'symbol' | 'value') => ({ name, kind });
const binding = (param: string, field: string, nodeId = 'tile', sourceId?: string) => ({ param, field, ...(sourceId ? { sourceId } : { nodeId }) });
const common = [
  param('entity', 'entity-id'), param('title', 'text'), param('icon', 'symbol'), param('density', 'value'),
];
const commonBindings = [
  binding('entity', 'entityId/value', 'tile', 'src-entity'), binding('entity', 'binding/entityId'), binding('title', 'title'), binding('icon', 'icon/name'), binding('density', 'props/density'),
];
const root = (title: string, styleId: string) => ({
  id: 'tile', title, type: 'state-tile' as const, layout: { span: 1 }, icon: symbol('lightbulb'),
  binding: { entityId: 'light.example', styleId },
  props: { glyphPlacement: 'leading' as const, density: 'regular' as const },
  filledWhen: state('on'),
});
export const lightTileTemplate: ComponentEntry = {
  id: 'tpl-light-tile', name: 'Light Tile', params: [...common, param('swipeEnabled', 'value')],
  sources: [{ id: 'src-entity', kind: 'ha-entity', entityId: { type: 'literal', value: 'light.example' } }],
  bindings: [...commonBindings, binding('entity', 'props/swipe/action/target/entity_id/value'), binding('entity', 'props/swipe/zeroAction/target/entity_id/value'), binding('swipeEnabled', 'props/swipe/enabledWhen')],
  node: { ...root('Light', 'light-power'), props: { ...root('Light', 'light-power').props, subtitle: { type: 'expr', value: subtitle() }, swipe: {
    axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, value: lightSwipeValue(), action: service('turn_on', true), zeroAction: service('turn_off'),
    commit: 'release', detent: 10, haptic: 'detent', band: true, rest: 'track', zeroWord: 'Off', label: 'brightness', format: '{value}%', enabledWhen: lightSwipeEnabled(),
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
  options: { overwrite?: boolean } = {},
): CompositionDocument {
  const styles = document.stateStyles?.styles ?? [];
  const entries = document.componentLibrary ?? [];
  if (options.overwrite) {
    const styleIds = new Set(lightPowerStyles.map(item => item.id));
    const templateIds = new Set(lightTemplates.map(item => item.id));
    return {
      ...document,
      stateStyles: { type: 'state-styles@1', styles: [...styles.filter(item => !styleIds.has(item.id)), ...lightPowerStyles] },
      componentLibrary: [...entries.filter(item => !templateIds.has(item.id)), ...lightTemplates],
    };
  }
  const styleIds = new Set(styles.map(item => item.id));
  const templateIds = new Set(entries.map(item => item.id));
  return {
    ...document,
    stateStyles: { type: 'state-styles@1', styles: [...styles, ...lightPowerStyles.filter(item => !styleIds.has(item.id))] },
    componentLibrary: [...entries, ...lightTemplates.filter(item => !templateIds.has(item.id))],
  };
}
export interface InstalledLightIds {
  styles: { light: string; switch: string; boolean: string };
  templates: { light: string; power: string };
}
function allocate<T extends { id: string }>(
  existing: readonly T[],
  canonical: T,
  same: (a: T, b: T) => boolean,
): { id: string; added?: T } {
  const byId = new Map(existing.map(item => [item.id, item]));
  const current = byId.get(canonical.id);
  if (!current) return { id: canonical.id, added: canonical };
  if (same(current, canonical)) return { id: canonical.id };
  const match = existing.find(item => same({ ...item, id: canonical.id }, canonical));
  if (match) return { id: match.id };
  let suffix = 2;
  while (byId.has(`${canonical.id}-${suffix}`)) suffix += 1;
  const id = `${canonical.id}-${suffix}`;
  return { id, added: { ...canonical, id } };
}
const sameJson = <T,>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);
/**
 * Ensures the canonical light styles and templates exist in `document` without overwriting maker-authored
 * entries that share an id: on a collision, allocates a deterministic non-colliding id and returns the ids
 * to reference.
 */
export function ensureLightTemplates(document: CompositionDocument): { document: CompositionDocument; ids: InstalledLightIds } {
  const styles = [...(document.stateStyles?.styles ?? [])];
  const lightStyle = allocate(styles, lightPowerStyles[0], sameJson);
  if (lightStyle.added) styles.push(lightStyle.added);
  const switchStyle = allocate(styles, lightPowerStyles[1], sameJson);
  if (switchStyle.added) styles.push(switchStyle.added);
  const booleanStyle = allocate(styles, lightPowerStyles[2], sameJson);
  if (booleanStyle.added) styles.push(booleanStyle.added);

  const canonicalLight: ComponentEntry = lightStyle.id === 'light-power'
    ? lightTileTemplate
    : { ...lightTileTemplate, node: { ...lightTileTemplate.node, binding: { ...(lightTileTemplate.node as any).binding, styleId: lightStyle.id } } as any };
  const canonicalPower: ComponentEntry = switchStyle.id === 'switch-power'
    ? powerTileTemplate
    : { ...powerTileTemplate, node: { ...powerTileTemplate.node, binding: { ...(powerTileTemplate.node as any).binding, styleId: switchStyle.id } } as any };

  const entries = [...(document.componentLibrary ?? [])];
  const lightTpl = allocate(entries, canonicalLight, sameJson);
  if (lightTpl.added) entries.push(lightTpl.added);
  const powerTpl = allocate(entries, canonicalPower, sameJson);
  if (powerTpl.added) entries.push(powerTpl.added);

  return {
    document: { ...document, stateStyles: { type: 'state-styles@1', styles }, componentLibrary: entries },
    ids: {
      styles: { light: lightStyle.id, switch: switchStyle.id, boolean: booleanStyle.id },
      templates: { light: lightTpl.id, power: powerTpl.id },
    },
  };
}
export function lightTemplateRef(
  id: string,
  title: string,
  entity: string,
  options: { icon?: string; density?: 'regular' | 'compact'; styleId?: string; ids?: InstalledLightIds } = {},
): ComponentRefNode {
  const light = entity.startsWith('light.');
  const componentId = light ? (options.ids?.templates.light ?? 'tpl-light-tile') : (options.ids?.templates.power ?? 'tpl-power-tile');
  const powerStyleId = options.styleId ?? (entity.startsWith('input_boolean.')
    ? (options.ids?.styles.boolean ?? 'boolean-power')
    : (options.ids?.styles.switch ?? 'switch-power'));
  return { id, type: 'component-ref', layout: { span: 1 }, componentId,
    args: { entity, title, icon: options.icon ?? 'lightbulb' },
    ...(light ? options.density ? { values: { density: options.density } } : {} : { values: { styleId: powerStyleId, ...(options.density ? { density: options.density } : {}) } }) };
}
