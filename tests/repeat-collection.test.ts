import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import { repeatChildRole } from '../src/shared/composition/repeat-collection';
import { w08Story } from '../src/preview2/fixtures/w08-story';
import { collectionColumns } from '../src/preview2/nodes/repeat-collection/grid';
import type { RepeatProps } from '../src/shared/composition/schema';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { runRepeatEvaluation } from '../scripts/repeat-collection-evaluation-runner';
import { searchField, searchWhere } from '../src/workspace2/repeat-collection/ControlRows';

const literal = (value: string) => ({ type: 'literal' as const, value });
const item = (name: string) => ({ type: 'item' as const, path: [name] });
const base = { providerId: 'records', axis: 'vertical', spacing: { type: 'token', name: 's' }, loadingText: 'Loading', emptyText: 'Empty', unavailableText: 'Unavailable', errorText: 'Error', staleText: 'Stale' } as const;
describe('repeat collection', () => {
  it('names the header independently of a placeholder', () => {
    expect(repeatChildRole({ sections: { header: true } }, 1)).toBe('header');
    expect(repeatChildRole({ placeholder: {}, sections: { header: true } }, 1)).toBe('placeholder');
    expect(repeatChildRole({ placeholder: {}, sections: { header: true } }, 2)).toBe('header');
  });
  it('deduplicates NFC keys at the first position and keeps the latest value', () => {
    const props = { ...base, layout: 'list', key: ['id'] } as RepeatProps;
    const result = evaluateRepeatCollection(props, [{ id: 'e\u0301', title: 'old' }, { id: 'b' }, { id: 'é', title: 'new' }], { read: () => ({ status: 'unavailable' }) });
    expect(result.rows.map(row => row.row)).toEqual([{ id: 'é', title: 'new' }, { id: 'b' }]);
  });
  it('groups and numbers empty declared sections', () => {
    const props = { ...base, layout: 'list', key: ['id'], sections: { by: item('group'), order: { type: 'declared' }, values: [{ key: 'A', title: 'First' }, { key: 'B', title: 'Second' }], showEmpty: true } } as RepeatProps;
    const result = evaluateRepeatCollection(props, [{ id: '1', group: 'B' }], { read: () => ({ status: 'unavailable' }) });
    expect(result.sections.map(section => [section.title, section.count, section.index])).toEqual([['First', 0, 0], ['Second', 1, 1]]);
  });
  it('sorts missing values last in both directions', () => {
    const rows = [{ id: '1', title: null }, { id: '2', title: 'A' }];
    for (const direction of ['ascending', 'descending'] as const) {
      const result = evaluateRepeatCollection({ ...base, layout: 'list', key: ['id'], order: [{ value: item('title'), kind: 'text', direction }] } as RepeatProps, rows, { read: () => ({ status: 'unavailable' }) });
      expect(result.rows[0].row).toEqual({ id: '2', title: 'A' });
    }
  });
  it('uses the shared grid formula', () => {
    expect(collectionColumns(390, 160, 1, 4, 8)).toBe(2);
    expect(collectionColumns(390, 160, 2, 4, 8, 3)).toBe(1);
  });
  it('compiles the isolated story and emits the capability', () => {
    expect(compileCompositionDocument(w08Story().document).capabilities).toContain('sh.repeat-collection@1');
  });
  it('matches all collection evaluation cases', () => {
    const directory = path.resolve(import.meta.dirname, '../contract/corpus/evaluation');
    for (const name of readdirSync(directory).filter(name => name.startsWith('repeat-collection-'))) {
      const entry = JSON.parse(readFileSync(path.join(directory, name), 'utf8'));
      expect(runRepeatEvaluation(entry), name).toEqual(entry.expected);
    }
  });
  it('reports active search and no-match without sections, but never sort-only', () => {
    const props = { ...base, layout: 'list', key: ['id'], search: { stateId: 'search', placeholder: 'Search' }, sort: { stateId: 'sort', label: 'Sort' } } as RepeatProps;
    const result = evaluateRepeatCollection(props, [], { read: () => ({ status: 'unavailable' }), localState: { search: 'query' } }, { phase: 'ready' });
    expect(result.active).toBe(true); expect(result.noMatch).toBe(true);
    const sort = evaluateRepeatCollection(props, [], { read: () => ({ status: 'unavailable' }), localState: { sort: 'name' } }, { phase: 'ready' });
    expect(sort.active).toBe(false); expect(sort.noMatch).toBe(false);
  });
  it('finds nonstandard string fields and preserves existing filters', () => {
    const shape = { kind: 'array' as const, of: { kind: 'object' as const, fields: { score: { shape: { kind: 'number' as const } }, description: { shape: { kind: 'string' as const } } } } };
    expect(searchField(shape)).toBe('description');
    const existing = { type: 'exists' as const, value: item('score') };
    const where = searchWhere({ ...base, where: existing } as RepeatProps, 'description', 'search');
    expect(where).toMatchObject({ type: 'all', of: [existing, { type: 'any' }] });
  });
  it('maps grouped row surrounds to the sheet cell rather than the dark page ground', () => {
    const css = readFileSync(new URL('../src/preview2/nodes/repeat-collection/repeat-collection.css', import.meta.url), 'utf8');
    const sheet = readFileSync(new URL('../src/preview2/preview2.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.sh-repeat-collection\[data-style="inset-grouped"\] \.sh-repeat-row\{background:var\(--sheet-cell,var\(--module,#222\)\);padding:0\}/);
    expect(css).toMatch(/\.sh-repeat-collection\[data-style="inset-grouped"\] \.sh-repeat-row \.sh-row\{background:transparent;border-radius:0\}/);
    expect(sheet).toMatch(/\.sh-sheet\[data-appearance=light\]\s*\{[^}]*--sheet-cell: #fff/);
    expect(sheet).toMatch(/\.sh-sheet\[data-appearance=dark\]\s*\{[^}]*--sheet-cell: #2C2C2E/);
  });
});
