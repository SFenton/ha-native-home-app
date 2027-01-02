import type { CompositionDocument } from '../../src/shared/composition/schema';
import type { CompositionDraft } from '../../src/shared/composition/workspace';
import { compileCompositionDocument, compileCompositionDocumentWithOrigins } from '../../src/shared/composition/compiler';
import type { House } from '../../src/preview2/projections';
import { demoHouse } from '../../src/preview2/demo-house';
import { fakePicture } from '../../src/preview2/fixtures/fake-picture';
import { reloadAppearance } from '../../src/workspace2/appearance';
import { resetServices, sampleServices, serviceDomains } from '../../src/workspace2/pickers/services';
import type { HaPublicationEntry } from '../../src/ha-publication';
import { homeDocument } from './documents';

/**
 * The server side of a story. Every Studio story mounts the shipped app (`src/App.tsx`) and answers its requests from memory, so a story shows the
 * Studio a person gets, edits and saves included, without a server, a Home Assistant or a device. Synthetic data only.
 */
export interface StudioParameters {
  /** The draft the Studio opens. Default: the `home-domains` fixture. */
  document?: () => CompositionDocument;
  /** The states the preview reads. Entities a document names and this leaves out get a made-up state. */
  house?: () => House;
  /** What the draft request answers. */
  draft?: 'ready' | 'loading' | 'unauthorized' | 'failed';
  /** `offline`: no Home Assistant, so no house states, history or live stream. */
  homeAssistant?: 'connected' | 'offline';
  /** The question the Studio asks when it opens. */
  opens?: 'keep' | 'ask';
  /** Whether a replaced draft was kept, which adds Restore Previous Draft to the Project menu. */
  backup?: boolean;
  /** `failed`: Home Assistant refuses. `pending`: it never answers. */
  publish?: 'works' | 'failed' | 'pending';
  /** `conflict`: the draft changed somewhere else. `failed`: the server cannot write. */
  save?: 'works' | 'conflict' | 'failed';
  /** The Studio's own light or dark chrome. */
  appearance?: 'light' | 'dark';
}

/** The windows stories are shown in: one for each layout tier of `src/workspace2/layout.ts`. */
export const viewports = {
  desktop: { name: 'Desktop, docked library', styles: { width: '1440px', height: '900px' }, type: 'desktop' as const },
  tablet: { name: 'Tablet, library flyout', styles: { width: '820px', height: '1000px' }, type: 'tablet' as const },
  phone: { name: 'Phone, sheets and bars', styles: { width: '390px', height: '844px' }, type: 'mobile' as const },
};
const sizeOf = (name: string | undefined) => viewports[name as keyof typeof viewports]?.styles ?? viewports.desktop.styles;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const entry = (revision: number, day: string): HaPublicationEntry => ({ revision, publishedAt: `2026-11-${day}T18:00:00.000Z`, publishedBy: null, envelopeSha256: String(revision % 10).repeat(64), capabilities: [] });
const never = () => new Promise<Response>(() => {});

