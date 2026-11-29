import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPEAT_PAGING_OPTIONS } from '../src/shared/composition/repeat';
import { at, PAGE, root, writeFamily, type J } from './tilecontract-lib';

const { document } = JSON.parse(readFileSync(path.join(root, 'accept/repeat-paging-full.json'), 'utf8')) as { document: J };
const node = document.pages[PAGE].components[0];
const sized = structuredClone(node);
Object.assign(sized.props.paging, {
  sizing: 'window-class', buttonPlacement: 'edges', previousLabel: 'Previous hours', nextLabel: 'Next hours',
});
const capability = `sh.${REPEAT_PAGING_OPTIONS}@1`;
const needs = [REPEAT_PAGING_OPTIONS];
const sources = document.dataSources.filter((source: J) => source.id === node.props.providerId);
writeFamily('repeat-paging-options', [
  {
    name: 'pending-repeat-paging-options-window-edges',
    note: 'A generic Repeat follows the window size class and has named 44-point buttons at the edges of the strip.',
    components: [structuredClone(sized)], needs, reject: false,
  },
  {
    name: 'repeat-paging-options-buttons-off',
    note: 'Button placement is only meaningful when the Repeat has regular-width buttons.',
    components: [structuredClone(sized)], needs, reject: true,
    tweak: draft => { draft.document.pages[PAGE].components[0].props.paging.buttons = 'never'; },
    expect: { code: 'invalid_combination', pointer: at(0, '/props/paging/buttonPlacement') },
  },
  {
    name: 'repeat-paging-options-undeclared',
    note: 'Paging options may not be sent to a reader without declaring the capability.',
    components: [structuredClone(sized)], needs, reject: true,
    finish: draft => { draft.capabilities = draft.capabilities.filter((id: string) => id !== capability); },
    expect: { code: 'capability_manifest_mismatch', pointer: '/capabilities' },
  },
], { [REPEAT_PAGING_OPTIONS]: capability }, sources);
