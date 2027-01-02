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
  for (const name of ['moon.stars.fill', 'cloud.moon.fill', 'cloud.moon.rain.fill']) {
    const art = JSON.stringify(MULTICOLOR_SYMBOLS[name].art);
    expect(art).toContain('--sh-mc-moon-top, #ffffff');
    expect(art).toContain('--sh-mc-moon-bottom, #d8e3f1');
    expect(art).toContain('--sh-mc-star, #ffffff');
  }
  for (const name of ['cloud.bolt.fill', 'cloud.bolt.rain.fill']) {
    const art = JSON.stringify(MULTICOLOR_SYMBOLS[name].art);
    expect(art).toContain('--sh-mc-bolt, #ffffff');
    expect(art).toContain('--sh-mc-bolt-edge, #d8e3f1');
  }
  expect(JSON.stringify(MULTICOLOR_SYMBOLS['cloud.rain.fill'].art)).toContain('--sh-mc-precip, #59b6ff');
  for (const name of ['cloud.snow.fill', 'cloud.hail.fill']) expect(JSON.stringify(MULTICOLOR_SYMBOLS[name].art)).toContain('--sh-mc-frost, #ffffff');
  const css = readFileSync('src/preview2/nodes/parts.css', 'utf8');
  expect(css).toContain('[data-appearance=light]');
  expect(css).toContain('--sh-mc-cloud-top: #8fa3bc');
  expect(css).toContain('--sh-mc-moon-top: #8fa3bc; --sh-mc-moon-bottom: #64748b; --sh-mc-moon-edge: #52637a');
  expect(css).toContain('--sh-mc-bolt: #73859e; --sh-mc-bolt-edge: #52637a; --sh-mc-star: #73859e; --sh-mc-frost: #73859e');
  expect(css).toContain('--sh-mc-sun: #f59e0b');
});