function server(options: StudioParameters) {
  const offline = options.homeAssistant === 'offline';
  const document = (options.document ?? homeDocument)();
  const house = demoHouse(document);
  const states = new Map([...(house.states ?? []), ...(options.house?.().states ?? [])]);
  const own = options.house?.();
  let draft = { schemaVersion: 2, revision: 4, document, capabilities: compileCompositionDocument(document).capabilities } as unknown as CompositionDraft;
  let publication = { epoch: 'storybook', current: entry(12, '14'), history: [entry(11, '12'), entry(10, '09')], storedAssets: 0, draftIsLive: false, draftRevision: draft.revision };
  let notes: unknown = { listIcons: {} };
  const rows = [...states.values()];
  const live = () => { const last = publication.current; publication = { ...publication, current: entry(last.revision + 1, '15'), history: [last, ...publication.history] }; };

  const snapshot = () => ({
    mode: 'live', states: rows, timeZone: own?.timeZone ?? 'UTC', houseConfig: { schema: 2, hash: 'a'.repeat(64), config: own?.houseConfig ?? {} },
    currentUser: { id: own?.viewer?.userId ?? 'demo-user', name: 'Demo Person', isAdmin: own?.viewer?.isAdmin ?? true, personEntityId: own?.viewer?.personEntityId },
  });
  const answer = async (path: string, query: URLSearchParams, method: string, body: Record<string, unknown> | undefined): Promise<Response> => {
    const unavailable = () => json({ error: 'Home Assistant is not connected' }, 503);
    switch (`${method} ${path}`) {
      case 'GET native/api/draft':
        if (options.draft === 'loading') return never();
        if (options.draft === 'unauthorized') return json({ error: 'Authentication required' }, 401);
        if (options.draft === 'failed') return json({ error: 'The draft file could not be read.' }, 500);
        return json(draft);
      case 'PUT native/api/draft': {
        if (options.save === 'conflict') return json({ error: 'The draft changed; reload before saving' }, 409);
        if (options.save === 'failed') return json({ error: 'The draft could not be written: the disk is full.' }, 500);
        const next = body!.document as CompositionDocument;
        draft = { ...draft, revision: draft.revision + 1, document: next, capabilities: compileCompositionDocument(next).capabilities };
        return json(draft);
      }
      case 'POST native/api/draft/prepare': {
        const { compiled, origins, sourceMap, useBindings, layout } = compileCompositionDocumentWithOrigins(body!.document);
        return json({ valid: true, document: compiled.document, expanded: compiled.expanded, capabilities: compiled.capabilities, origins, sourceMap, useBindings, layout, publicationDocumentSha256: '0'.repeat(64) });
      }
      case 'GET native/api/studio-notes': return json(notes);
      case 'PUT native/api/studio-notes': notes = body; return json(notes);
      case 'GET native/api/ha/draft-backup': return json({ backup: options.backup ? { createdAt: '2026-11-13T18:00:00.000Z', revision: 3 } : null });
      case 'GET native/api/ha/open-check': return json({ action: options.opens ?? 'keep', reason: 'storybook', draftRevision: draft.revision, publishedRevision: 12 });
      case 'POST native/api/ha/start-from-published': case 'POST native/api/ha/restore-draft':
        draft = { ...draft, revision: draft.revision + 1 }; return json({ revision: draft.revision, backup: null });
    }
    if (offline) return unavailable();
    switch (`${method} ${path}`) {
      case 'GET api/native-home': return json(snapshot());
      case 'GET native/api/ha/publication': return json(publication);
      case 'GET native/api/ha/live-publication': return json({ epoch: publication.epoch, revision: publication.current.revision, envelopeSha256: publication.current.envelopeSha256, envelope: draft });
      case 'POST native/api/ha/publish':
        if (options.publish === 'pending') return never();
        if (options.publish === 'failed') return json({ error: 'Home Assistant refused the layout: the integration is too old.' }, 502);
        live(); return json({ epoch: publication.epoch, revision: publication.current.revision, envelopeSha256: publication.current.envelopeSha256 });
      case 'POST native/api/ha/rollback': live(); return json({ epoch: publication.epoch, revision: publication.current.revision });
      case 'GET native/api/ha/areas': return json({ areas: [{ id: 'kitchen', name: 'Kitchen' }, { id: 'hall', name: 'Hall' }, { id: 'loft', name: 'Loft' }],
        entities: rows.map((row, at) => ({ entityId: row.entityId, ...(at % 4 === 3 ? {} : { areaId: ['kitchen', 'hall', 'loft'][at % 4] }) })) });
      case 'GET native/api/ha/entities': return json(rows.map(row => ({ entityId: row.entityId, name: row.name, state: row.state })));
      case 'GET native/api/ha/services': return json(serviceDomains(sampleServices).map(domain => ({ domain, services: sampleServices.filter(row => row.domain === domain) })));
      case 'GET native/api/ha/exists': return json({ exists: states.has(query.get('id') ?? '') });
      case 'GET native/api/ha/entity-states': return json({ states: ['on', 'off'].map(state => ({ state })), history: [states.get(query.get('entityId') ?? '')?.state ?? 'on'], openEnded: false });
    }
    if (method === 'GET' && path.startsWith('api/live/picture/')) return new Response(await fakePicture(decodeURIComponent(path.slice('api/live/picture/'.length))), { headers: { 'Content-Type': 'image/svg+xml' } });
    return json({ error: `The Storybook server has no answer for ${method} ${path}` }, 404);
  };
  return { answer, rows, offline };
}

/** The Studio's own requests, whatever path Storybook is served under. */
const studioPath = (url: string) => /(?:^|\/)((?:native\/)?api\/[^?#]*)/.exec(new URL(url, location.href).pathname)?.[1];

/** Starts a story: an empty browser and a fresh in-memory server. Answers the way to stop. */
export function startStudio(options: StudioParameters = {}, viewport?: string): () => void {
  const root = document.documentElement;
  const size = sizeOf(viewport);
  // What `ready()` in `steps.ts` waits for, and what the smoke test sizes its page to.
  root.dataset.storyWindow = `${parseInt(size.width, 10)}x${parseInt(size.height, 10)}`;
  for (const key of Object.keys(localStorage)) if (/^(sh-)?studio/i.test(key)) localStorage.removeItem(key);
  if (options.appearance) localStorage.setItem('sh-studio.appearance', options.appearance);
  reloadAppearance(); resetServices();

  const { answer, rows, offline } = server(options);
  const realFetch = window.fetch, RealEventSource = window.EventSource;
  window.fetch = async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const url = request?.url ?? String(input), path = studioPath(url);
    if (!path) return realFetch(input, init);
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    return answer(path, new URL(url, location.href).searchParams, (init?.method ?? request?.method ?? 'GET').toUpperCase(), body);
  };
  // The live stream: one snapshot, then quiet.
  window.EventSource = class extends EventTarget {
    constructor(url: string | URL, init?: EventSourceInit) {
      super();
      if (!studioPath(String(url))) return new RealEventSource(url, init) as never;
      setTimeout(() => this.dispatchEvent(offline ? new Event('error') : new MessageEvent('snapshot', { data: JSON.stringify({ connected: true, states: rows }) })));
    }
    close() { /* nothing is open */ }
  } as unknown as typeof EventSource;
  return () => { window.fetch = realFetch; window.EventSource = RealEventSource; };
}
