import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MULTICOLOR_SYMBOLS } from '../src/preview2/symbols/multicolor';

it('owns all 17 original condition glyphs and their optical insets', () => {
  expect(Object.keys(MULTICOLOR_SYMBOLS)).toHaveLength(17);
  expect(Object.values(MULTICOLOR_SYMBOLS).map(symbol => symbol.leadingInset)).toEqual([.075, .125, .05625, .059375, .075, .075, .059375, .075, .075, .075, .075, .075, .075, .075, .128125, .05, .1]);
  expect(MULTICOLOR_SYMBOLS.wind.inheritsInk).toBe(true);
  expect(JSON.stringify(MULTICOLOR_SYMBOLS.wind.art)).toContain('currentColor');
  expect(readFileSync('src/preview2/nodes/parts.tsx', 'utf8')).toContain('marginInlineStart: inset');
  expect(JSON.stringify(MULTICOLOR_SYMBOLS['cloud.fill'].art)).toContain('--sh-mc-cloud-top');
  expect(JSON.stringify(MULTICOLOR_SYMBOLS['moon.stars.fill'].art)).toContain('--sh-mc-moon-bottom');
  expect(JSON.stringify(MULTICOLOR_SYMBOLS['cloud.bolt.fill'].art)).toContain('--sh-mc-bolt');
  const css = readFileSync('src/preview2/nodes/parts.css', 'utf8');
  expect(css).toContain('[data-appearance=light]');
  expect(css).toContain('--sh-mc-cloud-top: #8fa3bc');
  expect(css).toContain('--sh-mc-moon-top: #d97706');
  expect(css).toContain('--sh-mc-bolt: #d97706');
});
