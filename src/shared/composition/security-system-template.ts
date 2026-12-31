import type { Operand, Predicate } from './expression';
import type { ComponentEntry, ComponentRefNode, CompositionNode, InkValue } from './schema';

/**
 * The Security System template: a card with the system's state over a row of buttons. It is data, not a node kind. Every part is an ordinary stack, grid,
 * symbol, shape or text, so an author adds, removes, recolors or rewires a button like any other; neither the contract nor the app knows what it controls.
 */
const SOURCE = 'src-entity', EXAMPLE = 'alarm_control_panel.example';
const literal = <T extends string>(value: T) => ({ type: 'literal' as const, value });
const symbol = (name: string) => ({ type: 'sf-symbol' as const, name, rendering: 'canonical' as const, unavailable: 'fallback' as const });
const points = (value: number) => ({ type: 'points' as const, value });
const token = (name: 'xs' | 'm') => ({ type: 'token' as const, name });
const insets = (top: number, side: number, bottom = top) => ({ top: points(top), bottom: points(bottom), leading: points(side), trailing: points(side) });
const rgb = (red: number, green: number, blue: number) => ({ type: 'solid-rgb' as const, red, green, blue });
const rgba = (red: number, green: number, blue: number, alpha: number) => ({ type: 'rgba' as const, red, green, blue, alpha });
const pair = <T extends ReturnType<typeof rgb> | ReturnType<typeof rgba>>(light: T, dark: T) => ({ type: 'solid-appearance' as const, light, dark });
const is = (...states: string[]): Predicate => ({ type: 'state', sourceId: SOURCE, path: ['state'], in: states });
const layout = { span: 1 };

const white = rgb(255, 255, 255), green = rgb(67, 160, 71), blue = rgb(30, 136, 229), red = rgb(229, 57, 53), purple = rgb(142, 36, 170), slate = rgb(84, 110, 122);
const primary = pair(rgb(0, 0, 0), white), secondary = pair(rgba(60, 60, 67, 0.6), rgba(235, 235, 245, 0.6));
const idleFill = pair(rgba(118, 118, 128, 0.12), rgba(118, 118, 128, 0.24)), clear = rgba(255, 255, 255, 0);
const states = [
  { state: 'disarmed', text: 'Disarmed', icon: 'shield.slash.fill', fill: green },
  { state: 'armed_home', text: 'Armed Home', icon: 'shield.lefthalf.filled', fill: blue },
  { state: 'armed_away', text: 'Armed Away', icon: 'shield.fill', fill: red },
  { state: 'armed_night', text: 'Armed Night', icon: 'moon.fill', fill: purple },
  { state: 'triggered', text: 'Alarm Triggered', icon: 'exclamationmark.shield.fill', fill: red },
  { state: 'arming', text: 'Arming', icon: 'shield.fill', fill: slate },
  { state: 'disarming', text: 'Disarming', icon: 'shield.slash.fill', fill: slate },
  { state: 'pending', text: 'Pending', icon: 'shield.fill', fill: slate },
];
const buttons = [
  { key: 'disarm', state: 'disarmed', title: 'Disarm', icon: 'shield.slash', chosen: 'shield.slash.fill', service: 'alarm_disarm', fill: green, hint: 'Disarms the security system',
    confirmation: { type: 'additional' as const, style: 'alert' as const, title: 'Disarm the Security System?', message: 'Doors and motion stop triggering the alarm.', confirmLabel: 'Disarm', cancelLabel: 'Cancel' as const, destructive: true } },
  { key: 'home', state: 'armed_home', title: 'Home', icon: 'house', chosen: 'house.fill', service: 'alarm_arm_home', fill: blue, hint: 'Sets the security system to Home' },
  { key: 'away', state: 'armed_away', title: 'Away', icon: 'figure.walk', chosen: 'figure.walk', service: 'alarm_arm_away', fill: red, hint: 'Sets the security system to Away' },
  { key: 'night', state: 'armed_night', title: 'Night', icon: 'moon', chosen: 'moon.fill', service: 'alarm_arm_night', fill: purple, hint: 'Sets the security system to Night' },
];
const steady = [...buttons.map(item => item.state), 'triggered'];

// By rule, as the colours are, so the words change with them at a tap. A rule has no answer for an entity that is not there, so the raw state says that first.
const stateText: Operand = { type: 'map', of: { type: 'raw-state', sourceId: SOURCE }, cases: ['unavailable', 'unknown'].map(equals => ({ equals, then: literal('Unavailable') })),
  otherwise: { type: 'choose', cases: states.map(item => ({ when: is(item.state), then: literal(item.text) })), otherwise: literal('Unavailable') } };
const changed: Operand = { type: 'last-changed', sourceId: SOURCE };
const since = (style: 'time' | 'short-date'): Operand => ({ type: 'format', pattern: 'Security System · Since {when}', args: { when: changed }, formats: { when: { date: { style } } } });
// The time today, the date before; the name alone while the entity is unavailable or does not say when it changed.
const daysAgo: Operand = { type: 'date', op: 'days-between', from: { type: 'clock', part: 'today' }, to: changed };
const detail: Operand = { type: 'choose', otherwise: literal('Security System'),
  cases: [{ when: is(...states.map(item => item.state)), then: { type: 'map', of: daysAgo, cases: [{ equals: 0, then: since('time') }], otherwise: since('short-date') } }] };

