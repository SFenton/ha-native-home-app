import { describe, expect, it } from 'vitest';
import { rowContext } from '../src/workspace2/levels';
import { primitiveNames, typeName } from '../src/workspace2/util';

const vacuum = (_kind: string) => ({ type: 'picture-surface', props: {} });

describe('node display names', () => {
  it('names a climate control by its kind and falls back to the type in words', () => {
    expect(typeName({ type: 'climate-control', props: { kind: 'dial' } })).toBe('Dial Control');
    expect(typeName({ type: 'climate-control', props: { kind: 'nonsense' } })).toBe('Climate');
    expect(typeName({ type: 'picture-surface', props: {} })).toBe('Picture Surface');
    expect(typeName({ type: 'status-chip' })).toBe('Status chip');
  });

  it('still names a type given as a string', () => {
    expect(typeName('tile-grid')).toBe('Tile grid');
    expect(typeName('sprinkler-control')).toBe('Sprinkler control');
  });

  it('puts the primitive name in a row context line', () => {
    expect(rowContext(vacuum('card'), 0, false, false)).toBe('Picture Surface');
    expect(rowContext('tile-grid', 9, true, false)).toBe('Tile grid · 9 tiles');
  });
});
