// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { demoHouse } from '../src/preview2/demo-house';
import { buildDocumentIndex, type SelectionKey } from '../src/preview2/model';
import { drawnTypes } from '../src/preview2/nodes/registry';
import { renderProbe } from '../src/preview2/probe';
import { emptyOverlay, houseFrom, type House, type Overlay } from '../src/preview2/projections';
import Preview2, { previewWindows, type Preview2Props, type PreviewSurface } from '../src/preview2/Preview2';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import deviceControls from '../src/preview2/fixtures/device-controls.json';
import { deviceHouse } from '../src/preview2/fixtures/device-house';
import { compositionChildren } from '../src/shared/composition/schema';
import { cameraTile } from '../src/shared/composition/templates/camera-tile';
import { cameraViewer } from '../src/shared/composition/templates/camera-viewer';
import { GlyphByName, hasGlyph } from '../src/preview2/nodes/shared';

afterEach(() => { cleanup(); renderProbe.onNode = undefined; });

const corpus = path.resolve(__dirname, '../contract/corpus/accept');
const corpusDocuments = readdirSync(corpus).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(path.join(corpus, name), 'utf8')).document as CompositionDocument);
const home = homeDomains.document as unknown as CompositionDocument;

function walk(document: CompositionDocument, visit: (node: CompositionNode) => void) {
  const each = (node: CompositionNode) => { visit(node); compositionChildren(node).forEach(each); };
  [...document.pages, ...document.modals].forEach(surface => surface.components.forEach(each));
}
/** The first node of `type` anywhere in the corpus or the home fixture, with the document it lives in. */
function find(type: string): { document: CompositionDocument; node: CompositionNode } | undefined {
  for (const document of [home, ...corpusDocuments]) {
    let node: CompositionNode | undefined;
    walk(document, candidate => { if (!node && candidate.type === type) node = candidate; });
    if (node) return { document, node };
  }
}
/** A one-page document holding `components`, with the sources and local state of `from`. */
function pageOf(from: CompositionDocument, components: CompositionNode[], extra: Partial<CompositionDocument> = {}): CompositionDocument {
  const base = from.pages[0];
  return { ...from, navigation: { ...from.navigation, tabs: [], initialPageId: base.id, initialTabId: null }, pages: [{ ...base, toolbar: { type: 'inherit' }, components }], modals: [], ...extra };
}
function props(document: CompositionDocument, over: Partial<Preview2Props> = {}): Preview2Props {
  return {
    document, mode: 'edit', surface: { kind: 'page', id: document.pages[0].id }, onSurfaceChange: vi.fn(), onSelect: vi.fn(), window: previewWindows[0], bezel: false,
    house: demoHouse(document), overlay: emptyOverlay, onOverlayChange: vi.fn(), ...over,
  };
}
const mount = (document: CompositionDocument, over: Partial<Preview2Props> = {}) => { const p = props(document, over); return { ...render(<Preview2 {...p}/>), props: p }; };
const nodeEl = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-sel="node:${id}"]`)!;

/** The shell's job in a test: it keeps the selection and the surface and passes them back down. */
function Shell({ document, mode = 'edit', start, house, onCall }: { document: CompositionDocument; mode?: 'edit' | 'use'; start?: PreviewSurface; house?: House; onCall?: (summary: string) => void }) {
  const [selection, setSelection] = useState<SelectionKey>();
  const [surface, setSurface] = useState<PreviewSurface>(start ?? { kind: 'page', id: document.pages[0].id });
  const [overlay, setOverlay] = useState<Overlay>(emptyOverlay);
  return <>
    <output data-testid="selection">{selection ?? 'none'}</output><output data-testid="surface">{surface.kind}:{surface.id}</output><output data-testid="overlay">{JSON.stringify(overlay.entities)}</output>
    <Preview2 document={document} mode={mode} surface={surface} onSurfaceChange={setSurface} selection={selection} onSelect={setSelection} window={previewWindows[0]} bezel={false}
      house={house ?? demoHouse(document)} overlay={overlay} onOverlayChange={setOverlay} onSimulatedCall={onCall}/>
  </>;
}

const phaseOne = ['tile-grid', 'section', 'status-rail', 'room-section', 'paged-row', 'local-tabs', 'text', 'info-box', 'status-pill', 'row', 'settings-link', 'primary-button',
  'navigation-tile', 'state-tile', 'inline-alert', 'status-chip', 'room-overview-tile', 'room-card', 'room-chip', 'bound-control', 'local-control'] as const;

/** The device controls, drawn from `fixtures/device-controls.json` (see `preview2-devices.test.tsx`). */
const deviceTypes = ['settings-control', 'picture-surface', 'climate-control', 'sprinkler-control', 'remote-control'] as const;

describe('Preview2 node registry', () => {
  it('resolves component-owned stream sources and loads each camera reference picture', async () => {
    let count = 0;
    const create = vi.fn(() => `blob:stream-${++count}`);
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    try {
      const refs: CompositionNode[] = [
        { id: 'tile', type: 'component-ref', componentId: 'camera-tile', layout: { span: 1 }, args: { camera: 'camera.demo_tile_feed', name: 'Tile' } },
        { id: 'viewer', type: 'component-ref', componentId: 'camera-viewer', layout: { span: 1 }, args: { camera: 'camera.demo_viewer_feed', name: 'Viewer' } },
      ];
      const document = pageOf(home, refs, { componentLibrary: [cameraTile.entry, cameraViewer.entry], dataSources: [] });
      const picture = vi.fn(async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer);
      const view = mount(document, { entityPicture: picture });
      await waitFor(() => expect(picture).toHaveBeenCalledTimes(2));
      expect(picture).toHaveBeenCalledWith('camera.demo_tile_feed', expect.anything());
      expect(picture).toHaveBeenCalledWith('camera.demo_viewer_feed', expect.anything());
      await waitFor(() => expect(nodeEl(view.container, 'tile~video').querySelector('img')).not.toBeNull());
      await waitFor(() => expect(nodeEl(view.container, 'viewer~video').querySelector('img')).not.toBeNull());
      expect(nodeEl(view.container, 'tile~video').querySelector('img')?.getAttribute('src')).toMatch(/^blob:stream-/);
      expect(nodeEl(view.container, 'viewer~video').querySelector('img')?.getAttribute('src')).toMatch(/^blob:stream-/);
    } finally { vi.unstubAllGlobals(); }
  });
  it('keeps standalone sheet rows and color pickers on the sheet ground, but restores module cards', () => {
    const preview = readFileSync(path.resolve(__dirname, '../src/preview2/preview2.css'), 'utf8');
    const controls = readFileSync(path.resolve(__dirname, '../src/preview2/controls/controls.css'), 'utf8');
    expect(preview).toContain('.sh-sheet .sh-row { background: transparent; border-radius: 0; }');
    expect(preview).toContain('.sh-sheet .sh-stack-module .sh-row { background: var(--module); border-radius: 22px; }');
    expect(preview).toContain('.sh-sheet .sh-section-module-list .sh-row { background: none; border-radius: 0; }');
    expect(controls).toContain('.sh-sheet .sh-control[data-kind=color-picker]{background:transparent;border-radius:0}');
    expect(controls).toContain('.sh-sheet .sh-stack-module .sh-control[data-kind=color-picker]{background:var(--module);border-radius:22px}');
  });
  it('renders every eyedropper spelling as a pipette SVG rather than the fallback', () => {
    for (const name of ['eyedropper', 'eyedropper.halffull', 'eyedropper.full']) {
      expect(hasGlyph(name)).toBe(true);
      const view = render(<GlyphByName name={name}/>);
      const svg = view.container.querySelector('svg')!;
      expect(svg.getAttribute('data-icon')).toBe(name);
      expect(svg.getAttribute('data-icon-missing')).toBeNull();
      expect(svg.classList.contains('lucide-pipette')).toBe(true);
      view.unmount();
    }
  });
  it('stretches rows and bound controls in vertical stacks without changing horizontal stacks', () => {
    const css = readFileSync(path.resolve(__dirname, '../src/preview2/nodes/parts.css'), 'utf8');
    expect(css).toContain('.sh-stack-body[data-axis=vertical] > .sh-node:is([data-type=state-tile], [data-type=tile-grid], [data-type=row], [data-type=bound-control]) { align-self: stretch; }');
    expect(css).not.toContain('.sh-stack-body[data-axis=horizontal] > .sh-node:is([data-type=row], [data-type=bound-control])');
  });
  it('draws every phase-1 node type from a fixture node, and no placeholder for it', () => {
    expect([...drawnTypes]).toEqual(expect.arrayContaining([...phaseOne, 'account-header', ...deviceTypes]));
    for (const type of phaseOne) {
      const hit = find(type);
      expect(hit, `a fixture node of type ${type}`).toBeDefined();
      const { container } = mount(pageOf(hit!.document, [hit!.node]));
      const frame = nodeEl(container, hit!.node.id);
      expect(frame, type).not.toBeNull();
      expect(frame.getAttribute('data-type')).toBe(type);
      expect(frame.querySelector(':scope > .sh-placeholder'), `${type} is not a placeholder`).toBeNull();
      cleanup();
    }
  });

  it('draws the account header with its fallback name', () => {
    const base = find('text')!.document;
    const node = { id: 'who', title: 'Who', type: 'account-header', layout: { span: 1 }, binding: { sourceId: 'x', projection: 'profile-account@1' },
      props: { fallbackName: 'Sam', loadingText: 'Loading', unavailableText: 'Unavailable' } } as CompositionNode;
    mount(pageOf(base, [node]));
    expect(screen.getByText('Sam')).toBeTruthy();
  });

  it('uses row loading and unavailable text for all slots but keeps literal empty slots hidden', () => {
    const base = find('text')!.document;
    const source = { id: 'row-source', kind: 'ha-entity', entityId: { type: 'literal', value: 'sensor.demo_missing' } } as CompositionDocument['dataSources'][number];
    const read = { type: 'read', from: { type: 'source', sourceId: source.id, path: ['state'] }, as: 'string', missing: 'unavailable' } as const;
    const row = (id: string, operand: unknown) => ({ id, title: id, type: 'row', layout: { span: 1 }, props: { primary: operand, secondary: operand, value: operand, accessory: 'none', loadingText: 'Loading row', unavailableText: 'Unavailable row' } }) as CompositionNode;
    const doc = pageOf(base, [row('row-read', read), row('row-empty', { type: 'literal', value: '' })], { dataSources: [source] });
    const first = mount(doc, { house: {} });
    expect(nodeEl(first.container, 'row-read').querySelector('.sh-row-primary')?.textContent).toBe('Loading row');
    expect(nodeEl(first.container, 'row-read').querySelector('.sh-row-secondary')?.textContent).toBe('Loading row');
    expect(nodeEl(first.container, 'row-read').querySelector('.sh-row-value')?.textContent).toBe('Loading row');
    expect(nodeEl(first.container, 'row-empty').querySelector('.sh-row-secondary')).toBeNull();
    expect(nodeEl(first.container, 'row-empty').querySelector('.sh-row-value')).toBeNull();
    cleanup();
    const second = mount(doc, { house: houseFrom({ states: [] }) });
    expect(nodeEl(second.container, 'row-read').querySelector('.sh-row-primary')?.textContent).toBe('Unavailable row');
    expect(nodeEl(second.container, 'row-read').querySelector('.sh-row-secondary')?.textContent).toBe('Unavailable row');
    expect(nodeEl(second.container, 'row-read').querySelector('.sh-row-value')?.textContent).toBe('Unavailable row');
  });

  it('draws a tile-shaped placeholder with the title, the type and the tag for a type it has no drawing for', () => {
    const hit = find('text')!;
    const future = { ...hit.node, id: 'later', title: 'Later Thing', type: 'future-thing' } as unknown as CompositionNode;
    const { container } = mount(pageOf(hit.document, [future]));
    const placeholder = nodeEl(container, 'later').querySelector('.sh-placeholder') as HTMLElement;
    expect(within(placeholder).getByText('Later Thing')).toBeTruthy();
    expect(within(placeholder).getByText('future-thing')).toBeTruthy();
    expect(within(placeholder).getByText('Not Previewed')).toBeTruthy();
  });

  it('shows the state of a status chip and the title of a tile from the house', () => {
    const hit = find('status-chip')!;
    const { container } = mount(pageOf(hit.document, [hit.node]));
    expect(nodeEl(container, hit.node.id).textContent).not.toBe('');
  });

  it('renders an actionable generic alert and hides it without a message', () => {
    const alert = { id: 'w06-alert', title: 'Alert', type: 'inline-alert', layout: {}, props: {
      severity: 'error', title: { type: 'literal', value: 'Attention' }, message: { type: 'literal', value: 'A generic message' }, actionLabel: 'Run',
    }, action: { type: 'call-service', domain: 'light', service: 'turn_on' } } satisfies CompositionNode;
    const onSimulatedCall = vi.fn();
    const document = pageOf(home, [alert]);
    const view = mount(document, { mode: 'use', onSimulatedCall });
    expect(view.getByRole('alert').textContent).toContain('Attention');
    expect(view.getByRole('alert').getAttribute('data-severity')).toBe('error');
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    expect(onSimulatedCall).toHaveBeenCalledWith('Light: turn on');
    cleanup();
    const hidden = { ...alert, props: { ...alert.props, message: { type: 'literal' as const, value: '' } } };
    expect(mount(pageOf(home, [hidden])).queryByRole('alert')).toBeNull();
  });

  it('uses the same filled severity symbols on both surfaces and preserves an authored icon', () => {
    const severities = ['info', 'warning', 'error'] as const;
    const nodes = severities.map(severity => ({ id: severity, title: severity, type: 'inline-alert', layout: {}, props: {
      severity, message: { type: 'literal', value: severity },
    } } satisfies CompositionNode));
    const document = pageOf(home, nodes, { modals: [{ ...home.modals[0], id: 'alert-sheet', components: nodes }] });
    for (const surface of ['page', 'sheet'] as const) {
      const view = mount(document, { surface: surface === 'page' ? { kind: 'page', id: document.pages[0].id } : { kind: 'modal', id: 'alert-sheet' } });
      for (const severity of severities) {
        const alert = view.container.querySelector(`[data-severity="${severity}"]`)!;
        expect(alert.getAttribute('data-surface')).toBe(surface === 'page' ? 'wallpaper' : 'sheet');
        const glyph = alert.querySelector('.sh-inline-alert-symbol svg')!;
        expect(glyph.querySelector('[fill="currentColor"]')).not.toBeNull();
        expect(glyph.querySelector('[stroke="var(--sh-alert-cutout, #fff)"]')).not.toBeNull();
      }
      cleanup();
    }
    const custom = { ...nodes[0], icon: { type: 'sf-symbol', name: 'circle', rendering: 'canonical', unavailable: 'fallback' } } satisfies CompositionNode;
    const view = mount(pageOf(home, [custom]));
    expect(view.container.querySelector('.sh-inline-alert-glyph [data-icon="circle"]')).not.toBeNull();
  });

  it('shows a state-tile entity picture after load and restores its icon on failure', () => {
    const node = { id: 'w06-art', title: 'Front', type: 'state-tile', layout: {}, icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      binding: { entityId: 'lock.demo_front', styleId: 'lock' }, props: { artwork: { type: 'entity-picture', sourceId: 'w06-camera', placement: 'icon' } } } satisfies CompositionNode;
    const document = pageOf(home, [node], { dataSources: [...home.dataSources, { id: 'w06-camera', kind: 'ha-entity', entityId: { type: 'literal', value: 'camera.demo' } }] });
    const house = { states: new Map([['lock.demo_front', { entityId: 'lock.demo_front', name: 'Front', state: 'locked' }],
      ['camera.demo', { entityId: 'camera.demo', name: 'Camera', state: 'idle', attributes: { entity_picture: '/camera.png' } }]]) };
    const view = mount(document, { house });
    const root = nodeEl(view.container, node.id);
    expect(root.querySelector('.sh-tile-artwork-preload')?.getAttribute('src')).toBe('/camera.png');
    expect(root.querySelector('.sh-tile-glyph')).not.toBeNull();
    fireEvent.load(root.querySelector('.sh-tile-artwork-preload')!);
    const badge = root.querySelector('.sh-tile-artwork-badge');
    expect(badge?.querySelector('img')?.getAttribute('src')).toBe('/camera.png');
    fireEvent.error(badge!.querySelector('img')!);
    expect(root.querySelector('.sh-tile-artwork-badge')).toBeNull();
    expect(root.querySelector('.sh-tile-glyph')).not.toBeNull();
  });

  it('never uses raw entity_picture while an authenticated artwork provider is pending or returns null', async () => {
    const node = { id: 'w10-art', title: 'Front', type: 'state-tile', layout: {}, icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      binding: { entityId: 'lock.demo_front', styleId: 'lock' }, props: { artwork: { type: 'entity-picture', sourceId: 'w10-camera', placement: 'icon' } } } satisfies CompositionNode;
    const document = pageOf(home, [node], { dataSources: [...home.dataSources, { id: 'w10-camera', kind: 'ha-entity', entityId: { type: 'literal', value: 'camera.demo' } }] });
    const house = { states: new Map([['lock.demo_front', { entityId: 'lock.demo_front', name: 'Front', state: 'locked' }],
      ['camera.demo', { entityId: 'camera.demo', name: 'Camera', state: 'idle', attributes: { entity_picture: '/private-camera.png' } }]]) };
    let resolve!: (value: ArrayBuffer | undefined) => void;
    const provider = vi.fn(() => new Promise<ArrayBuffer | undefined>(done => { resolve = done; }));
    const view = mount(document, { house, entityPicture: provider });
    const root = nodeEl(view.container, node.id);
    expect(provider).toHaveBeenCalledWith('camera.demo', expect.anything());
    expect(root.querySelector('img')).toBeNull();
    await act(async () => { resolve(undefined); });
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('.sh-tile-glyph')).not.toBeNull();
    view.unmount();
    const empty = mount(document, { house, entityPicture: vi.fn(async () => undefined) });
    expect(nodeEl(empty.container, node.id).querySelector('img')).toBeNull();
  });
});

describe('Preview2 selection', () => {
  const chips = () => { const hit = find('status-chip')!; return { document: home, id: hit.node.id }; };

  it('a click in Edit selects the data-sel key and does not run the node', () => {
    const { document, id } = chips();
    const { container, props: p } = mount(document, { surface: { kind: 'page', id: 'page-home' } });
    fireEvent.click(nodeEl(container, id));
    expect(p.onSelect).toHaveBeenCalledWith(`node:${id}`);
    expect(p.onSurfaceChange).not.toHaveBeenCalled();
  });

  it('a click on the page title or the wallpaper selects the page; a header button selects its chrome item', () => {
    const { container, props: p } = mount(home, { surface: { kind: 'page', id: 'page-home' } });
    fireEvent.click(container.querySelector('.sh-large-title')!);
    expect(p.onSelect).toHaveBeenLastCalledWith('page:page-home');
    fireEvent.click(container.querySelector('.sh-wall')!);
    expect(p.onSelect).toHaveBeenLastCalledWith('page:page-home');
    fireEvent.click(screen.getByRole('button', { name: 'Sections' }));
    expect(p.onSelect).toHaveBeenLastCalledWith('chrome-item:fixture-menu');
  });

  it('a tab tap in Edit selects the tab and opens its page', () => {
    const { props: p } = mount(home, { surface: { kind: 'page', id: 'page-home' } });
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Tabs' })).getByRole('button', { name: 'Security' }));
    expect(p.onSelect).toHaveBeenCalledWith('tab:hc-tab-security');
    expect(p.onSurfaceChange).toHaveBeenCalledWith({ kind: 'page', id: 'page-security' });
  });

  it('draws the ring and an empty handle slot on the selected node only', () => {
    const { id } = chips();
    const { container } = render(<Shell document={home} start={{ kind: 'page', id: 'page-home' }}/>);
    fireEvent.click(nodeEl(container, id));
    const frame = nodeEl(container, id);
    expect(frame.hasAttribute('data-selected')).toBe(true);
    const slot = frame.querySelector('.sh-handle-slot');
    expect(slot).not.toBeNull();
    expect(slot!.childNodes).toHaveLength(0);
    expect(container.querySelectorAll('[data-selected]')).toHaveLength(1);
    expect(container.querySelectorAll('.sh-handle-slot')).toHaveLength(1);
  });

  it('Esc selects the parent, then the page, then nothing', () => {
    const { id } = chips();
    const { container } = render(<Shell document={home} start={{ kind: 'page', id: 'page-home' }}/>);
    fireEvent.click(nodeEl(container, id));
    const selection = () => screen.getByTestId('selection').textContent;
    const esc = () => fireEvent.keyDown(container.querySelector('.sh-layer')!, { key: 'Escape' });
    expect(selection()).toBe(`node:${id}`);
    esc(); expect(selection()).toBe('node:hc-status-rail');
    esc(); expect(selection()).toBe('page:page-home');
    esc(); expect(selection()).toBe('none');
  });

  it('Use does not select and draws no ring', () => {
    const { id } = chips();
    const { container, props: p } = mount(home, { mode: 'use', surface: { kind: 'page', id: 'page-home' }, selection: `node:${id}` });
    fireEvent.click(nodeEl(container, id));
    expect(p.onSelect).not.toHaveBeenCalled();
    expect(container.querySelector('[data-selected]')).toBeNull();
  });

  it('shows the local tab that holds the selection', () => {
    const index = buildDocumentIndex(home);
    const tabs = [...index.entries.values()].find(entry => entry.node?.type === 'local-tabs')!;
    const node = tabs.node as Extract<CompositionNode, { type: 'local-tabs' }>;
    const last = node.tabs.at(-1)!;
    const inner = last.children[0];
    const page = index.get(`node:${inner.id}`)!.surface!.replace(/^[a-z]+:/, '');
    const { container } = mount(home, { surface: { kind: tabs.surface!.startsWith('modal:') ? 'modal' : 'page', id: page }, selection: `node:${inner.id}` });
    expect(container.querySelector(`[data-sel="node:${tabs.id}"] [data-tab="${last.id}"]`)).not.toBeNull();
    expect(nodeEl(container, inner.id).hasAttribute('data-selected')).toBe(true);
  });

  it('scrolls the reveal target above a narrow sheet', () => {
    const scrollTo = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollTo', { configurable: true, writable: true, value: scrollTo });
    const { id } = chips();
    mount(home, { surface: { kind: 'page', id: 'page-home' }, revealKey: `node:${id}`, bottomInset: 320 });
    expect(scrollTo).toHaveBeenCalled();
    expect(scrollTo.mock.calls[0][0].top).toBeGreaterThan(0);
    // @ts-expect-error restore the jsdom default of no Element.scrollTo
    delete Element.prototype.scrollTo;
  });
});

describe('Preview2 rules', () => {
  const rule = (entityId: string) => ({ type: 'state' as const, sourceId: 'lamp', path: ['state'], in: ['on'] });
  function ruled() {
    const hit = find('navigation-tile')!;
    const node = { ...hit.node, id: 'ruled', title: 'Kitchen lamp', visibleWhen: rule('light.demo_kitchen'), whenUnknown: 'hide' } as CompositionNode;
    const lamp = { id: 'lamp', kind: 'ha-entity', entityId: { type: 'literal', value: 'light.demo_kitchen' } } as CompositionDocument['dataSources'][number];
    const document = pageOf(hit.document, [node], { dataSources: [...hit.document.dataSources, lamp] });
    const house = (state: string) => houseFrom({ states: [{ entityId: 'light.demo_kitchen', name: 'Kitchen', state }] });
    return { document, house };
  }

  it('draws a node hidden by its rule at 45% with a dashed edge and the tag in Edit', () => {
    const { document, house } = ruled();
    const { container } = mount(document, { house: house('off') });
    const frame = nodeEl(container, 'ruled');
    expect(frame.hasAttribute('data-hidden')).toBe(true);
    expect(within(frame).getByText('Hidden by Rule')).toBeTruthy();
  });

  it('hides it in Use, and shows it once the rule holds', () => {
    const { document, house } = ruled();
    const hidden = mount(document, { mode: 'use', house: house('off') });
    expect(nodeEl(hidden.container, 'ruled')).toBeNull();
    cleanup();
    const shown = mount(document, { mode: 'use', house: house('on') });
    expect(nodeEl(shown.container, 'ruled')).not.toBeNull();
    expect(nodeEl(shown.container, 'ruled').hasAttribute('data-hidden')).toBe(false);
  });

  it('applies whenUnknown while the house is loading', () => {
    const { document } = ruled();
    const { container } = mount(document, { mode: 'use', house: undefined });
    expect(nodeEl(container, 'ruled')).toBeNull();
  });
});

describe('Preview2 Use actions', () => {
  const light = { entityId: 'light.demo_kitchen', name: 'Kitchen', state: 'off' };
  function button() {
    const hit = find('primary-button')!;
    const node = { ...hit.node, id: 'go', title: 'Lights on', action: { type: 'call-service', domain: 'light', service: 'turn_on', target: { entity_id: { type: 'literal', value: 'light.demo_kitchen' } } } } as CompositionNode;
    return pageOf(hit.document, [node]);
  }

  it('resolves a call-service into the overlay and a simulated line, never a service', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onOverlayChange = vi.fn(), onSimulatedCall = vi.fn();
    mount(button(), { mode: 'use', house: houseFrom({ states: [light] }), onOverlayChange, onSimulatedCall });
    fireEvent.click(screen.getByRole('button', { name: 'Lights on' }));
    expect(onOverlayChange).toHaveBeenCalledWith({ entities: { 'light.demo_kitchen': { state: 'on' } }, local: {} });
    expect(onSimulatedCall).toHaveBeenCalledWith('Kitchen: turn on');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does nothing in Edit', () => {
    const onOverlayChange = vi.fn(), onSimulatedCall = vi.fn();
    mount(button(), { mode: 'edit', house: houseFrom({ states: [light] }), onOverlayChange, onSimulatedCall });
    fireEvent.click(screen.getByRole('button', { name: 'Lights on' }));
    expect(onOverlayChange).not.toHaveBeenCalled();
    expect(onSimulatedCall).not.toHaveBeenCalled();
  });

  it('runs a bound toggle through its on and off actions and shows the new state', () => {
    const hit = find('bound-control')!;
    const document = pageOf(hit.document, [{
      id: 'toggle', title: 'Kitchen', type: 'bound-control', layout: { span: 1 }, props: { kind: 'toggle', isOn: { type: 'state', sourceId: 'lamp', path: ['state'], in: ['on'] }, unavailableText: 'Unavailable' },
      onAction: { type: 'call-service', domain: 'light', service: 'turn_on', target: { entity_id: { type: 'literal', value: 'light.demo_kitchen' } } },
      offAction: { type: 'call-service', domain: 'light', service: 'turn_off', target: { entity_id: { type: 'literal', value: 'light.demo_kitchen' } } },
    } as CompositionNode], { dataSources: [{ id: 'lamp', kind: 'ha-entity', entityId: { type: 'literal', value: 'light.demo_kitchen' } }] });
    const calls: string[] = [];
    render(<Shell document={document} mode="use" house={houseFrom({ states: [light] })} onCall={line => calls.push(line)}/>);
    const toggle = screen.getByRole('switch', { name: 'Kitchen' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(calls).toEqual(['Kitchen: turn on']);
    expect(screen.getByRole('switch', { name: 'Kitchen' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('switch', { name: 'Kitchen' }));
    expect(calls).toEqual(['Kitchen: turn on', 'Kitchen: turn off']);
  });

  it('shows only the choices of the current mode, marks each from its own rule, and sends one call per option', () => {
    const document: CompositionDocument = JSON.parse(readFileSync(path.join(corpus, 'grammar-bound-choice-visible-when.json'), 'utf8')).document;
    const house = (mode: string) => houseFrom({ states: [
      { entityId: 'select.demo_mode', state: mode, name: 'Mode' }, { entityId: 'select.demo_program', state: 'Quiet', name: 'Program' },
      { entityId: 'fan.demo_bath_fan', state: 'on', name: 'Fan', percentage: 33 },
    ] });
    const calls: string[] = [];
    const shell = (mode: string) => <Shell document={document} mode="use" start={{ kind: 'page', id: document.pages[2].id }} house={house(mode)} onCall={line => calls.push(line)}/>;
    const { rerender } = render(shell('Manual'));
    const checked = (group: string) => within(screen.getByRole('radiogroup', { name: group })).getAllByRole('radio').filter(item => item.getAttribute('aria-checked') === 'true').map(item => item.textContent);
    const choose = (group: string, name: string) => fireEvent.click(within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name }));
    expect([checked('mode'), checked('speed')]).toEqual([['Manual'], ['low']]);
    expect(screen.queryByRole('radiogroup', { name: 'program' })).toBeNull();
    choose('speed', 'high');
    expect(checked('speed')).toEqual(['high']);
    choose('mode', 'Auto');
    expect(calls).toHaveLength(2);
    // The preview does not play `select_option` back; the house does.
    rerender(shell('Auto'));
    expect([checked('mode'), checked('program')]).toEqual([['Auto'], ['Quiet']]);
    expect(screen.queryByRole('radiogroup', { name: 'speed' })).toBeNull();
  });

  it('writes a set-local control into the overlay and shows it', () => {
    const document = corpusDocuments.find(item => item.localState?.some(field => field.type === 'boolean'))!;
    const field = document.localState?.find(item => item.type === 'boolean');
    expect(field).toBeDefined();
    const node = { id: 'flag', title: 'Flag', type: 'local-control', layout: { span: 1 }, props: { stateId: field!.id, kind: 'toggle', placeholder: '' } } as CompositionNode;
    const onOverlayChange = vi.fn();
    mount(pageOf(document, [node]), { mode: 'use', onOverlayChange });
    fireEvent.click(screen.getByRole('switch', { name: 'Flag' }));
    expect(onOverlayChange).toHaveBeenCalledWith({ entities: {}, local: { [field!.id]: { type: 'boolean', value: !(field as { initial: boolean }).initial } } });
  });

  it('navigates in Use: a tile pushes its page, back returns, a sheet opens and closes, and the surface is reported', () => {
    render(<Shell document={home} mode="use" start={{ kind: 'page', id: 'page-home' }}/>);
    const surface = () => screen.getByTestId('surface').textContent;
    expect(surface()).toBe('page:page-home');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Tabs' })).getByRole('button', { name: 'Security' }));
    expect(surface()).toBe('page:page-security');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Tabs' })).getByRole('button', { name: 'Home' }));
    expect(surface()).toBe('page:page-home');
    const chip = document_chip();
    fireEvent.click(chip);
    expect(surface()).toBe('modal:hc-overview-lights');
    expect(screen.getByRole('dialog', { name: 'Lights' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(surface()).toBe('page:page-home');
  });

  function document_chip() {
    const chip = screen.getAllByRole('button').find(item => item.closest('[data-sel="node:hc-chip-0"]'));
    return chip!;
  }
});

describe('Preview2 same-frame edits', () => {
  beforeEach(() => {
    // A wall-clock tick is a separate context update, not a document edit.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-18T20:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('re-renders the edited node and not its siblings', () => {
    const hit = find('navigation-tile')!;
    const tile = (id: string) => ({ ...hit.node, id, title: id }) as CompositionNode;
    const [a, b, c] = [tile('a'), tile('b'), tile('c')];
    const before = pageOf(hit.document, [a, b, c]);
    const seen: string[] = [];
    renderProbe.onNode = id => seen.push(id);
    const p = props(before);
    const { rerender } = render(<Preview2 {...p}/>);
    expect(seen.sort()).toEqual(['a', 'b', 'c']);
    seen.length = 0;
    const edited = { ...b, title: 'Renamed' } as CompositionNode;
    const after = { ...before, pages: [{ ...before.pages[0], components: [a, edited, c] }, ...before.pages.slice(1)] };
    rerender(<Preview2 {...p} document={after}/>);
    expect(seen).toEqual(['b']);
    expect(screen.getByText('Renamed')).toBeTruthy();
  });
});

describe('Preview2 over the home fixture', () => {
  it('renders every page and every sheet in Edit and Use without throwing', () => {
    const surfaces: PreviewSurface[] = [...home.pages.map(page => ({ kind: 'page' as const, id: page.id })), ...home.modals.map(modal => ({ kind: 'modal' as const, id: modal.id }))];
    for (const surface of surfaces) {
      for (const mode of ['edit', 'use'] as const) {
        const { container, unmount } = render(<Preview2 {...props(home, { mode, surface })}/>);
        expect(container.querySelector(surface.kind === 'page' ? '.sh-page[data-current]' : '.sh-sheet'), `${mode} ${surface.kind} ${surface.id}`).not.toBeNull();
        for (const type of deviceTypes) expect(container.querySelector(`[data-type=${type}] .sh-placeholder`), `${mode} ${surface.id}: ${type} is drawn`).toBeNull();
        unmount();
      }
    }
  });

  it('never falls back to the placeholder for the six device types on any page of the device fixture', () => {
    const devices = deviceControls.document as unknown as CompositionDocument;
    for (const page of devices.pages) {
      for (const mode of ['edit', 'use'] as const) {
        const { container, unmount } = render(<Preview2 {...props(devices, { mode, surface: { kind: 'page', id: page.id }, house: deviceHouse() })}/>);
        expect(container.querySelector('.sh-page[data-current]'), `${mode} ${page.id}`).not.toBeNull();
        expect(container.querySelectorAll('.sh-placeholder'), `${mode} ${page.id} has no placeholder`).toHaveLength(0);
        unmount();
      }
    }
  });

  it('draws the page title, the header buttons from chrome and the tab bar from navigation tabs', () => {
    const { container } = mount(home, { surface: { kind: 'page', id: 'page-security' } });
    expect(container.querySelector('.sh-page[data-current] .sh-large-title')!.textContent).toBe('Security');
    expect(screen.getByRole('button', { name: 'Sections' })).toBeTruthy();
    const tabs = within(screen.getByRole('navigation', { name: 'Tabs' })).getAllByRole('button');
    expect(tabs.map(tab => tab.textContent)).toEqual(['Home', 'Security', 'Climate']);
    expect(tabs[1].getAttribute('aria-current')).toBe('page');
  });

  it('draws a presented sheet over its presenting page, and a sheet nothing presents over an empty base', () => {
    const over = mount(home, { surface: { kind: 'modal', id: 'hc-overview-lights' } });
    expect(over.container.querySelector('.sh-page[data-page="page-home"]')).not.toBeNull();
    expect(over.container.querySelector('.sh-screen')!.hasAttribute('data-covered')).toBe(true);
    cleanup();
    const orphan = { ...home, pages: home.pages.map(page => ({ ...page, components: [] })) };
    const empty = mount(orphan, { surface: { kind: 'modal', id: 'hc-overview-lights' } });
    expect(empty.container.querySelector('.sh-page')).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('shows a fitted sheet and a full sheet by their height attribute', () => {
    const fitted = structuredClone(home);
    fitted.modals[0].presentation.height = { type: 'fitted', follows: 'root', firstOpen: 'canonical@1' };
    const { container } = mount(fitted, { surface: { kind: 'modal', id: fitted.modals[0].id } });
    expect(container.querySelector('.sh-sheet')!.getAttribute('data-height')).toBe('fitted');
  });
});

describe('Preview2 linked components', () => {
  const linked = () => {
    const hit = find('navigation-tile')!;
    const body = { ...hit.node, id: 'body', title: 'Body Tile' } as CompositionNode;
    const ref = (id: string, componentId = 'c1') => ({ id, type: 'component-ref', componentId, layout: { span: 1 } }) as unknown as CompositionNode;
    return pageOf(hit.document, [ref('one'), ref('two'), ref('lost', 'gone')], { componentLibrary: [{ id: 'c1', name: 'Body', node: body }] });
  };

  it('draws a reference like its body, in each place, with the badge on the root and data-linked', () => {
    const { container } = mount(linked());
    expect(nodeEl(container, 'one').hasAttribute('data-linked')).toBe(true);
    expect(nodeEl(container, 'two').hasAttribute('data-linked')).toBe(true);
    expect(container.querySelectorAll('.sh-link-badge')).toHaveLength(2);
    expect(within(nodeEl(container, 'one')).getByText('Body Tile')).toBeTruthy();
  });

  it('in Edit the badge is a labelled button that opens the template and leaves the place unselected', () => {
    const open = vi.fn();
    const { container, props: p } = mount(linked(), { onOpenTemplate: open });
    const badge = nodeEl(container, 'one').querySelector('button.sh-link-badge') as HTMLButtonElement;
    expect(badge.getAttribute('aria-label')).toBe('Edit template Body');
    expect(badge.hasAttribute('data-passthrough')).toBe(true);
    fireEvent.click(badge);
    expect(open).toHaveBeenCalledWith('c1');
    expect(p.onSelect).not.toHaveBeenCalled();
  });

  it('in Use there is no badge at all', () => {
    const { container } = mount(linked(), { mode: 'use', onOpenTemplate: vi.fn() });
    expect(container.querySelectorAll('.sh-link-badge')).toHaveLength(0);
    expect(nodeEl(container, 'one').hasAttribute('data-linked')).toBe(true);
  });

  it('without a way to open the template the badge is a plain mark, hidden from VoiceOver', () => {
    const { container } = mount(linked());
    const badge = nodeEl(container, 'one').querySelector('.sh-link-badge')!;
    expect(badge.tagName).toBe('SPAN');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws a missing component as a placeholder and no badge', () => {
    const { container } = mount(linked());
    expect(nodeEl(container, 'lost')).toBeTruthy();
    expect(nodeEl(container, 'lost').querySelector('.sh-link-badge')).toBeNull();
  });

  it('a change to one place\'s width re-renders that place alone', () => {
    const before = linked();
    const seen: string[] = [];
    renderProbe.onNode = id => seen.push(id);
    const p = props(before);
    const { rerender } = render(<Preview2 {...p}/>);
    seen.length = 0;
    const components = before.pages[0].components.map(node => node.id === 'two' ? { ...node, layout: { span: 2 } } as CompositionNode : node);
    rerender(<Preview2 {...p} document={{ ...before, pages: [{ ...before.pages[0], components }, ...before.pages.slice(1)] }}/>);
    expect(seen.filter(id => id.startsWith('one'))).toEqual([]);
  });
});
