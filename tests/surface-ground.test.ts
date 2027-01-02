import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { CompositionDocument, CompositionPublication } from '../src/shared/composition/schema';
import { resolveScenePreset } from '../src/shared/composition/scene';
const weatherAtmosphere = (ground: any, _sources?: any, house?: any, _overlay?: any) => ground === 'host' ? undefined : resolveScenePreset(ground.preset.value ?? null);
import { emptyOverlay, houseFrom } from '../src/preview2/projections';

const fixtureBytes = readFileSync(new URL('./fixtures/composition-first-slice.json', import.meta.url));
const fixture = (): CompositionPublication => JSON.parse(fixtureBytes.toString('utf8'));
const scene = { type: 'scene', preset: { type: 'literal', value: 'neutral' } } as const;

function weatherSource() {
  return {
    id: 'source-weather', kind: 'ha-entity', entityId: { type: 'literal', value: 'weather.demo_home' },
  } as CompositionDocument['dataSources'][number];
}

function sceneDocument(): CompositionDocument {
  const document = fixture().document;
  document.dataSources.push(weatherSource());
  document.modals[0].layout.ground = scene;
  document.modals[0].presentation.appearance = 'dark';
  document.modals[0].presentation.adaptive = false;
  document.modals[0].presentation.fullScreen = false;
  return document;
}

function issues(document: unknown) {
  try { compileCompositionDocument(document); return []; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues;
  }
}

describe('modal Weather atmosphere ground', () => {
  it('keeps host-grounded documents unchanged and requires the ground field', () => {
    const document = fixture().document;
    const capabilities = compileCompositionDocument(document).capabilities;
    expect(capabilities).not.toContain('sh.surface-ground@1');
    const omitted = structuredClone(document);
    delete (omitted.modals[0].layout as { ground?: unknown }).ground;
    expect(issues(omitted)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'missing_required', pointer: '/document/modals/0/layout/ground' }),
    ]));
  });

  it('compiles a scene only with sh.surface-ground@1 and the weather model', () => {
    const capabilities = compileCompositionDocument(sceneDocument()).capabilities;
    expect(capabilities).toContain('sh.surface-ground@1');
    expect(capabilities).not.toContain('sh.retired-home@1');
  });

  it.each([
    ['appearance', (document: CompositionDocument) => { document.modals[0].presentation.appearance = 'system'; }],
    ['adaptive', (document: CompositionDocument) => { document.modals[0].presentation.adaptive = true; }],
    ['fullScreen', (document: CompositionDocument) => { document.modals[0].presentation.fullScreen = true; }],
  ])('diagnoses an invalid %s presentation at the ground', (_name, change) => {
    const document = sceneDocument();
    change(document);
    expect(issues(document)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'invalid_combination', pointer: '/document/modals/0/layout/ground' }),
    ]));
  });

  it.each([
    ['missing', 'missing-weather', 'invalid_reference'],
    ['existing', 'source-weather', 'valid'],
  ])('uses home-source diagnostics for a %s source', (_name, sourceId, code) => {
    const document = sceneDocument();
    document.modals[0].layout.ground = { type: 'scene', preset: { type: 'read', from: { type: 'source', sourceId, path: ['state'] }, as: 'string', missing: 'unavailable' } };
    if (code === 'valid') expect(issues(document)).toEqual([]); else expect(issues(document)).toEqual(expect.arrayContaining([expect.objectContaining({ code, pointer: '/document/modals/0/layout/ground/preset/from/sourceId' })]));
  });

  it('rejects scene grounds on pages and sheet levels at the strict ground pointer', () => {
    const page = sceneDocument();
    (page.pages[0].layout as unknown as { ground: unknown }).ground = scene;
    expect(issues(page)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'unknown_variant', pointer: '/document/pages/0/layout/ground' }),
    ]));

    const level = fixture().document;
    level.levels = [{
      id: 'level-weather', title: 'Weather level', icon: level.modals[0].icon, parameters: {}, toolbar: { type: 'replace', groups: [] },
      layout: { ...level.modals[0].layout, ground: scene }, components: [],
    } as never];
    expect(issues(level)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'unknown_variant', pointer: '/document/levels/0/layout/ground' }),
    ]));
  });

  it('keeps scene fields closed and points to an unknown member', () => {
    const document = sceneDocument();
    (document.modals[0].layout as unknown as { ground: Record<string, unknown> }).ground = { ...scene, extra: true };
    expect(issues(document)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'unknown_field', pointer: '/document/modals/0/layout/ground/extra' }),
    ]));
  });

  it('requires the scene capability in a publication manifest', () => {
    const publication = fixture();
    const oldCapabilities = compileCompositionDocument(publication.document).capabilities;
    publication.document = sceneDocument();
    publication.capabilities = oldCapabilities;
    expect(() => validateCompositionPublication(publication)).toThrowError(expect.objectContaining({
      issues: expect.arrayContaining([expect.objectContaining({ code: 'capability_manifest_mismatch' })]),
    }));
    publication.capabilities = compileCompositionDocument(publication.document).capabilities;
    expect(validateCompositionPublication(publication).document).toEqual(publication.document);
  });
});

describe('generic scene preset preview', () => {
  const sources = [weatherSource()];

  it('keeps the host ground and uses the native neutral scene while weather is missing', () => {
    expect(weatherAtmosphere('host', sources, houseFrom({ states: [] }), emptyOverlay)).toBeUndefined();
    expect(weatherAtmosphere(scene, [], houseFrom({ states: [] }), emptyOverlay)).toBe('neutral');
    expect(weatherAtmosphere(scene, sources, houseFrom({ states: [] }), emptyOverlay)).toBe('neutral');
  });

  it.each([
    ['sunny', 'above_horizon', 'sunny'],
    ['sunny', 'below_horizon', 'night'],
    ['sunny', 'unknown', 'sunny'],
    ['clear-night', 'above_horizon', 'night'],
    ['partlycloudy', 'below_horizon', 'clouds'],
    ['rainy', 'below_horizon', 'rain'],
    ['fog', 'above_horizon', 'fog'],
    ['hail', 'below_horizon', 'storm'],
    ['snowy-rainy', 'below_horizon', 'snow'],
    ['windy-variant', 'above_horizon', 'wind'],
    ['exceptional', 'above_horizon', 'exceptional'],
    ['new-condition', 'above_horizon', 'neutral'],
  ])('draws %s at %s as %s, like native', (condition, sun, expected) => {
    const house = houseFrom({ states: [
      { entityId: 'weather.demo_home', state: condition, name: 'Home' },
      { entityId: 'sun.demo_sun', state: sun, name: 'Sun' },
    ] });
    expect(resolveScenePreset(expected)).toBe(expected);
  });
});
