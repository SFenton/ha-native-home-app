import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { shippedIssue } from '../scripts/corpus-handshake';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument, INK_DEFAULT_CAPABILITY } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { WEATHER_MODE_SCOPE_CAPABILITY } from '../src/shared/composition/weather-mode-scope';
import homeDomains from '../src/preview2/fixtures/home-domains.json';

const sheetId = 'hc-weather-sheet';
const document = () => structuredClone(homeDomains.document) as unknown as CompositionDocument;
const scoped = () => {
  const next = document();
  next.modals.find(modal => modal.id === sheetId)!.presentation.weatherModeScope = 'presentation';
  return next;
};
const issues = (value: CompositionDocument) => {
  try { compileCompositionDocument(value); return []; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues;
  }
};

describe('Weather mode presentation scope', () => {
  it('declares its capability only when the modal presentation opts in', () => {
    expect(compileCompositionDocument(document()).capabilities).not.toContain(WEATHER_MODE_SCOPE_CAPABILITY);
    const compiled = compileCompositionDocument(scoped());
    expect(compiled.capabilities).toContain(WEATHER_MODE_SCOPE_CAPABILITY);
    expect(compiled.expanded.modals.find(modal => modal.id === sheetId)?.presentation.weatherModeScope).toBe('presentation');
  });

  it.each([
    ['fitted', false, false],
    ['full', true, false],
    ['full', false, true],
  ] as const)('allows a %s sheet with adaptive=%s and fullScreen=%s', (height, adaptive, fullScreen) => {
    const next = scoped();
    const modal = next.modals.find(item => item.id === sheetId)!;
    modal.presentation.height = height === 'full' ? { type: 'full' } : { type: 'fitted', follows: 'root', firstOpen: 'canonical@1' };
    modal.presentation.adaptive = adaptive;
    modal.presentation.fullScreen = fullScreen;
    expect(issues(next)).toEqual([]);
  });

  it('allows a level to be the only Weather panel in an opted-in presentation', () => {
    const next = scoped();
    const modal = next.modals.find(item => item.id === sheetId)!;
    const panels = modal.components;
    const { presentation: _presentation, ...surface } = structuredClone(modal);
    modal.components = [];
    next.levels = [{
      ...surface, id: 'hc-weather-level', title: 'Weather level', components: panels,
      layout: { ...surface.layout, ground: 'host' },
    }];
    expect(issues(next)).toEqual([]);
    expect(compileCompositionDocument(next).capabilities).toEqual(expect.arrayContaining(['sh.sheet-levels@1', WEATHER_MODE_SCOPE_CAPABILITY]));
  });

  it.each([
    ['another value', (value: CompositionDocument) => {
      (value.modals[0].presentation as unknown as Record<string, unknown>).weatherModeScope = 'source';
    }, '/document/modals/0/presentation/weatherModeScope'],
    ['a page', (value: CompositionDocument) => {
      (value.pages[0] as unknown as Record<string, unknown>).weatherModeScope = 'presentation';
    }, '/document/pages/0/weatherModeScope'],
    ['a modal layout', (value: CompositionDocument) => {
      (value.modals[0].layout as unknown as Record<string, unknown>).weatherModeScope = 'presentation';
    }, '/document/modals/0/layout/weatherModeScope'],
  ])('structurally rejects %s', (_name, change, pointer) => {
    const value = document();
    change(value);
    expect(issues(value)).toEqual(expect.arrayContaining([expect.objectContaining({ pointer })]));
  });

  it('requires the manifest entry and keeps incompatibility with older targets explicit', () => {
    const publication = structuredClone(homeDomains);
    publication.document = scoped() as never;
    const capabilities = compileCompositionDocument(publication.document as unknown as CompositionDocument, {
      tileInkDefault: (publication.capabilities as unknown[]).includes(INK_DEFAULT_CAPABILITY),
    }).capabilities;
    publication.capabilities = capabilities as never;
    expect(() => decodeCompositionPublication(Buffer.from(JSON.stringify(publication)))).not.toThrow();
    publication.capabilities = capabilities.filter(capability => capability !== WEATHER_MODE_SCOPE_CAPABILITY) as never;
    try {
      decodeCompositionPublication(Buffer.from(JSON.stringify(publication)));
      throw new Error('Expected the missing capability to be rejected');
    } catch (error) {
      if (!(error instanceof CompositionValidationError)) throw error;
      expect(error.issues).toContainEqual({
        code: 'capability_manifest_mismatch',
        pointer: '/capabilities',
      });
    }

    const shipped: string[] = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/capabilities.json'), 'utf8'));
    expect(shippedIssue(new Set(shipped), capabilities)).toBeUndefined();
    expect(shippedIssue(new Set(shipped.filter(id => id !== WEATHER_MODE_SCOPE_CAPABILITY)), capabilities)).toEqual({
      code: 'unsupported_capability',
      pointer: `/capabilities/${capabilities.indexOf(WEATHER_MODE_SCOPE_CAPABILITY)}`,
      capability: WEATHER_MODE_SCOPE_CAPABILITY,
    });
  });
});
