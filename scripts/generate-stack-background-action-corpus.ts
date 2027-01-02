import { readFileSync } from 'node:fs';
import path from 'node:path';
import { at, lit, node, PAGE, root, writeFamily, type J } from './tilecontract-lib';

const read = (file: string): J => JSON.parse(readFileSync(path.join(root, 'accept', `${file}.json`), 'utf8')).document;
const repeat = read('repeat-placeholder');
const carouselRepeat = repeat.pages[PAGE].components[0];
carouselRepeat.props.layout = 'horizontal-carousel';
carouselRepeat.props.carousel = { sizing: { type: 'count', compact: 6, regular: 9 }, snap: 'page' };
const stack = structuredClone(read('stack-action-opens-a-sheet').pages[PAGE].components[0]);
stack.props = {
  axis: 'vertical', actionScope: 'background',
  spacing: { type: 'token', name: 'm' },
};
stack.children[0].title = 'Forecast header';
stack.children[1].props.value = lit('Today');
stack.children.push(repeat.pages[PAGE].components[0], node('refresh', 'primary-button', {
  title: 'Refresh reading', props: {},
  action: { type: 'call-service', domain: 'light', service: 'turn_on', target: { entity_id: lit('light.demo_lamp') } },
}));
const needs = ['stack-background-action'];
const scope = 'sh.stack-background-action@1';
writeFamily('stack-background-action', [
  {
    name: 'pending-stack-background-action-independent-children',
    note: 'Passive card space opens a sheet while a readout, a paged Repeat and a child button remain independent.',
    components: [structuredClone(stack)], needs, reject: false,
  },
  {
    name: 'stack-background-action-without-action',
    note: 'A background scope without an action cannot be published.',
    components: [structuredClone(stack)], needs, reject: true,
    tweak: draft => {
      const item = draft.document.pages[PAGE].components[0];
      delete item.action;
      delete item.a11y;
    },
    expect: { code: 'invalid_combination', pointer: at(0, '/props/actionScope') },
  },
  {
    name: 'stack-background-action-undeclared',
    note: 'A passive Stack action must declare its capability.',
    components: [structuredClone(stack)], needs, reject: true,
    finish: draft => { draft.capabilities = draft.capabilities.filter((id: string) => id !== scope); },
    expect: { code: 'capability_manifest_mismatch', pointer: '/capabilities' },
  },
], { 'stack-background-action': scope }, repeat.dataSources.filter((source: J) => source.id === 'series'));
