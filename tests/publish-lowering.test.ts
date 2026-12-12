import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app';
import { decodeCompositionPublication, validateCompositionPublication } from '../server/composition';
import { HaPublicationClient } from '../server/ha-publication';
import { HttpError, StudioStore } from '../server/store';
import { SHEET_LEVELS_CAPABILITY } from '../src/shared/composition/global-chrome';
import { FORM_FLOW_CAPABILITY } from '../src/shared/composition/form-flow';
import { formFlowUnloweredWords } from '../src/shared/composition/lints';
import { authoredNavigationGrid } from '../src/shared/composition/navigation-grid';
import { compileCompositionDocument, INK_DEFAULT_CAPABILITY, legacyManifest } from '../src/shared/composition/compiler';
import { pendingCompositionCapabilities } from '../src/shared/composition/pending';
import { servedDocument, shippedCompositionCapabilities, unloweredWords } from '../src/shared/composition/publish-target';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { CompositionDraft } from '../src/shared/composition/workspace';
import { corpusCaseFile } from './corpusCase';
import { fakeHomeAssistant } from './fake-ha-publication';

type J = Record<string, any>;

// MARK: - Fixtures

/** The shared first-slice document: pages `page-orbit`, `page-lattice`, `page-echo` and the sheet `modal-swatch`. */
const base = (): J => JSON.parse(readFileSync('tests/fixtures/composition-first-slice.json', 'utf8')).document;
const push = (pageId: string): J => ({ type: 'push', pageId, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' });
const tile = (id: string, action: J): J => ({
  id, type: 'navigation-tile', title: id, icon: { type: 'sf-symbol', name: 'info.circle', rendering: 'canonical', unavailable: 'fallback' }, layout: { span: 1 },
  props: { family: 'neutral', selected: 'navigation-path', subtitle: { type: 'literal', value: 'Open' } }, action,
});
/** The sheet's second tile pushes the level `demo_level_a`; the level's tile pushes the page `page-echo`. */
function withLevels(): J {
  const document = base();
  const { navigation: _navigation, ...surface } = structuredClone(document.pages[2]);
  document.levels = [{ ...surface, id: 'demo_level_a', title: 'demo_level_a', toolbar: { type: 'replace', groups: [] }, components: [tile('demo_tile_out', push('page-echo'))] }];
  document.modals[0].components[1] = tile('demo_tile_in', push('demo_level_a'));
  return document;
}
function withFlowForm(fallback = true): J {
  const document = JSON.parse(readFileSync('contract/corpus/accept/form-flow-minimal.json', 'utf8')).document;
  if (fallback) document.pages[2].components[0].props.fallback = {
    providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
    fields: [{ key: 'title', label: 'Title', control: 'text' }],
  };
  return document;
}
/** A saved component that pushes, used inside the sheet: it cannot be written two ways. */
function withUnloweredUse(): J {
  const document = withLevels();
  document.componentLibrary = [{ id: 'demo_note', name: 'Note', node: tile('demo_note_tile', push('page-echo')) }];
  document.modals[0].components[1] = { id: 'demo_use', type: 'component-ref', componentId: 'demo_note', layout: { span: 1 } };
  return document;
}

/** A room-navigation source whose one room opens `page-echo`, and a grid that shows it in the sheet; `onPage` also shows it on a page. */
function withRooms(onPage = false, projected = false): J {
  const document = withLevels();
  document.dataSources.push({
    id: 'demo_rooms_source', kind: 'model', model: 'room-navigation@1', ranking: 'configured',
    items: [{ id: 'demo_room', title: 'Demo room', icon: { type: 'sf-symbol', name: 'house', rendering: 'canonical', unavailable: 'fallback' }, fill: { type: 'solid-rgb', red: 20, green: 60, blue: 100 }, bodyHint: 'Opens Demo room', action: push('page-echo') }],
  });
  const grid = (id: string): J => {
    const legacy = { id, title: 'Rooms', type: 'room-navigation-grid', layout: { span: 1 }, binding: { sourceId: 'demo_rooms_source', projection: 'room-navigation@1' }, props: {} } as const;
    return projected ? authoredNavigationGrid(legacy) : legacy;
  };
  document.modals[0].components.push(grid('demo_rooms_sheet'));
  if (onPage) document.pages[0].components.push(grid('demo_rooms_page'));
  return document;
}

// MARK: - Unit

describe('the shipped target', () => {
  it('validates and publishes levels without rewriting them as pages', async () => {
    const f = await lab();
    const saved = await f.save(withLevels());
    const checked = await f.request('/native/api/validate', 'POST', { document: saved.document, forPublication: true });
    expect(checked.status).toBe(200);
    expect((await f.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision })).status).toBe(200);
    expect(sentEnvelope(f)).toMatchObject({ document: saved.document, capabilities: saved.capabilities });
    expect((await (await f.request('/native/api/ha/publication')).json()).draftIsLive).toBe(true);
  });
});

