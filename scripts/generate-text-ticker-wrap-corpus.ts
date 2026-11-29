import { readFileSync } from 'node:fs';
import path from 'node:path';
import { at, lit, PAGE, root, writeFamily, type J } from './tilecontract-lib';

const { document } = JSON.parse(readFileSync(path.join(root, 'accept/stack-collapse-both-with-regrouping.json'), 'utf8')) as J;
const header = document.pages[PAGE].components[0];
const condition = header.children[1].props;
condition.value = lit('Light rain with a chance of thunder. '.repeat(5).trimEnd());
condition.overflow = 'ticker-wrap';

const capability = 'sh.text-ticker-wrap@1';
const needs = ['text-ticker-wrap'];
writeFamily('text-ticker-wrap', [
  {
    name: 'pending-text-ticker-wrap-in-header', note: 'A one-line ticker can wrap for accessibility without changing the layout choice.',
    components: [structuredClone(header)], needs, reject: false,
  },
  {
    name: 'text-ticker-wrap-needs-one-line', note: 'The animated form must be one line.',
    components: [structuredClone(header)], needs, reject: true,
    tweak: draft => { draft.document.pages[PAGE].components[0].children[1].props.lines = 2; },
    expect: { code: 'invalid_combination', pointer: at(0, '/children/1/props/overflow') },
  },
  {
    name: 'text-ticker-wrap-undeclared', note: 'Adaptive wrapping is opt-in for readers.',
    components: [structuredClone(header)], needs, reject: true,
    finish: draft => { draft.capabilities = draft.capabilities.filter((id: string) => id !== capability); },
    expect: { code: 'capability_manifest_mismatch', pointer: '/capabilities' },
  },
], { 'text-ticker-wrap': capability }, []);
