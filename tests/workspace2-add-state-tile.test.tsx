// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import overviewFixture from '../contract/corpus/reject/pending-overview-tile-face.json';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { endOf, insertMade } from '../src/workspace2/add/insert';
import AddPicker, { type AddChoice } from '../src/workspace2/add/AddPicker';
import { WorkspaceDataProvider } from '../src/workspace2/pickers/WorkspaceData';
import { compositionErrors } from '../src/composition-editor';
import { sourceChoices } from '../src/workspace2/add/sources';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { authoredLightTile } from '../src/shared/composition/light-tile-edit';
import { authoredOverviewTile } from '../src/shared/composition/overview-tile-edit';
import type { CompositionNode } from '../src/shared/composition/schema';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { Project } from './support/workspace2-surfaces';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../src/api', () => ({ apiUrl: (path: string) => path, request }));

afterEach(cleanup);
beforeEach(() => {
  request.mockReset(); window.localStorage.clear();
  // jsdom lays nothing out; the virtual list needs a viewport to draw rows in.
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 320 });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 360 });
});

it('converts an Overview without losing authored copy and offers only the matching Light model for Power', () => {
  const document = structuredClone(overviewFixture.document) as unknown as CompositionDocument;
  const node = document.pages[0].components[0];
  if (node.type !== 'state-tile' || !node.props.overviewFace || !node.binding.sourceId) throw Error('Missing the Overview fixture');
  const { action, ...face } = node.props.overviewFace;
  const legacy = { id: node.id, title: node.title, layout: node.layout, type: 'room-overview-tile' as const,
    action, props: { ...face, sourceId: node.binding.sourceId, words: node.props.words } };
  document.pages[0].components = [legacy];
  let current = document;
  const error = vi.fn();
  render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index?.entries.get(`node:${legacy.id}`);
    if (!entry) throw Error('Expected the Overview');
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={error}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to State Tile' }));
  expect(current.pages[0].components[0]).toEqual(authoredOverviewTile(legacy));
  expect(current.dataSources).toEqual(document.dataSources);
  expect(compositionErrors(current)).toEqual([]);
  expect(screen.getByRole('button', { name: /Opens.*Lights/ })).toBeTruthy();
  const power = screen.getByLabelText('Power Source');
  expect(power).toHaveProperty('value', 'lights');
  expect(screen.queryByRole('option', { name: 'unrelated' })).toBeNull();
  fireEvent.change(power, { target: { value: '' } });
  expect(current.pages[0].components[0]).not.toHaveProperty('props.overviewFace.powerSourceId');
  fireEvent.change(power, { target: { value: 'lights' } });
  expect(current.pages[0].components[0]).toHaveProperty('props.overviewFace.powerSourceId', 'lights');
  fireEvent.click(screen.getByRole('button', { name: /State Words/ }));
  expect(screen.getByLabelText('Count Text')).toHaveProperty('value', '{count} glowing');
  expect(error).not.toHaveBeenCalled();
});