const targetWithoutLevels = shippedCompositionCapabilities.filter(id => id !== SHEET_LEVELS_CAPABILITY);
const targetWithoutFormFlow = shippedCompositionCapabilities.filter(id => id !== FORM_FLOW_CAPABILITY);
const targetWithoutLevelsOrFormFlow = targetWithoutLevels.filter(id => id !== FORM_FLOW_CAPABILITY);

describe('servedDocument', () => {
  it('writes every level as a pushed page and drops the `levels` key', () => {
    const document = withLevels();
    const { document: served, unlowered } = servedDocument(document, targetWithoutLevels);
    expect(served.levels).toBeUndefined();
    expect('levels' in served).toBe(false);
    expect(served.pages.map((page: J) => page.id)).toEqual([...document.pages.map((page: J) => page.id), 'demo_level_a']);
    expect(served.pages.at(-1).navigation).toEqual({ type: 'stack' });
    expect(served.modals[0].components[1].action).toEqual(push('demo_level_a'));
    expect(unlowered).toEqual([]);
    expect(document.levels).toHaveLength(1);
    expect(compileCompositionDocument(served).capabilities).not.toContain(SHEET_LEVELS_CAPABILITY);
  });

  it('writes a sheet push to a page as dismiss-then-push', () => {
    const document = withLevels();
    document.modals[0].components.push(tile('demo_tile_page', push('page-echo')));
    expect(servedDocument(document, targetWithoutLevels).document.modals[0].components[3].action).toEqual({ type: 'dismiss-then-push', destination: push('page-echo') });
  });

  it('leaves the document unchanged for a target that has the capability', () => {
    const document = withLevels();
    const { document: served } = servedDocument(document);
    expect(served.levels).toHaveLength(1);
    expect(served).toEqual(document);
  });

  it('passes a document with no `levels` key through', () => {
    const document = base();
    expect(servedDocument(document)).toEqual({ document, unlowered: [] });
  });

  it.each([false, true])('writes a room chosen in a sheet as dismiss-then-push on the source (projected=%s)', (projected) => {
    const { document, unlowered } = servedDocument(withRooms(false, projected), targetWithoutLevels);
    expect(document.dataSources.find((source: J) => source.id === 'demo_rooms_source').items[0].action).toEqual({ type: 'dismiss-then-push', destination: push('page-echo') });
    expect(unlowered).toEqual([]);
    expect(compileCompositionDocument(document).capabilities).not.toContain(SHEET_LEVELS_CAPABILITY);
  });

  it.each([false, true])('refuses a room source that a page shows too (projected=%s)', (projected) => {
    const document = withRooms(true, projected);
    const served = servedDocument(document, targetWithoutLevels);
    expect(served.unlowered).toEqual(['/document/modals/0/components/3']);
    expect(served.document.dataSources).toEqual(document.dataSources);
  });

  it('reports a saved component that cannot be lowered', () => {
    expect(servedDocument(withUnloweredUse(), targetWithoutLevels).unlowered).toEqual(['/document/modals/0/components/1']);
  });
});

