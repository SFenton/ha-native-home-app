import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { HomeAssistantClient } from '../server/ha';
import { staticArtworkWanted } from '../server/ha-live';
import { validStaticArtworkPath } from '../src/shared/composition/bound-control';
import { ActionEngine } from '../src/shared/composition/action-engine';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { applyLocal, createEnvironment, emptyOverlay, houseFrom } from '../src/preview2/projections';
import { evaluateOperand } from '../src/preview2/evaluate';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { mediaPlayerCard, remoteDpad, templatePreview, installTemplate, templateRef } from '../src/shared/composition/templates';

afterEach(() => vi.restoreAllMocks());
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const cfg = (extra: object = {}) => ({ production: false, port: 0, host: '127.0.0.1', dataDir: '.', authToken: 'synthetic', ...extra });

describe('W17 Studio generic media', () => {
  it('seeds every local-state type from the draft before overlay writes', () => {
    const doc = createCompositionDocument('local-initial');
    doc.localState = [{ id: 'keyboard', type: 'boolean', initial: false }, { id: 'volume', type: 'number', initial: 32, minimum: 0, maximum: 100, step: 1 }, { id: 'source', type: 'choice', initial: 'streaming', options: [{ id: 'streaming', label: 'Streaming' }, { id: 'tv', label: 'TV' }] }, { id: 'text', type: 'string', initial: 'Ready', maxLength: 100 }];
    const read = (env: ReturnType<typeof createEnvironment>, stateId: string) => evaluateOperand({ type: 'read', from: { type: 'local-state', stateId }, as: stateId === 'keyboard' ? 'boolean' : stateId === 'volume' ? 'number' : 'string', missing: 'unavailable' }, env);
    const initial = createEnvironment(doc, {});
    expect(read(initial, 'keyboard')).toEqual({ status: 'value', value: false });
    expect(read(initial, 'volume')).toEqual({ status: 'value', value: 32 });
    expect(read(initial, 'source')).toEqual({ status: 'value', value: 'streaming' });
    expect(read(initial, 'text')).toEqual({ status: 'value', value: 'Ready' });
    const overlay = applyLocal(emptyOverlay, 'keyboard', { type: 'boolean', value: true });
    expect(read(createEnvironment(doc, {}, overlay), 'keyboard')).toEqual({ status: 'value', value: true });
    expect(read(createEnvironment(doc, {}, overlay), 'volume')).toEqual({ status: 'value', value: 32 });
    expect(read(createEnvironment({ dataSources: [] }, {}, overlay), 'keyboard')).toEqual({ status: 'value', value: true });
  });
  it('authorizes Supervisor and keeps its token off static artwork', async () => {
    expect(parse(readFileSync('config.yaml', 'utf8')).hassio_api).toBe(true);
    const seen: { url: string; authorization?: string; redirect?: RequestRedirect }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
      seen.push({ url, authorization: new Headers(options.headers).get('Authorization') ?? undefined, redirect: options.redirect });
      return url.endsWith('/core/info') ? new Response(JSON.stringify({ data: { url: 'http://core.example:8123' } })) : new Response(PNG);
    }));
    const client = new HomeAssistantClient(cfg({ supervisorToken: 'supervisor' }));
    await client.staticArtwork('/local/images/a b.png');
    await client.staticArtwork('/local/images/another.png');
    expect(seen).toEqual([{ url: 'http://supervisor/core/info', authorization: 'Bearer supervisor', redirect: 'error' }, { url: 'http://core.example:8123/local/images/a%20b.png', authorization: undefined, redirect: 'error' }, { url: 'http://core.example:8123/local/images/another.png', authorization: undefined, redirect: 'error' }]);
    client.close();
  });
  it('falls back after a 403 without caching it and never authenticates the image', async () => {
    const seen: { url: string; authorization?: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
      seen.push({ url, authorization: new Headers(options.headers).get('Authorization') ?? undefined });
      return url.endsWith('/core/info') ? new Response('', { status: 403 }) : new Response(PNG);
    }));
    const client = new HomeAssistantClient(cfg({ supervisorToken: 'supervisor' }));
    await client.staticArtwork('/local/a.png'); await client.staticArtwork('/local/b.png');
    expect(seen).toEqual([{ url: 'http://supervisor/core/info', authorization: 'Bearer supervisor' }, { url: 'http://homeassistant:8123/local/a.png', authorization: undefined }, { url: 'http://supervisor/core/info', authorization: 'Bearer supervisor' }, { url: 'http://homeassistant:8123/local/b.png', authorization: undefined }]);
    client.close();
  });
  it('uses direct origin and validates all draft levels, including component values', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => { seen.push(url); expect(new Headers(options.headers).get('Authorization')).toBeNull(); return new Response(PNG); }));
    const client = new HomeAssistantClient(cfg({ haUrl: 'http://direct.example:8123', haToken: 'direct' }));
    await client.staticArtwork('/local/a b.png');
    expect(seen).toEqual(['http://direct.example:8123/local/a%20b.png']);
    expect(staticArtworkWanted('/local/a.png', { component: { values: { artwork: { type: 'static-path', path: '/local/a.png' } } } })).toBe(true);
    expect(staticArtworkWanted('/local/b.png', { artwork: { type: 'static-path', path: '/local/a.png' } })).toBe(false);
    for (const path of ['/local/../x', '/local//x', '//host/x', '/local/x\n', '/local/x/.']) expect(validStaticArtworkPath(path)).toBe(false);
    client.close();
  });
  it('reads raw state and change from the house, not an optimistic overlay', () => {
    const doc = createCompositionDocument('raw');
    doc.dataSources = [{ id: 'entity', kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.example' } }];
    const house = houseFrom({ states: [{ entityId: 'switch.example', name: 'Example', state: 'off', lastChanged: '2026-01-01T00:00:00Z' }] });
    const overlay = { ...emptyOverlay, entities: { 'switch.example': { state: 'on', lastChanged: '2026-02-01T00:00:00Z' } } };
    const env = createEnvironment(doc, house, overlay);
    expect(evaluateOperand({ type: 'raw-state', sourceId: 'entity' }, env)).toEqual({ status: 'value', value: 'off' });
    expect(evaluateOperand({ type: 'last-changed', sourceId: 'entity' }, env)).toEqual({ status: 'value', value: '2026-01-01T00:00:00Z' });
  });
  it('commits target-form control and divided control when the engine is given a scoped environment', async () => {
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const engine = new ActionEngine({ call: async () => null, target: () => 'media_player.example' }, store);
    const target = { type: 'ha-entity' as const, sourceId: 'entity', path: ['attributes', 'volume_level'] };
    const control = { type: 'control' as const };
    const values: [import('../src/shared/composition/expression').FormFlowOperand, number][] = [[control, 32], [{ type: 'math', op: 'divide', args: [control, { type: 'literal', value: 100 }] }, .32]];
    for (const [value, expected] of values) {
      await engine.call({ id: `volume-${expected}`, domain: 'media_player', service: 'volume_set', data: {}, response: false, optimistic: [{ target, value, revertMs: 2500 }] }, { controlKey: `volume-${expected}`, visualSite: `volume-${expected}`, environment: { read: () => ({ status: 'unavailable' }), controlValue: 32 } });
      expect(store.entity('media_player.example', target.path)).toBe(expected);
    }
  });
  it('merges local fields and suffixes conflicting types on template installation', () => {
    const doc = createCompositionDocument('templates');
    doc.localState = [{ id: 'tpl-remote-dpad-keyboard', type: 'string', initial: '', maxLength: 50 }];
    const result = installTemplate(doc, remoteDpad);
    expect(result.document.localState?.map(field => [field.id, field.type])).toEqual([['tpl-remote-dpad-keyboard', 'string'], ['tpl-remote-dpad-keyboard-2', 'boolean']]);
    expect(JSON.stringify(result.installed.entry.node)).toContain('tpl-remote-dpad-keyboard-2');
    const ref = templateRef(remoteDpad, 'remote', result.installed);
    expect(ref.args?.keyboard).toBe('tpl-remote-dpad-keyboard-2');
    expect(templatePreview(mediaPlayerCard, 0).states[0]).toMatchObject({ mediaTitle: 'Evening Mix', mediaArtist: 'Sample Artist', volumeLevel: .32 });
    expect(templatePreview(mediaPlayerCard, 3).states[0].mediaTitle).toBeUndefined();
    expect(() => compileCompositionDocument(templatePreview(mediaPlayerCard, 0).document)).not.toThrow();
    expect(() => compileCompositionDocument(templatePreview(remoteDpad, 0).document)).not.toThrow();
  });
});
