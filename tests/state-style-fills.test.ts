import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { fillFor, ruleFor, stateStyleSchema, usesStateFills } from '../src/shared/composition/state-styles';
import { builtInStyle } from '../src/shared/composition/state-styles';

const corpus = path.resolve(__dirname, '../contract/corpus');
const accepted = (name: string) => JSON.parse(readFileSync(path.join(corpus, `accept/state-style-${name}.json`), 'utf8'));
const fillsCase = (name: string) => JSON.parse(readFileSync(path.join(corpus, `accept/state-style-fills-${name}.json`), 'utf8'));
const FILLS = 'sh.state-style-fills@1';
const rgb = (red: number, green: number, blue: number) => ({ type: 'solid-rgb' as const, red, green, blue });

describe('sh.state-style-fills@1', () => {
  it('is required by a fill on a rule, on the fallback, or by hidden words, and by nothing else', () => {
    const plain = accepted('authored-vacuum').document;
    expect(compileCompositionDocument(plain).capabilities).not.toContain(FILLS);
    const rule = structuredClone(plain); rule.stateStyles.styles[0].rules[0].fill = rgb(1, 2, 3);
    const fallback = structuredClone(plain); fallback.stateStyles.styles[0].fallback.fill = rgb(1, 2, 3);
    const hidden = structuredClone(plain); hidden.stateStyles.styles[0].hiddenWords = 'Hidden';
    for (const document of [rule, fallback, hidden]) {
      const capabilities = compileCompositionDocument(document).capabilities;
      expect(capabilities).toContain(FILLS);
      expect(capabilities).toContain('sh.state-style@1');
    }
  });
  it('reads usage from the style alone', () => {
    const style = stateStyleSchema.parse(fillsCase('every-state').document.stateStyles.styles[0]);
    expect(usesStateFills(style)).toBe(true);
    expect(usesStateFills(builtInStyle('lock')!)).toBe(false);
  });
  it('gives the fill of the rule a state resolves to, the unknown rule for unavailable states, and the fallback for a state no rule names', () => {
    const style = stateStyleSchema.parse(fillsCase('every-state').document.stateStyles.styles[0]);
    expect(fillFor(style, 'open')).toEqual(rgb(67, 160, 71));
    expect(fillFor(style, 'opening')).toEqual(rgb(251, 140, 0));
    expect(fillFor(style, 'unavailable')).toEqual(rgb(84, 110, 122));
    expect(fillFor(style, 'stopped')).toEqual(ruleFor(style, 'stopped').fill);
    expect(fillFor(builtInStyle('lock')!, 'locked')).toBeUndefined();
  });
  it('is shipped: every fills case is an accept the Studio compiles', () => {
    for (const name of ['every-state', 'fill-on-fallback-only', 'hidden-words-only', 'fill-extremes', 'fill-on-error-and-warning', 'subtitle-from-phase']) {
      expect(compileCompositionDocument(fillsCase(name).document).capabilities, name).toContain(FILLS);
    }
  });
});