describe('form-flow lowering', () => {
  it('serves fallback-only provider props for a legacy target', () => {
    const document = withFlowForm();
    const { document: served, unlowered } = servedDocument(document, targetWithoutFormFlow);
    expect(unlowered).toEqual([]);
    const fallbackOnly = structuredClone(document);
    fallbackOnly.pages[2].components[0].props = fallbackOnly.pages[2].components[0].props.fallback;
    expect(served).toEqual(fallbackOnly);
    expect(compileCompositionDocument(served).capabilities).not.toContain(FORM_FLOW_CAPABILITY);
    expect(document.pages[2].components[0].props.flow).toBeDefined();
  });

  it('refuses a flow without fallback and removes fallback for a supporting target', () => {
    expect(servedDocument(withFlowForm(false), targetWithoutFormFlow).unlowered).toEqual([
      '/document/pages/2/components/0/props/flow',
    ]);
    const document = withFlowForm();
    const served = servedDocument(document, shippedCompositionCapabilities);
    expect(served.document.pages[2].components[0].props.flow).toEqual(document.pages[2].components[0].props.flow);
    expect(served.document.pages[2].components[0].props).not.toHaveProperty('fallback');
  });

  it('refuses a fallback on a provider-only form when compiling, decoding and publishing', () => {
    const envelope = JSON.parse(readFileSync('contract/corpus/accept/collection-pull-to-refresh-false.json', 'utf8'));
    const props = envelope.document.pages[2].components[1].props;
    envelope.document.pages[2].components[1].props = { ...props, fallback: structuredClone(props) };
    const refused = [{ code: 'unknown_field', pointer: '/document/pages/2/components/1/props/fallback' }];
    const issues = (attempt: () => unknown) => {
      try { attempt(); return []; } catch (error) {
        if (!(error instanceof CompositionValidationError)) throw error;
        return error.issues;
      }
    };
    expect(issues(() => compileCompositionDocument(envelope.document))).toEqual(refused);
    expect(issues(() => decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(envelope))))).toEqual(refused);
    const prepared = new HaPublicationClient({}).prepare(envelope.document, envelope.capabilities);
    expect((prepared.document.pages[2].components[1] as J).props).toHaveProperty('fallback');
    expect(issues(() => validateCompositionPublication({ ...envelope, ...prepared }))).toEqual(refused);
  });
});

// MARK: - End to end

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
  vi.restoreAllMocks();
});
const token = 'synthetic-composition-token', haToken = 'synthetic-ha-token';