it('previews independent Overview navigation and simulated aggregate Power without touching another source', () => {
  const document = overviewFixture.document as unknown as CompositionDocument;
  const onSurfaceChange = vi.fn(), onOverlayChange = vi.fn();
  const props = { document, mode: 'use' as const, surface: { kind: 'page' as const, id: 'page-home' },
    onSurfaceChange, onSelect: vi.fn(), window: previewWindows[0], bezel: false, overlay: emptyOverlay, onOverlayChange };
  const previewHouse = (group: string) => houseFrom({ states: [
    { entityId: 'light.demo_group', state: group, name: 'Demo group' },
    { entityId: 'light.demo_first', state: 'on', name: 'First light' },
    { entityId: 'light.demo_second', state: 'on', name: 'Second light' },
    { entityId: 'light.demo_other_room', state: 'on', name: 'Other room' },
  ] });
  const { rerender } = render(<Preview2 {...props} house={previewHouse('on')}/>);
  expect(screen.getByText('2 glowing')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Turn Off Demo Room lights' }));
  expect(onOverlayChange.mock.calls[0]?.[0].entities).toEqual({
    'light.demo_group': { state: 'off' }, 'light.demo_first': { state: 'off' }, 'light.demo_second': { state: 'off' },
  });
  expect(onSurfaceChange).not.toHaveBeenCalled();
  rerender(<Preview2 {...props} house={previewHouse('on')} overlay={onOverlayChange.mock.calls[0][0]}/>);
  expect(screen.getByText('Off')).toBeTruthy();
  rerender(<Preview2 {...props} house={previewHouse('unavailable')}/>);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Turn Off Demo Room lights' }).disabled).toBe(true);
  fireEvent.click(screen.getByText('Demo Room'));
  expect(onSurfaceChange).toHaveBeenCalledWith(expect.objectContaining({ kind: 'page', id: 'page-detail' }));
  expect(onOverlayChange).toHaveBeenCalledTimes(1);
});

it('converts a Light Group without resetting its words, swipe or layout, and previews both provider states', () => {
  const document = createCompositionDocument('demo-light');
  document.dataSources = [
    { id: 'light-source', kind: 'model', model: 'home-light@1', inputs: { entityId: { type: 'literal', value: 'light.demo_lamp' } } },
  ];
  const legacy: Extract<CompositionNode, { type: 'light-group-tile' }> = {
    id: 'demo-light-tile', title: 'Demo fixture', type: 'light-group-tile', layout: { span: 2 },
    props: { sourceId: 'light-source', swipe: { axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, commit: 'release' },
      words: { level: '{value} percent', unavailable: 'No answer' } },
  };
  document.pages[0].components = [{ id: 'grid', type: 'tile-grid', title: 'Lights', layout: { span: 1 },
    props: { minimum: 'tile@1', maxColumns: 2, spacing: { type: 'token', name: 'm' }, equalRowHeights: false, shortRow: 'share', fold: 'page' },
    children: [legacy] }];
  let current = document;
  const error = vi.fn();
  const inspector = render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index?.entries.get(`node:${legacy.id}`);
    if (!entry) throw Error('Expected the light tile');
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={error}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to State Tile' }));
  expect(current.pages[0].components[0]).toMatchObject({ children: [authoredLightTile(legacy)] });
  expect(current.dataSources).toEqual(document.dataSources);
  expect(compositionErrors(current)).toEqual([]);
  expect(screen.getByRole('button', { name: /Face from/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Swipe to Adjust.*Brightness/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /State Words/ }));
  expect(screen.getByLabelText('Level Text')).toHaveProperty('value', '{value} percent');
  expect(screen.queryByLabelText('Count Text')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Icon/ })).toBeNull();
  expect(error).not.toHaveBeenCalled();
  inspector.unmount();

  const props = { document: current, mode: 'use' as const, surface: { kind: 'page' as const, id: document.pages[0].id },
    onSurfaceChange: vi.fn(), onSelect: vi.fn(), window: previewWindows[0], bezel: false, overlay: emptyOverlay, onOverlayChange: vi.fn() };
  const previewHouse = (state: string) => houseFrom({ states: [
    { entityId: 'light.demo_lamp', state, name: 'Demo lamp', brightness: 102 },
  ] });
  const { rerender } = render(<Preview2 {...props} house={previewHouse('on')}/>);
  expect(screen.getByText('40 percent')).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Turn Off Demo fixture' }).disabled).toBe(false);
  rerender(<Preview2 {...props} house={previewHouse('unavailable')}/>);
  expect(screen.getByText('No answer')).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Turn On Demo fixture' }).disabled).toBe(true);
});
const home = homeDomains.document as unknown as CompositionDocument;
const house = { states: new Map([
  ['lock.demo_front', { entityId: 'lock.demo_front', name: 'Front door', state: 'locked' }],
  ['binary_sensor.demo_motion', { entityId: 'binary_sensor.demo_motion', name: 'Motion', state: 'off' }],
  ['humidifier.demo_device', { entityId: 'humidifier.demo_device', name: 'Mist', state: 'off' }],
  ['light.demo_entity_307', { entityId: 'light.demo_entity_307', name: 'Demo lamp', state: 'off' }],
]) } as never;

/** The picker, drawn against a house, with the choices it reports. */
function mount() {
  const chosen: AddChoice[] = [];
  render(<WorkspaceDataProvider document={home} house={house}>
    <AddPicker document={home} destination={endOf(home, 'page:page-home')!} onChoose={choice => chosen.push(choice)} onClose={() => {}}/></WorkspaceDataProvider>);
  return chosen;
}
const toEntities = async () => {
  fireEvent.click(window.document.querySelector('[data-type="tile"]')!);
  fireEvent.click(await screen.findByText('Show a Device’s State'));
};

