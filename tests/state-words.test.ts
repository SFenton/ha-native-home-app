import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { wordProblems, wordKeysFor } from '../src/shared/composition/state-words';
import { wordLine, wordRowsFor, wordsSummary, wordsTileOf } from '../src/workspace2/layout/StateWordsFold';

const corpus = path.resolve(import.meta.dirname, '../contract/corpus');
const index = JSON.parse(readFileSync(path.join(corpus, 'index.json'), 'utf8')) as { cases: { file: string }[] };

describe('retired state words', () => {
  it('keeps no corpus or index entries for the removed room and custom-light primitives', () => {
    expect(index.cases.filter(item => item.file.includes('state-words-'))).toEqual([]);
    expect(['accept', 'reject'].flatMap(folder => readdirSync(path.join(corpus, folder)).filter(name => name.startsWith('state-words-')))).toEqual([]);
  });
  it('exposes no current tile or keys', () => {
    expect(wordKeysFor).toEqual({});
    expect(wordsTileOf('room-overview-tile')).toBeUndefined();
    expect(wordRowsFor('custom-light-control')).toEqual([]);
    expect(wordRowsFor('state-tile')).toEqual([]);
    expect(wordsSummary(undefined)).toBe('Default');
  });
  it('keeps token validation without dangling tile references', () => {
    expect(wordProblems({ count: 'Some' }, ['count'])).toEqual([{ code: 'invalid_value', at: '/count' }]);
    expect(wordProblems({ count: '{count} lit' }, ['count'])).toEqual([]);
    expect(wordProblems({ on: '{count}' }, ['on'])).toEqual([{ code: 'invalid_value', at: '/on' }]);
    expect(wordLine('count', '{count} Lights On')?.text).toBe('Shows “2 Lights On”.');
  });
});
