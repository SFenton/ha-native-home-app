import { useEffect, useMemo, useRef, useState } from 'react';
import type { CompositionDocument } from '../shared/composition/schema';
import { demoHouse } from './demo-house';
import { asksStory } from './fixtures/asks-story';
import { deviceHouse } from './fixtures/device-house';
import { fakePicture } from './fixtures/fake-picture';
import { fidcamlistsStory } from './fixtures/fidcamlists-story';
import { fidtilesStory } from './fixtures/fidtiles-story';
import { fidpanelsStory } from './fixtures/fidpanels-story';
import { tilecontractStory } from './fixtures/tilecontract-story';
import { simfixStory } from './fixtures/simfix-story';
import { pictureSurfaceStory, mapctlStory, mapctlScenarios, floorplanImage, type MapctlScenario } from './fixtures/picture-surface-story';
import { wgchartStory } from './fixtures/wgchart-story';
import { wgstyleStory } from './fixtures/wgstyle-story';
import { wgflowRecords, wgflowStory } from './fixtures/wgflow-story';
import { wgchartflowStory } from './fixtures/wgchartflow-story';
import { wgdialStory } from './fixtures/wgdial-story';
import { demoDocument } from './fixtures/gcprev-story';
import { formflowStory, formflowStorySamples } from './fixtures/formflow-story';
import { followStory } from './fixtures/follow-story';
import { w04Records, w04Services, w04Story, w04Transport } from './fixtures/w04-story';
import { w08Records, w08Story } from './fixtures/w08-story';
import { w26Story } from './fixtures/w26-story';
import type { SelectionKey } from './model';
import Preview2, { previewWindows, type PreviewSurface } from './Preview2';
import { useAppearance } from '../workspace2/appearance';
import { emptyOverlay, houseFrom, type Overlay } from './projections';
import { WorkspaceDataProvider } from '../workspace2/pickers/WorkspaceData';
import { createCompositionDocument } from '../shared/composition/workspace';
import { cameraViewer } from '../shared/composition/templates/camera-viewer';
import { cameraTile } from '../shared/composition/templates/camera-tile';
import type { UseRecords } from './flow-records';

const w12Records: UseRecords = (_id, inputs) => {
  const request = inputs.request;
  return { state: 'ready', records: request.type === 'none' && request.value.type === 'literal' && Array.isArray(request.value.value) ? request.value.value : [] };
};

import { robotCard, robotSheet } from '../shared/composition/templates';
import { installTemplate, templateRef } from '../shared/composition/templates/install';

/**
 * A story page for the 2.0 preview, mounted only in development at `/?preview2=1` until the workspace shell hosts it. It
 * loads the `home-domains` fixture (`fixture=devices` loads `device-controls` over its own house; any other `fixture=<name>` loads that
 * document of the contract corpus, for the node types the home fixture lacks) and offers the mode, the surface and the bezel as query parameters:
 * `?preview2=1&mode=use&surface=page:page-home&bezel=0&select=node:hc-chip-0`; `window=<name>` picks a device window by its name (`Duo open, sideways`). `ink=muted` draws the grey tile ink of an app that predates `sh.tile-ink-default@1` and `ink=primary` the primary ink; absent, the shipped default in `tile-ink-gate.ts` draws primary ink.
 */
const floorplanPicture = async (id: string) => (id === 'image.demo_floorplan' || id === 'image.example_robot') ? Uint8Array.from(atob(floorplanImage.split(',')[1]), char => char.charCodeAt(0)).buffer : undefined;

