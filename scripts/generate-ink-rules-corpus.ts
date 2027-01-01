import { securitySystem, installTemplate, templateRef } from '../src/shared/composition/templates';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { at, lit, node, writeFamily, type J } from './tilecontract-lib';

/** Colors that follow a rule on a text, a shape, a symbol and a stack (`sh.ink-rules@1`), and the disc behind a symbol (`sh.symbol-disc@1`). */
const rgb = (red: number, green: number, blue: number) => ({ type: 'solid-rgb', red, green, blue });
const on = { type: 'state', sourceId: 'lamp-state', path: ['state'], in: ['on'] };
const ruled = (then: J, otherwise: J, when: J = on) => ({ type: 'conditional', cases: [{ when, then }], otherwise });
const white = rgb(255, 255, 255), blue = rgb(30, 136, 229), grey = { type: 'rgba', red: 118, green: 118, blue: 128, alpha: 0.24 };
const primary = { type: 'solid-appearance', light: rgb(0, 0, 0), dark: white };
const symbol = (props: J = {}) => node('mark', 'symbol', { props: {
  name: { type: 'sf-symbol', name: 'lightbulb', rendering: 'canonical', unavailable: 'fallback' }, size: { points: 20, relativeTo: 'title3' }, rendering: 'monochrome', tint: ruled(white, primary), ...props,
}, a11y: { element: 'hidden' } });
const card = (surface: J = {}): J => node('card', 'stack', {
  props: { axis: 'vertical', spacing: { type: 'token', name: 'xs' }, surface: { type: 'fill', fill: ruled(blue, grey), border: { ink: ruled(white, grey), width: 1 }, ...surface } },
  children: [
    symbol({ disc: { size: 44, fill: ruled(blue, grey) } }),
    node('words', 'text', { props: { value: lit('Lamp'), style: 'footnote', ink: ruled(white, primary), unavailableText: 'Unavailable' } }),
    node('dot', 'shape', { props: { form: 'circle', width: 8, height: 8, fill: ruled(blue, grey) } }),
  ],
});
const needs = ['ink-rules', 'symbol-disc'], missing = ruled(blue, grey, { ...on, sourceId: 'missing' });
const reject = (name: string, note: string, component: J, code: string, pointer: string) => ({ name: `ink-rules-${name}`, note, components: [component], needs, reject: true, expect: { code, pointer: at(0, pointer) } });
writeFamily('ink-rules', [
  { name: 'ink-rules-every-slot', note: 'A stack, its border, a symbol, its disc, a text and a shape each take their color from a rule.', components: [card()], needs, reject: false },
  { name: 'ink-rules-template-card', note: 'The Security System template the Library places: grouped, ruled parts inside a saved component, pointed at one entity.',
    components: [templateRef(securitySystem, 'demo-card', installTemplate(createCompositionDocument('security-corpus'), securitySystem).installed, { entityId: 'alarm_control_panel.demo_house' })], needs, reject: false, tweak: (envelope: J) => { envelope.document.componentLibrary = [structuredClone(securitySystem.entry)]; } },
  reject('missing-source', 'A color rule reads a source the document has.', card({ fill: missing }), 'invalid_reference', '/props/surface/fill/cases/0/when/sourceId'),
  reject('nested', 'A rule gives a color, never another rule.', card({ fill: ruled(ruled(blue, grey), grey) }), 'unknown_variant', '/props/surface/fill/cases/0/then/type'),
  reject('dividers', 'The line between children keeps one color.', { ...card(), props: { ...card().props, dividers: { ink: ruled(blue, grey), width: 1 } } }, 'unknown_variant', '/props/dividers/ink/type'),
  reject('disc-too-large', 'A disc is at most 160 points across.', symbol({ disc: { size: 161, fill: blue } }), 'limit_exceeded', '/props/disc/size'),
  { name: 'ink-rules-undeclared', note: 'A color rule must declare its capability.', components: [card()], needs, reject: true,
    finish: (draft: J) => { draft.capabilities = draft.capabilities.filter((id: string) => id !== 'sh.ink-rules@1'); }, expect: { code: 'capability_manifest_mismatch', pointer: '/capabilities' } },
], { 'ink-rules': 'sh.ink-rules@1', 'symbol-disc': 'sh.symbol-disc@1' }, [{ id: 'lamp-state', kind: 'ha-entity', entityId: lit('light.demo_lamp') }]);
