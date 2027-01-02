import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPEAT_PRESENTATION } from '../src/shared/composition/repeat';
import { at, node, PAGE, root, writeFamily, type J } from './tilecontract-lib';

const { document } = JSON.parse(readFileSync(path.join(root, 'accept/repeat-placeholder.json'), 'utf8')) as { document: J };
const repeat = document.pages[PAGE].components[0];
Object.assign(repeat.props, {
  spacing: { type: 'points', value: 0 },
  cellMinHeight: 80, messageMinHeight: 72, messageStyle: 'leading-footnote', stalePresentation: 'hidden',
  placeholder: { count: 24, presentation: 'decorative' },
  layout: 'horizontal-carousel', axis: 'horizontal', carousel: { sizing: { type: 'count', compact: 6, regular: 9, scaleByTextSize: [1, 0.8, 0.5, 0.34], minimum: 2 }, snap: 'page', indicator: 'dots', buttons: 'regular-width', buttonPlacement: 'edges' },
});
repeat.children[1] = node('ghost', 'stack', {
  props: { axis: 'vertical', align: 'center', spacing: { type: 'points', value: 8 } },
  children: [[28, 8], [22, 22], [24, 8]].map(([width, height], i) => node(`ghost-shape-${i}`, 'shape', {
    props: { form: 'capsule', width, height, fill: { type: 'rgba', red: 255, green: 255, blue: 255, alpha: 0.18 } },
  })),
});

const sources = document.dataSources.filter((source: J) => source.id === repeat.props.providerId);
const needs = [REPEAT_PRESENTATION];
const capabilities = Object.fromEntries(needs.map(name => [name, `sh.${name}@1`]));
writeFamily(REPEAT_PRESENTATION, [
  {
    name: 'pending-repeat-presentation-states',
    note: 'A generic Repeat draws decorative loading cells with a single spoken label, reserves room for an empty message, and keeps records without a stale footnote.',
    components: [structuredClone(repeat)], needs, reject: false,
  },
  {
    name: 'repeat-presentation-undeclared',
    note: 'A reader must advertise the Repeat presentation capability before receiving these options.',
    components: [structuredClone(repeat)], needs, reject: true,
    finish: draft => { draft.capabilities = draft.capabilities.filter((id: string) => id !== capabilities[REPEAT_PRESENTATION]); },
    expect: { code: 'capability_manifest_mismatch', pointer: '/capabilities' },
  },
  {
    name: 'repeat-presentation-cell-height-over-limit',
    note: 'A Repeat refuses a minimum height over 320 points.',
    components: [structuredClone(repeat)], needs, reject: true,
    tweak: draft => { draft.document.pages[PAGE].components[0].props.cellMinHeight = 321; },
    expect: { code: 'limit_exceeded', pointer: at(0, '/props/cellMinHeight') },
  },
], capabilities, sources);