describe('Add picker: Show a Device’s State', () => {
  it('starts an Overview from a Home Status source without implicitly adding Power or navigation', async () => {
    const chosen = mount();
    fireEvent.click(window.document.querySelector('[data-type="tile"]')!);
    fireEvent.click(await screen.findByText('Show a Status Overview'));
    const model = screen.getAllByRole('button', { name: /Home status · lights/ })[0];
    expect(screen.queryByRole('button', { name: /Demo lamp|Mist|Front door/ })).toBeNull();
    fireEvent.click(model);
    const [{ made }] = chosen;
    expect(made.node).toMatchObject({ type: 'state-tile', binding: { projection: 'status-overview@1' } });
    expect(made.node).not.toHaveProperty('props.overviewFace.powerSourceId');
    expect(made.node).not.toHaveProperty('props.overviewFace.action');
    expect(made.sources).toEqual([]);
    expect(compositionErrors(insertMade(home, endOf(home, 'page:page-home')!, made).document)).toEqual([]);
  });
  it('sits in "What should this tile do?" with its sentence, and is found by searching for a lock', () => {
    mount();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tiles and entities' }), { target: { value: 'sensor' } });
    expect(window.document.querySelector('[data-type="tile"]')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tiles and entities' }), { target: { value: 'zzz' } });
    expect(window.document.querySelector('[data-type="tile"]')).toBeNull();
  });

  it('picks an entity of a styled domain and adds the tile with its built-in style', async () => {
    const chosen = mount();
    await toEntities();
    expect(await screen.findByText('Choose an entity for the State tile.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('option', { name: /Front door/ }));
    expect(chosen).toHaveLength(1);
    expect(chosen[0].made.node).toMatchObject({ binding: { entityId: 'lock.demo_front', builtIn: 'lock' } });
  });

  it('says no style fits a sensor with no device class, and makes one from the entity’s states', async () => {
    request.mockResolvedValue({ entityId: 'binary_sensor.demo_motion', states: [{ state: 'on' }, { state: 'off' }], history: ['on', 'off', 'detected'], openEnded: false });
    const chosen = mount();
    await toEntities();
    fireEvent.click(await screen.findByRole('option', { name: /Motion/ }));
    expect(await screen.findByText('No style fits this entity yet.')).toBeTruthy();
    expect(chosen).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'New Style From This Entity…' })); });
    await waitFor(() => expect(chosen).toHaveLength(1));
    expect(request).toHaveBeenCalledWith('/native/api/ha/entity-states?entityId=binary_sensor.demo_motion');
    expect(chosen[0].made.stateStyles?.[0].name).toBe('Motion states');
    expect(chosen[0].made.node).toMatchObject({ binding: { styleId: expect.any(String) } });
  });

  it('adds a passive room face and its entity source together, without requiring a state style', async () => {
    const chosen = mount();
    fireEvent.click(window.document.querySelector('[data-type="tile"]')!);
    fireEvent.click(await screen.findByText('Show a Room Face'));
    fireEvent.click(await screen.findByRole('option', { name: /Mist/ }));
    expect(chosen).toHaveLength(1);
    const { made } = chosen[0];
    expect(made.node).toMatchObject({ type: 'state-tile', title: 'Mist',
      binding: { projection: 'room-state@1', sourceId: made.sources[0].id }, props: { roomFace: { showState: true } } });
    expect(made.node).not.toHaveProperty('props.roomFace.power');
    expect(made.stateStyles).toBeUndefined();
    expect(insertMade(home, endOf(home, 'page:page-home')!, made).document.dataSources).toContainEqual(made.sources[0]);
  });

  it('adds a Light Level tile only from an existing typed Light source', async () => {
    const chosen = mount();
    fireEvent.click(window.document.querySelector('[data-type="tile"]')!);
    fireEvent.click(await screen.findByText('Adjust a Light'));
    expect(screen.queryByRole('button', { name: /Mist|Front door/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Demo lamp/ }));
    const [{ made }] = chosen;
    expect(made.node).toMatchObject({ type: 'state-tile', title: 'Demo lamp', binding: {
      sourceId: 'hc-light-light-demo-entity-307', projection: 'light-level@1',
    }, props: {} });
    expect(made.sources).toEqual([]);
    expect(made.node).not.toHaveProperty('icon');
    const added = insertMade(home, endOf(home, 'page:page-home')!, made).document;
    expect(compositionErrors(added)).toEqual([]);
    const i = added.pages.findIndex(page => page.id === 'page-home');
    const j = added.pages[i].components.findIndex(node => node.id === made.node.id);
    const { acceptsEntity, models } = sourceChoices(added, ['pages', i, 'components', j]);
    expect(acceptsEntity).toBe(false);
    expect(models.map(source => source.id)).toEqual(home.dataSources.filter(source => source.kind === 'model' && source.model === 'home-light@1').map(source => source.id));
  });
});