async function lab(target?: readonly string[]) {
  if (target) {
    const preparation = new HaPublicationClient({}, target);
    const prepare = preparation.prepare.bind(preparation), served = preparation.served.bind(preparation);
    vi.spyOn(HaPublicationClient.prototype, 'prepare').mockImplementation(prepare);
    vi.spyOn(HaPublicationClient.prototype, 'served').mockImplementation(served);
  }
  const fake = await fakeHomeAssistant({ token: haToken });
  cleanup.push(() => fake.close());
  const directory = await mkdtemp(path.join(os.tmpdir(), 'lowering-test-'));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const store = await StudioStore.open(directory);
  cleanup.push(() => store.close());
  const application = createApp(store, { production: false, port: 0, host: '127.0.0.1', dataDir: directory, authToken: token, haUrl: fake.url, haToken });
  application.app.use(application.errorHandler);
  const server = http.createServer(application.app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  cleanup.push(async () => { application.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = (endpoint: string, method = 'GET', body?: unknown) =>
    fetch(`${base}${endpoint}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  /** The store's own starting layout with the fixture's pages, sheets and levels (the fixture's wallpaper has no stored image here). */
  const pick = (document: J): J => Object.fromEntries(['pages', 'modals', 'navigation', 'dataSources', 'levels', 'componentLibrary'].filter(key => document[key] !== undefined).map(key => [key, document[key]]));
  /** Saves `document` as the draft under the store's own document id. */
  const save = async (document: J): Promise<CompositionDraft> => {
    const first: CompositionDraft = await (await request('/native/api/draft')).json();
    const response = await request('/native/api/draft', 'PUT', { document: { ...structuredClone(first.document), ...pick(document) }, expectedRevision: first.revision });
    expect(response.status).toBe(200);
    return response.json();
  };
  return { fake, request, save, store };
}
const sentEnvelope = (f: Awaited<ReturnType<typeof lab>>) => f.fake.messages.find(message => message.type === 'fenton_home/ui_publication/publish')?.envelope as J | undefined;

/** A refused publish leaves the Studio as it was: no publication of its own, and an open that does not start from the live layout. */
async function expectNothingRecorded(f: Awaited<ReturnType<typeof lab>>, saved: CompositionDraft) {
  expect((await f.request('/native/api/published')).status).toBe(404);
  expect(f.store.native.peekDraft().revision).toBe(saved.revision);
  expect(await (await f.request('/native/api/ha/open-check')).json()).not.toMatchObject({ action: 'start' });
}

const pendingPublicationCases = [
  ['sh.collection-list-appearance@1', 'collection-list-appearance-inset-grouped'],
  ['sh.form-presentation@1', 'form-presentation-all'],
  ['sh.pinned-create-actions@1', 'pinned-create-actions-only'],
  ['sh.surface-ground@1', 'surface-ground-weather-atmosphere'],
  ['sh.weather-mode-scope@1', 'weather-mode-scope-presentation'],
] as const;

describe('publication compatibility', () => {
  it.each(pendingPublicationCases)('refuses publishing %s with HTTP 422 without blocking authoring', async (capability, name) => {
    const f = await lab();
    const envelope = JSON.parse(readFileSync(corpusCaseFile(path.resolve('contract/corpus'), name), 'utf8'));
    const saved = await f.save(envelope.document);
    expect(saved.capabilities).toContain(capability);
    expect((await f.request('/native/api/validate', 'POST', { document: saved.document })).status).toBe(200);

    const checked = await f.request('/native/api/validate', 'POST', { document: saved.document, forPublication: true });
    expect(checked.status).toBe(422);
    expect(await checked.json()).toMatchObject({ liveWrite: 'not_written', capabilities: expect.arrayContaining([capability]) });
    const published = await f.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision });
    expect(published.status).toBe(422);
    expect(await published.json()).toMatchObject({ liveWrite: 'not_written', capabilities: expect.arrayContaining([capability]) });
    expect(sentEnvelope(f)).toBeUndefined();
    await expectNothingRecorded(f, saved);
  });

  it('continues to publish a document made only of shipped controls', async () => {
    const f = await lab();
    const saved = await f.save(base());
    expect(saved.capabilities.filter(id => pendingCompositionCapabilities.includes(id))).toEqual([]);

    const published = await f.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision });
    expect(published.status).toBe(200);
    expect(sentEnvelope(f)).toBeDefined();
  });

  it('sends a document with no `levels` key and the pushed pages, and keeps the levels in the draft', async () => {
    const f = await lab(targetWithoutLevels);
    const saved = await f.save(withLevels());
    expect(saved.capabilities).toContain(SHEET_LEVELS_CAPABILITY);

    const published = await f.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision });
    expect(published.status).toBe(200);
    const sent = sentEnvelope(f)!;
    expect(sent.document.levels).toBeUndefined();
    expect('levels' in sent.document).toBe(false);
    expect(sent.document.pages.map((page: J) => page.id)).toContain('demo_level_a');
    expect(sent.document.modals[0].components[1].action).toEqual(push('demo_level_a'));
    expect(sent.capabilities).not.toContain(SHEET_LEVELS_CAPABILITY);

    // Read back what Home Assistant holds.
    const held = (await (await f.request('/native/api/ha/publication')).json());
    expect(held.current.capabilities).not.toContain(SHEET_LEVELS_CAPABILITY);
    // The draft is what is live, and still has its levels.
    expect(held.draftIsLive).toBe(true);
    const draft: CompositionDraft = await (await f.request('/native/api/draft')).json();
    expect((draft.document as J).levels).toHaveLength(1);
  });

  it('publishes the shipped flow directly and preserves legacy fallback refusal', async () => {
    const compatible = await lab();
    const authored = withFlowForm();
    const saved = await compatible.save(authored);
    expect(saved.capabilities).toContain(FORM_FLOW_CAPABILITY);
    expect((await compatible.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision })).status).toBe(200);
    expect(sentEnvelope(compatible)!.document.pages[2].components[0].props.flow).toEqual(authored.pages[2].components[0].props.flow);
    expect(sentEnvelope(compatible)!.document.pages[2].components[0].props).not.toHaveProperty('fallback');
    expect(sentEnvelope(compatible)!.capabilities).toContain(FORM_FLOW_CAPABILITY);

    const blocked = await lab(targetWithoutFormFlow);
    const draft = await blocked.save(withFlowForm(false));
    const published = await blocked.request('/native/api/ha/publish', 'POST', { expectedRevision: draft.revision });
    expect(published.status).toBe(422);
    expect(await published.json()).toEqual({
      error: formFlowUnloweredWords,
      code: 'unlowered_form_flow',
      pointers: ['/document/pages/2/components/0/props/flow'],
      liveWrite: 'not_written',
    });
    expect(sentEnvelope(blocked)).toBeUndefined();
  });

  it('names both reasons when a publication has an unlowered saved component and a flow without fallback', () => {
    const document = withUnloweredUse();
    document.pages[0].components.push(withFlowForm(false).pages[2].components[0]);
    const refusal = (() => { try { new HaPublicationClient({}, targetWithoutLevelsOrFormFlow).prepare(document as Parameters<HaPublicationClient['prepare']>[0], []); } catch (error) { return error as HttpError; } })();
    expect(refusal?.status).toBe(422);
    expect(refusal?.message).toBe(`${unloweredWords} ${formFlowUnloweredWords}`);
    expect(refusal?.details).toEqual({ code: 'unlowered_form_flow', pointers: [expect.any(String), expect.stringMatching(/\/props\/flow$/)], liveWrite: 'not_written' });
  });

  it('refuses a saved component that cannot be lowered, in the lint\'s words, and publishes nothing', async () => {
    const f = await lab(targetWithoutLevels);
    const saved = await f.save(withUnloweredUse());
    const published = await f.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision });
    expect(published.status).toBe(422);
    expect(await published.json()).toEqual({ error: unloweredWords, pointers: [expect.any(String)], liveWrite: 'not_written' });
    expect(unloweredWords).not.toContain(formFlowUnloweredWords);
    expect(sentEnvelope(f)).toBeUndefined();
    await expectNothingRecorded(f, saved);
  });

  it('accepts pending capabilities for authoring but refuses them in the served manifest', async () => {
    const f = await lab();
    const document = JSON.parse(readFileSync('contract/corpus/reject/pending-conditions-room-device-reads.json', 'utf8')).document;
    const saved = await f.save(document);
    const validate = (forPublication: boolean) => f.request('/native/api/validate', 'POST', { document: saved.document, forPublication });
    expect((await validate(false)).status).toBe(200);
    const checked = await validate(true);
    expect(checked.status).toBe(422);
    expect(await checked.json()).toMatchObject({ capabilities: ['sh.room-device-expressions@1'] });
    expect((await f.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision })).status).toBe(422);
    expect(sentEnvelope(f)).toBeUndefined();
    await expectNothingRecorded(f, saved);
  });

  it('writes a room chosen in a sheet as dismiss-then-push, and refuses a room source a page shows too', async () => {
    const f = await lab(targetWithoutLevels);
    const saved = await f.save(withRooms());
    expect((await f.request('/native/api/ha/publish', 'POST', { expectedRevision: saved.revision })).status).toBe(200);
    expect(sentEnvelope(f)!.document.dataSources.at(-1).items[0].action.type).toBe('dismiss-then-push');
    // The draft is unchanged: its levels and its room source are intact, and it reads as live.
    const draft: CompositionDraft = await (await f.request('/native/api/draft')).json();
    expect(draft.revision).toBe(saved.revision);
    expect(draft.document).toEqual(saved.document);
    expect((draft.document as J).levels).toHaveLength(1);
    expect((draft.document as J).dataSources.at(-1).items[0].action).toEqual(push('page-echo'));
    expect((await (await f.request('/native/api/ha/publication')).json()).draftIsLive).toBe(true);
    expect(await (await f.request('/native/api/ha/open-check')).json()).toMatchObject({ action: 'keep', reason: 'already-published' });

    const g = await lab();
    const shared = await g.save(withRooms(true));
    const refused = await g.request('/native/api/ha/publish', 'POST', { expectedRevision: shared.revision });
    expect(refused.status).toBe(422);
    expect(sentEnvelope(g)).toBeUndefined();
    await expectNothingRecorded(g, shared);
  });

  it('declares no capability the draft did not: the older manifest keeps muted ink', async () => {
    const f = await lab();
    const saved = await f.save(withLevels());
    expect(saved.capabilities).toContain(INK_DEFAULT_CAPABILITY);
    // A draft written before the ink id existed: its manifest lacks it and is still valid.
    const legacy = { ...saved, capabilities: legacyManifest(saved.capabilities) };
    const client = new HaPublicationClient({ base: f.fake.url, token: haToken, websocketUrl: new URL('/api/websocket', f.fake.url).href.replace(/^http/, 'ws') }, targetWithoutLevels);
    cleanup.push(async () => client.close());
    await client.publish({ ...legacy, publishedAt: saved.updatedAt } as never);
    expect((f.fake.messages.at(-1)!.envelope as J).capabilities).not.toContain(INK_DEFAULT_CAPABILITY);
    await client.publish({ ...saved, publishedAt: saved.updatedAt } as never);
    const sent = f.fake.messages.at(-1)!.envelope as J;
    expect(sent.capabilities).toContain(INK_DEFAULT_CAPABILITY);
    expect(sent.capabilities).not.toContain(SHEET_LEVELS_CAPABILITY);
  });
});

type WriteKind = 'publish' | 'rollback';
const expectedLive = { revision: 1, envelopeSha256: 'a'.repeat(64) };

function failWebSocket(status: 502 | 504, stage: 'preflight' | 'write') {
  class Socket {
    private readonly listeners = new Map<string, ((event: J) => void)[]>();
    constructor() { queueMicrotask(() => this.emit('message', { data: JSON.stringify({ type: 'auth_required' }) })); }
    addEventListener(name: string, listener: (event: J) => void) {
      this.listeners.set(name, [...this.listeners.get(name) ?? [], listener]);
    }
    removeEventListener(name: string, listener: (event: J) => void) {
      this.listeners.set(name, (this.listeners.get(name) ?? []).filter(item => item !== listener));
    }
    send(text: string) {
      const request = JSON.parse(text) as J;
      if (request.type === 'auth') {
        queueMicrotask(() => this.emit('message', { data: JSON.stringify({ type: 'auth_ok' }) }));
        return;
      }
      const fails = request.type === 'fenton_home/ui_publication/get' ? stage === 'preflight' : stage === 'write';
      if (!fails) {
        queueMicrotask(() => this.emit('message', { data: JSON.stringify({
          id: 1, type: 'result', success: true,
          result: {
            epoch: 'epoch-preflight', current: {
              revision: expectedLive.revision, publishedAt: '2026-01-01T00:00:00Z', publishedBy: null,
              envelopeSha256: expectedLive.envelopeSha256, capabilities: [], envelope: {},
            }, history: [], assets: {},
          },
        }) }));
      } else if (status === 502) queueMicrotask(() => this.emit('close', {}));
    }
    close() {}
    private emit(name: string, event: J) { for (const listener of this.listeners.get(name) ?? []) listener(event); }
  }
  vi.stubGlobal('WebSocket', Socket);
}

function publicationWrite(kind: WriteKind, client: HaPublicationClient) {
  if (kind === 'rollback') return client.rollback(99, expectedLive);
  const envelope = JSON.parse(readFileSync('contract/corpus/accept/fixture-composition-first-slice.json', 'utf8'));
  return client.publish(envelope, expectedLive);
}

describe.each(['publish', 'rollback'] as const)('classifying %s write failures', kind => {
  it.each([502, 504] as const)('marks an HTTP %s preflight failure as not written', async status => {
    vi.useFakeTimers();
    failWebSocket(status, 'preflight');
    const client = new HaPublicationClient({ base: 'http://ha.test', token: haToken, websocketUrl: 'ws://ha.test/api/websocket' });
    const outcome = publicationWrite(kind, client).then(() => undefined, error => error as { status: number; details?: J });
    try {
      await vi.runAllTimersAsync();
      expect(await outcome).toMatchObject({ status, details: { liveWrite: 'not_written' } });
    } finally {
      client.close();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it.each([502, 504] as const)('keeps an HTTP %s failure after the write starts unknown', async status => {
    vi.useFakeTimers();
    failWebSocket(status, 'write');
    const client = new HaPublicationClient({ base: 'http://ha.test', token: haToken, websocketUrl: 'ws://ha.test/api/websocket' });
    const outcome = publicationWrite(kind, client).then(() => undefined, error => error as { status: number; details?: J });
    try {
      await vi.runAllTimersAsync();
      const error = await outcome;
      expect(error?.status).toBe(status);
      expect(error?.details?.liveWrite).not.toBe('not_written');
    } finally {
      client.close();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe('publishing once sh.sheet-levels@1 is shipped', () => {
  it('refuses to restore a lowered baseline with a target that now preserves levels', async () => {
    const document = withLevels();
    // The fixture's image is already held by Home Assistant.
    const fake = await fakeHomeAssistant({ token: haToken, storedAssets: document.assets.map((asset: J) => asset.sha256) });
    cleanup.push(() => fake.close());
    const publication = (target: readonly string[]) => {
      const client = new HaPublicationClient({ base: fake.url, token: haToken, websocketUrl: new URL('/api/websocket', fake.url).href.replace(/^http/, 'ws') }, target);
      cleanup.push(async () => client.close());
      return client;
    };
    const compiled = compileCompositionDocument(document);
    const envelope = {
      envelopeVersion: '2.0', publisherId: 'demo_publisher', revision: 1, updatedAt: '2026-01-01T00:00:00Z', publishedAt: '2026-01-01T00:00:00Z',
      capabilities: compiled.capabilities, assetManifestSha256: (await import('../server/composition')).compositionAssetManifestHash(compiled.document.assets), document: compiled.document,
    } as never;
    const oldPublisher = publication(targetWithoutLevels);
    await oldPublisher.publish(envelope);
    expect((fake.messages.at(-1)!.envelope as J).document.levels).toBeUndefined();
    const draft = { document, revision: 1 };
    const baseline = await oldPublisher.get(draft);
    expect(baseline.draftIsLive).toBe(true);
    expect(baseline.liveContentSha256).toMatch(/^[a-f0-9]{64}$/);

    const promotedPublisher = publication(shippedCompositionCapabilities);
    expect((await promotedPublisher.get(draft)).draftIsLive).toBe(false);
    await expect(promotedPublisher.publish(envelope, undefined, baseline.liveContentSha256)).rejects.toThrow('do not match the recorded live baseline');
    expect(fake.state.revision).toBe(1);

    await promotedPublisher.publish(envelope);
    const sent = fake.messages.at(-1)!.envelope as J;
    expect(sent.document.levels).toHaveLength(1);
    expect(sent.capabilities).toContain(SHEET_LEVELS_CAPABILITY);
  });
});