export default function Harness() {
  const query = useMemo(() => new URLSearchParams(location.search), []);
  const studioAppearance = useAppearance();
  const [document, setDocument] = useState<CompositionDocument>();
  const [mode, setMode] = useState<'edit' | 'use'>(query.get('mode') === 'use' ? 'use' : 'edit');
  const [selection, setSelection] = useState<SelectionKey | undefined>((query.get('select') ?? undefined) as SelectionKey | undefined);
  const [overlay, setOverlay] = useState<Overlay>(() => query.get('fixture') === 'camera-viewer' ? { ...emptyOverlay, streams: { 'viewer~stream': { pipAvailable: true } } } : emptyOverlay);
  const [log, setLog] = useState<string[]>([]);
  const uploads = useRef(new Map<string, number>());
  const first = query.get('surface')?.split(':');
  const [surface, setSurface] = useState<PreviewSurface | undefined>(first ? { kind: first[0] as 'page' | 'modal', id: first.slice(1).join(':') } : undefined);
  const devices = query.get('fixture') === 'devices';
  const asks = useMemo(() => query.get('fixture') === 'asks' ? asksStory(query.get('plain') === '1') : undefined, [query]);
  const simfix = useMemo(() => query.get('fixture') === 'simfix' ? simfixStory() : undefined, [query]);
  const fidtiles = useMemo(() => query.get('fixture') === 'fidtiles' ? fidtilesStory() : query.get('fixture') === 'tilecontract' ? tilecontractStory() : undefined, [query]);
  const [mapctlBase, setMapctlBase] = useState<CompositionDocument>();
  useEffect(() => { if (['mapctl', 'picture-surface'].includes(query.get('fixture') ?? '') || query.get('fixture') === 'fidcamlists') void import('./fixtures/home-domains.json').then(module => setMapctlBase(module.default.document as unknown as CompositionDocument)); }, [query]);
  const mapctl = useMemo(() => mapctlBase && ['mapctl', 'picture-surface'].includes(query.get('fixture') ?? '') ? (query.get('fixture') === 'mapctl' ? mapctlStory : pictureSurfaceStory)(mapctlBase, mapctlScenarios.find(item => item === query.get('scenario')) as MapctlScenario | undefined) : undefined, [query, mapctlBase]);
  const fidcamlists = useMemo(() => query.get('fixture') === 'fidcamlists' && mapctlBase ? fidcamlistsStory(mapctlBase) : undefined, [query, mapctlBase]);
  const fidpanels = useMemo(() => query.get('fixture') === 'fidpanels' ? fidpanelsStory() : undefined, [query]);
  const wgstyle = useMemo(() => query.get('fixture') === 'wgstyle' ? wgstyleStory() : undefined, [query]);
  const wgflow = useMemo(() => query.get('fixture') === 'wgflow' ? wgflowStory() : undefined, [query]);
  const wgchartflow = useMemo(() => query.get('fixture') === 'wgchartflow' ? wgchartflowStory() : undefined, [query]);
  const wgchart = useMemo(() => query.get('fixture') === 'wgchart' ? wgchartStory() : undefined, [query]);
  const wgdial = useMemo(() => query.get('fixture') === 'wgdial' ? wgdialStory() : undefined, [query]);
  const formflow = useMemo(() => query.get('fixture') === 'formflow' ? formflowStory() : undefined, [query]);
  const follow = useMemo(() => query.get('fixture') === 'follow' ? followStory() : undefined, [query]);
  const w04 = useMemo(() => query.get('fixture') === 'w04' ? w04Story() : undefined, [query]);
  const w08 = useMemo(() => query.get('fixture') === 'w08' ? w08Story() : undefined, [query]);
  const w12 = query.get('fixture') === 'w12';
  const w26 = useMemo(() => query.get('fixture') === 'w26' ? w26Story(query.get('scene') ?? 'weather', query.get('status') !== '0') : undefined, [query]);
  const w04Request = useMemo(() => w04 ? w04Transport() : undefined, [w04]);
  useEffect(() => {
    if (w26) { setDocument(w26.document); return; }
    if (w12) {
      void import('./fixtures/w12-evidence.json').then(module => {
        const next = structuredClone(module.default) as unknown as CompositionDocument;
        const badge = query.get('badge');
        if (badge) for (const group of next.navigation.chrome.groups) for (const item of group.items) if (item.type === 'shell-header' && item.profile) {
          item.profile.badge = badge === 'none' ? { type: 'none' } : { type: 'value', value: { type: 'literal', value: '9+' }, spoken: { type: 'literal', value: '12 items need attention' } };
        }
        setDocument(next);
      });
      return;
    }
    if (w08) { setDocument(w08.document); return; }
    if (query.get('fixture') === 'robot-template') {
      const initial = createCompositionDocument('robot-template');
      const installed = installTemplate(initial, robotCard, robotCard.sample.entityId);
      const sheet = installTemplate(installed.document, robotSheet, robotCard.sample.entityId);
      const ref = templateRef(robotCard, 'robot-card', installed.installed, { entityId: robotCard.sample.entityId, name: 'Robot' });
      const modal = { ...initial.pages[0], id: 'robot-sheet', title: 'Robot', toolbar: { type: 'replace' as const, groups: [] }, presentation: { type: 'sheet' as const, width: 'page' as const, height: { type: 'full' as const }, appearance: 'dark' as const, placement: 'canonical-sheet@1' as const, grabber: 'canonical' as const, navigation: 'local-stack@1' as const, close: { type: 'close' as const, visibility: 'root-only' as const, placement: 'trailing' as const, rail: 'keep-horizontal-when-allowed' as const, guard: { type: 'none' as const } } }, components: [templateRef(robotSheet, 'sheet', sheet.installed, { entityId: robotCard.sample.entityId, name: 'Robot' })] };
      const { navigation: _navigation, ...sheetModal } = modal;
      setDocument({ ...sheet.document, pages: [{ ...initial.pages[0], components: [ref] }], modals: [sheetModal as never] }); return;
    }
    if (query.get('fixture') === 'camera-viewer') {
      const next = createCompositionDocument('camera-viewer');
      next.componentLibrary = [cameraViewer.entry];
      next.pages[0].components = [{ id: 'viewer', type: 'component-ref', componentId: 'camera-viewer', layout: { span: 1 }, args: { camera: 'camera.example_feed', name: 'Camera' } }];
      setDocument(next); return;
    }
    if (query.get('fixture') === 'camera-tile') {
      const next = createCompositionDocument('camera-tile');
      next.componentLibrary = [cameraTile.entry];
      next.pages[0].components = [{ id: 'tile', type: 'component-ref', componentId: 'camera-tile', layout: { span: 1 }, args: { camera: 'camera.example_feed', name: 'Camera' } }];
      setDocument(next); return;
    }
    if (w04) { setDocument(w04.document); return; }
    if (follow) { setDocument(follow.document); return; }
    if (asks) { setDocument(asks.document); return; }
    if (simfix) { setDocument(simfix.document); return; }
    if (fidtiles) { setDocument(fidtiles.document); return; }
    if (mapctl) { setDocument(mapctl.document); setOverlay({ ...emptyOverlay, local: { selected: { type: 'list', value: ['room-1', 'room-2', 'room-3'] }, zones: { type: 'list', value: [{ rect: [.34, .59, .56, .78], frameId: '' }] } } }); return; }
    if (query.get('fixture') === 'fidcamlists') { if (fidcamlists) setDocument(fidcamlists.document); return; }
    if (wgstyle) { setDocument(wgstyle.document); return; }
    if (wgdial) { setDocument(wgdial.document); return; }
    if (fidpanels) { setDocument(fidpanels.document); return; }
    if (wgflow) { setDocument(wgflow.document); return; }
    if (wgchart) { setDocument(wgchart.document); return; }
    if (wgchartflow) { setDocument(wgchartflow.document); return; }
    if (query.get('fixture') === 'gcprev') { setDocument(demoDocument()); return; }
    if (query.get('fixture') === 'formflow') { if (formflow) setDocument(formflow.document); return; }
    const name = query.get('fixture');
    const corpus = import.meta.glob('../../contract/corpus/accept/*.json', { import: 'default' });
    const file = `../../contract/corpus/accept/${name}.json`;
    const load = devices ? import('./fixtures/device-controls.json').then(module => module.default)
      : name && corpus[file] ? corpus[file]() : import('./fixtures/home-domains.json').then(module => module.default);
    void Promise.resolve(load).then(module => {
      const next = structuredClone((module as { document: CompositionDocument }).document);
      if (query.get('color') === 'all') for (const node of next.pages[2]?.components ?? []) if (node.type === 'bound-control' && node.props.kind === 'color-picker' && node.props.color) {
        const rgb = node.props.color.channels[0];
        node.props.color.channels = [{ ...rgb, mode: 'hs', value: { type: 'source', sourceId: 'source-entity', path: ['attributes', 'hs_color'] } }, { mode: 'kelvin', value: { type: 'literal', value: 4000 }, range: { min: 2000, max: 6500, step: 100 }, action: rgb.action }];
        node.props.color.presets = node.props.color.presets?.map(preset => ({ ...preset, mode: 'hs', value: [35, 75] }));
      }
      setDocument(next);
    });
  }, [query, devices, asks, simfix, fidtiles, mapctl, wgstyle, fidpanels, fidcamlists, wgflow, wgchart, wgchartflow, wgdial, formflow, follow, w04, w08, w12, w26]);
  const house = useMemo(() => {
    if (w12) {
      const state = query.get('state');
      const unavailable = state === 'unavailable', mixed = state === 'mixed';
      return houseFrom({ states: [
        { entityId: 'light.demo_a', name: 'First Light', state: unavailable ? 'unavailable' : 'on', brightness: 180 },
        { entityId: 'light.demo_b', name: 'Second Light', state: unavailable ? 'unavailable' : mixed ? 'off' : 'on', brightness: 180 },
        { entityId: 'sensor.demo_temperature', name: 'Temperature', state: unavailable ? 'unavailable' : '21.5', attributes: { unit_of_measurement: '°C' } },
      ], currentUser: { id: 'viewer', name: 'Demo Viewer', isOwner: false, isAdmin: false } });
    }
    if (query.get('fixture') === 'robot-template') return houseFrom({ states: [{ entityId: robotCard.sample.entityId, name: 'Robot', state: 'docked', attributes: { fan_speed_list: ['quiet', 'max'], fan_speed: 'max' } }, { entityId: 'image.example_robot', name: 'Floorplan', state: 'ready' }] });
    const base = document ? w26 ? w26.house : w08 ? w08.house : w04 ? w04.house : follow ? follow.house : formflow ? formflow.house : wgdial ? wgdial.house : wgchartflow ? wgchartflow.house : wgchart ? wgchart.house : wgflow ? wgflow.house : fidcamlists ? fidcamlists.house : wgstyle ? wgstyle.house : fidpanels ? fidpanels.house : mapctl ? mapctl.house : simfix ? simfix.house : fidtiles ? fidtiles.house : asks ? asks.house : devices ? deviceHouse() : demoHouse(document) : undefined;
    if (!base || !document || query.get('schedule') !== 'grouped') return base;
    const node = document.pages[2]?.components.find(node => node.type === 'schedule-editor');
    if (node?.type !== 'schedule-editor' || !node.props.json) return base;
    const source = document.dataSources.find(source => source.id === node.props.json!.value.sourceId);
    if (source?.kind !== 'ha-entity' || source.entityId.type !== 'literal' || typeof source.entityId.value !== 'string') return base;
    const id = source.entityId.value, states = new Map(base.states);
    states.set(id, { entityId: id, name: 'Schedule', state: 'on', attributes: { schedule: { version: 1, entries: [{ id: 'morning', label: 'Morning', days: ['monday', 'tuesday'], time: '07:00' }, { id: 'later', label: 'Later', days: ['monday'], time: '09:00' }] } } });
    return { ...base, states };
  }, [document, devices, asks, simfix, fidtiles, mapctl, wgstyle, fidpanels, fidcamlists, wgflow, wgchart, wgchartflow, wgdial, formflow, follow, w04, w08, w12, w26, query]);
  if (!document || !house) return <p>Loading the fixture…</p>;
  const shown = surface ?? { kind: 'page' as const, id: document.navigation.initialPageId };
  const bezel = query.get('bezel') !== '0';
  return <div style={{ display: 'grid', gridTemplateColumns: query.get('panel') === '0' ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 280px', height: '100vh', background: '#e9eaee', font: '13px system-ui' }}>
    <div style={{ minWidth: 0, minHeight: 0, ['--studio-selection' as string]: '#03a9f4' }} data-testid="preview2-host" data-capture={query.get('capture') === '1' ? '' : undefined}><WorkspaceDataProvider document={document} house={house} flowRequest={w04Request} flowServices={w04 ? w04Services : undefined}><Preview2 document={document} mode={mode} surface={shown} onSurfaceChange={setSurface}
      selection={selection} onSelect={setSelection} window={previewWindows.find(item => item.name === query.get('window')) ?? previewWindows[0]} bezel={bezel} textScale={query.has('scale') ? Number(query.get('scale')) : undefined} appearance={query.get('appearance') === 'light' ? 'light' : studioAppearance === 'follow' ? undefined : studioAppearance} ink={query.get('ink') === 'primary' ? 'primary' : query.get('ink') === 'muted' ? 'muted' : undefined} house={house} overlay={overlay} onOverlayChange={setOverlay} formFlowSamples={formflow ? formflowStorySamples : undefined} mapPicture={query.get('picture') === 'fake' ? fakePicture : undefined} entityPicture={mapctl || query.get('fixture') === 'robot-template' ? floorplanPicture : query.get('picture') === 'fake' ? fakePicture : undefined} staticPicture={query.get('picture') === 'fake' ? fakePicture : undefined} streamPhase={query.get('phase') ?? undefined}
      formFlowHttp={query.get('upload') === 'fail-once' ? async op => { const name = op.upload?.filename ?? ''; const count = (uploads.current.get(name) ?? 0) + 1; uploads.current.set(name, count); if (name === 'mock.png' && count === 1) throw new Error('simulated upload failure'); return { id: name }; } : undefined}
      deviceDelay={Number(query.get('delay') ?? 0)} deviceEcho={query.has('echo') ? { mode: query.get('echoMode') === 'ramp' ? 'ramp' : 'delay', delayMs: Number(query.get('echo')) } : undefined} onSimulatedCall={summary => setLog(old => [...old, summary])} records={w12 || fidcamlists ? w12Records : w26?.records ? w26.records : w08 ? w08Records : w04 ? w04Records : wgflow || wgchartflow ? wgflowRecords : undefined}/></WorkspaceDataProvider></div>
    {query.get('panel') !== '0' && <aside style={{ padding: 12, overflow: 'auto' }}>
      <button onClick={() => setMode(mode === 'edit' ? 'use' : 'edit')}>Mode: {mode}</button>
      <p data-testid="surface">{shown.kind}:{shown.id}</p><p data-testid="selection">{selection ?? 'none'}</p>
      <ol data-testid="log">{log.map((line, i) => <li key={i}>{line}</li>)}</ol>
    </aside>}
  </div>;
}
