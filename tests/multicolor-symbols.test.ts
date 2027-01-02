import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MULTICOLOR_SYMBOLS } from '../src/preview2/symbols/multicolor';

it('owns all 17 original condition glyphs and their optical insets', () => {
  expect(Object.keys(MULTICOLOR_SYMBOLS)).toHaveLength(17);
  expect(Object.values(MULTICOLOR_SYMBOLS).map(symbol => symbol.leadingInset)).toEqual([.075, .125, .05625, .059375, .075, .075, .059375, .075, .075, .075, .075, .075, .075, .075, .128125, .05, .1]);
  expect(MULTICOLOR_SYMBOLS.wind.inheritsInk).toBe(true);
  expect(JSON.stringify(MULTICOLOR_SYMBOLS.wind.art)).toContain('currentColor');
  expect(readFileSync('src/preview2/nodes/parts.tsx', 'utf8')).toContain('marginInlineStart: inset');
});