const ruled = <T>(state: string, then: T, otherwise: T) => ({ type: 'conditional' as const, cases: [{ when: is(state), then }], otherwise });
// The clear disc gives every icon the same height, so the labels share a line.
const button = (item: typeof buttons[number]): CompositionNode => {
  const id = `security-${item.key}`, ink = ruled<InkValue>(item.state, white, primary);
  return {
    id, title: item.title, type: 'stack', layout, props: {
      axis: 'vertical', spacing: token('xs'), align: 'center', padding: insets(10, 4),
      surface: { type: 'fill', radius: points(16), fill: ruled<InkValue>(item.state, item.fill, idleFill), border: { width: 1, ink: ruled<InkValue>(item.state, rgba(255, 255, 255, 0.22), clear) } },
    },
    children: [
      { id: `${id}-icon`, title: 'Icon', type: 'symbol', layout, props: { name: ruled(item.state, symbol(item.chosen), symbol(item.icon)), size: { points: 20, relativeTo: 'title3' }, rendering: 'monochrome', tint: ink, disc: { size: 24, fill: clear } }, a11y: { element: 'hidden' } },
      { id: `${id}-label`, title: 'Label', type: 'text', layout, props: { value: literal(item.title), style: 'footnote', font: { weight: 'semibold' }, ink, align: 'center', unavailableText: item.title } },
    ],
    a11y: { element: 'group', role: 'button', label: literal(item.title), hint: item.hint,
      value: { type: 'expr', value: { type: 'choose', cases: [{ when: is(item.state), then: literal('Selected') }], otherwise: literal('Not Selected') } } },
    // Only a settled system takes a command, and never the one it already has.
    action: { type: 'conditional', otherwise: { type: 'none' }, cases: [{ when: is(...steady.filter(state => state !== item.state)), then: {
      type: 'call-service', domain: 'alarm_control_panel', service: item.service, target: { entity_id: literal(EXAMPLE) },
      optimistic: [{ sourceId: SOURCE, value: item.state, revertAfterSeconds: 10, failsOnTimeout: true }], ...(item.confirmation ? { confirmation: item.confirmation } : {}),
    } }] },
  };
};

export const securitySystemTemplate: ComponentEntry = {
  id: 'tpl-security-system', name: 'Security System', params: [{ name: 'entity', kind: 'entity-id', label: 'Security system' }],
  sources: [{ id: SOURCE, kind: 'ha-entity', entityId: literal(EXAMPLE) }],
  bindings: [
    { param: 'entity', sourceId: SOURCE, field: 'entityId/value' },
    ...buttons.map(item => ({ param: 'entity', nodeId: `security-${item.key}`, field: 'action/cases/0/then/target/entity_id/value' })),
  ],
  node: {
    id: 'security-system', title: 'Security System', type: 'stack', layout,
    props: { axis: 'vertical', spacing: points(14), padding: insets(16, 12, 12), surface: { type: 'module', density: 'thin' } },
    children: [
      { id: 'security-status', title: 'Status', type: 'stack', layout,
        props: { axis: 'horizontal', spacing: token('m'), align: 'center', padding: insets(0, 4),
          groups: [{ children: ['security-badge'] }, { children: ['security-state', 'security-detail'], spacing: points(2), grow: true }] },
        a11y: { element: 'group', role: 'text', label: literal('Security System'), value: { type: 'expr', value: stateText, fallback: 'Unavailable' } },
        children: [
          { id: 'security-badge', title: 'Badge', type: 'symbol', layout, a11y: { element: 'hidden' }, props: {
            name: { type: 'conditional', cases: states.map(item => ({ when: is(item.state), then: symbol(item.icon) })), otherwise: symbol('shield.fill') },
            size: { points: 20, relativeTo: 'title2' }, rendering: 'monochrome', tint: white,
            disc: { size: 44, fill: { type: 'conditional', cases: states.map(item => ({ when: is(item.state), then: item.fill })), otherwise: slate } },
          } },
          { id: 'security-state', title: 'State', type: 'text', layout, props: { value: { type: 'expr', value: stateText, fallback: 'Unavailable' }, style: 'title2', font: { weight: 'bold' }, unavailableText: 'Unavailable' } },
          { id: 'security-detail', title: 'Detail', type: 'text', layout, props: { value: { type: 'expr', value: detail, fallback: 'Security System' }, style: 'subheadline', ink: secondary, unavailableText: 'Security System' } },
        ] },
      { id: 'security-buttons', title: 'Buttons', type: 'tile-grid', layout, children: buttons.map(button),
        props: { minimum: 'tile-dynamic-type@1', minimumColumns: 4, maxColumns: 4, spacing: token('m'), equalRowHeights: true, shortRow: 'share', fold: 'container' } },
    ],
  },
};

/** A placed Security System card that follows `entity`. */
export const securitySystemRef = (id: string, entity: string): ComponentRefNode => ({
  id, type: 'component-ref', layout, componentId: securitySystemTemplate.id, args: { entity },
});
