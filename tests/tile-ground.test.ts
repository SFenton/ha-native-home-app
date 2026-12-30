import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { onGroundInk, contrast } from '../src/shared/composition/fill-css';
import { CompositionValidationError } from '../src/shared/composition/json';

const root = path.resolve(import.meta.dirname, '..');
const corpus = path.join(root, 'contract/corpus');
const bytes = (name: string) => readFileSync(path.join(corpus, name), 'utf8');
const index = JSON.parse(bytes('index.json')) as { cases: { file: string; outcome: string; issue?: { code: string; pointer: string } }[] };
const ours = index.cases.filter(item => /\/tile-ground-/.test(item.file));
const solid = (red: number, green: number, blue: number) => ({ type: 'solid-rgb', red, green, blue });
const pair = { type: 'solid-appearance', light: solid(255, 255, 255), dark: solid(28, 28, 30) };
const base = JSON.parse(bytes('accept/tile-ground-absent-needs-no-capability.json')).document;
const compile = (fields: Record<string, unknown>, page = 2) => {
  const document = structuredClone(base);
  Object.assign(document.pages[page].components[0], fields);
  return compileCompositionDocument(document);
};

describe('tile ground contract', () => {
  it('has eight accepted and nine rejected fixtures in the exact index', () => {
    expect(ours.filter(item => item.outcome === 'accept')).toHaveLength(8);
    expect(ours.filter(item => item.outcome === 'reject')).toHaveLength(9);
    const shipped = JSON.parse(bytes('capabilities.json')) as string[];
    expect(shipped).toEqual([...shipped].sort());
    expect(shipped).toContain('sh.tile-ground@1');
    for (const item of ours) {
      if (item.outcome === 'accept') expect(() => decodeCompositionPublication(Buffer.from(bytes(item.file)))).not.toThrow();
      else try { decodeCompositionPublication(Buffer.from(bytes(item.file))); expect.unreachable(); } catch (error) {
        if (!(error instanceof CompositionValidationError)) throw error;
        expect(error.issues[0]).toMatchObject(item.issue!);
      }
    }
  });
  it('emits only for authored grounds, in pages and library bodies, including pair capability', () => {
    expect(compile({}).capabilities).not.toContain('sh.tile-ground@1');
    expect(compile({ offFill: solid(1, 2, 3) }).capabilities).toContain('sh.tile-ground@1');
    expect(compile({ disabledFill: solid(1, 2, 3) }).capabilities).toContain('sh.tile-ground@1');
    expect(compile({ offFill: pair }).capabilities).toEqual(expect.arrayContaining(['sh.tile-ground@1', 'sh.solid-appearance@1']));
    const template = JSON.parse(bytes('accept/tile-ground-on-component-template-node.json')).document;
    expect(compileCompositionDocument(template).capabilities).toContain('sh.tile-ground@1');
    const modal = structuredClone(base);
    modal.modals[0].components = [modal.pages[2].components[0]];
    modal.pages[2].components = [];
    modal.modals[0].components[0].disabledFill = solid(1, 2, 3);
    expect(compileCompositionDocument(modal).capabilities).toContain('sh.tile-ground@1');
  });
  it('regenerates byte-identically', () => {
    const names = ['index.json', 'capabilities.json', ...ours.map(item => item.file)];
    const before = names.map(bytes);
    execFileSync(process.execPath, [path.join(root, 'node_modules/tsx/dist/cli.mjs'), 'scripts/generate-tile-ground-corpus.ts'], { cwd: root, stdio: 'pipe' });
    expect(names.map(bytes)).toEqual(before);
  });
});

type RGB = [number, number, number];
const dark: RGB = [28, 28, 30], white: RGB = [255, 255, 255];
const composite = (a: RGB, b: RGB, opacity: number): RGB => [0, 1, 2].map(index => a[index] * opacity + b[index] * (1 - opacity)) as RGB;
const grounds = (color: RGB, surface: 'page' | 'sheet'): RGB[] => surface === 'sheet' ? [color] : ([[117.3, 117.3, 117.3], [17, 23, 35]] as RGB[]).map(back => composite(color, composite(dark, back, .50), .78));
const hex = (text: string): RGB => text.slice(1).match(/../g)!.map(channel => parseInt(channel, 16)) as RGB;

describe('luminance-adaptive tile ground ink', () => {
  const vectors: [RGB, string][] = [[[209, 209, 214], '#1C1C1E'], [[58, 58, 60], '#FFFFFF'], [[122, 63, 176], '#FFFFFF'], [[255, 228, 92], '#1C1C1E']];
  it.each(['page', 'sheet'] as const)('meets primary, secondary, glyph, grabber and disc contrast on %s', surface => {
    for (const [color, expected] of vectors) {
      const ink = onGroundInk(solid(...color), surface)!;
      expect(ink.primary).toBe(expected);
      for (const ground of grounds(color, surface)) {
        const primary = hex(ink.primary);
        expect(contrast(primary, ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(composite(primary, ground, .85), ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(composite(primary, ground, .62), ground)).toBeGreaterThanOrEqual(3);
        const disc = composite(ink.primary === '#FFFFFF' ? white : dark, ground, ink.primary === '#FFFFFF' ? .16 : .10);
        expect(contrast(primary, disc)).toBeGreaterThanOrEqual(4.5);
      }
    }
    const ink = onGroundInk(pair, surface)!;
    expect(ink.primary).toBe('light-dark(#1C1C1E, #FFFFFF)');
    expect(ink.secondary).toContain('light-dark(');
    expect(ink.glyph).toContain('light-dark(');
    expect(ink.restDiscBg).toContain('light-dark(');
    expect(ink.restDiscGlyph).toBe('light-dark(#1C1C1E, #FFFFFF)');
    expect(ink.restDiscOnGlyph).toBe('light-dark(#FFFFFF, #1C1C1E)');
    const identical = onGroundInk({ type: 'solid-appearance', light: solid(209, 209, 214), dark: solid(255, 228, 92) }, surface)!;
    expect(identical.primary).toBe('light-dark(#1C1C1E, #1C1C1E)');
  });
  it('maximizes minimum contrast for worst-case mid-grey rather than promising 4.5:1', () => {
    for (const surface of ['page', 'sheet'] as const) {
      const color: RGB = [125, 125, 125], ink = onGroundInk(solid(...color), surface)!;
      const score = (candidate: RGB) => Math.min(...grounds(color, surface).map(ground => contrast(candidate, ground)));
      expect(score(hex(ink.primary))).toBe(Math.max(score(white), score(dark)));
      expect(score(hex(ink.primary))).toBeGreaterThanOrEqual(surface === 'page' ? 3.8 : 4.13);
    }
  });
});
