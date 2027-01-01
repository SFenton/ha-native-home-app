// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { endOf, insertMade } from '../src/workspace2/add/insert';
import AddPicker, { type AddChoice } from '../src/workspace2/add/AddPicker';
import { WorkspaceDataProvider } from '../src/workspace2/pickers/WorkspaceData';
import { compositionErrors } from '../src/composition-editor';
import { sourceChoices } from '../src/workspace2/add/sources';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { installTemplate, lightTile, templateRef } from '../src/shared/composition/templates';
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

it('previews a generic Light Tile and its provider states without a legacy node', () => {
  const result = installTemplate(createCompositionDocument('demo-light'), lightTile);
  const document = result.document;
  const legacy = templateRef(lightTile, 'demo-light-tile', result.installed, { entityId: 'light.demo_lamp', name: 'Demo fixture' });
  document.pages[0].components = [{ id: 'grid', type: 'tile-grid', title: 'Lights', layout: { span: 1 },
    props: { minimum: 'tile@1', maxColumns: 2, spacing: { type: 'token', name: 'm' }, equalRowHeights: false, shortRow: 'share', fold: 'page' },
    children: [legacy] }];
  let current = document;
  const error = vi.fn();
  const inspector = render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index?.entries.get(`node:${legacy.id}`);
    if (!entry) throw Error('Expected the light tile');
    return <PropertiesPanel ws={{ ...ws, linked: { session: undefined } as never, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={error}/>;
  }}</Project.Live>);
  expect(current.pages[0].components[0]).toMatchObject({ children: [legacy] });
  expect(compositionErrors(current)).toEqual([]);
  expect(screen.getByRole('button', { name: /Light Tile/ })).toBeTruthy();
  expect(error).not.toHaveBeenCalled();
  inspector.unmount();

  const props = { document: current, mode: 'use' as const, surface: { kind: 'page' as const, id: document.pages[0].id },
    onSurfaceChange: vi.fn(), onSelect: vi.fn(), window: previewWindows[0], bezel: false, overlay: emptyOverlay, onOverlayChange: vi.fn() };
  const previewHouse = (state: string) => houseFrom({ states: [
    { entityId: 'light.demo_lamp', state, name: 'Demo lamp', brightness: 102 },
  ] });
  const { rerender } = render(<Preview2 {...props} house={previewHouse('on')}/>);
  expect(screen.getAllByText('On').length).toBeGreaterThan(0);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Turn Off' }).disabled).toBe(false);
  rerender(<Preview2 {...props} house={previewHouse('unavailable')}/>);
  expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: 'Turn On' })).toBeNull();
});
const home = homeDomains.document as unknown as CompositionDocument;
const house = { states: new Map([
  ['lock.demo_front', { entityId: 'lock.demo_front', name: 'Front door', state: 'locked' }],
  ['binary_sensor.demo_motion', { entityId: 'binary_sensor.demo_motion', name: 'Motion', state: 'off' }],
  ['siren.demo_device', { entityId: 'siren.demo_device', name: 'Siren', state: 'off' }],
  ['light.demo_entity_307', { entityId: 'light.demo_entity_307', name: 'Demo lamp', state: 'off' }],
]) } as never;

/** The picker, drawn against a house, with the choices it reports. */
function mount() {
  const chosen: AddChoice[] = [];
  render(<WorkspaceDataProvider document={home} house={house}>
    <AddPicker document={home} destination={endOf(home, 'page:page-home')!} onChoose={choice => chosen.push(choice)} onClose={() => {}} onError={vi.fn()}/></WorkspaceDataProvider>);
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
    expect(screen.queryByRole('button', { name: /Demo lamp|Siren|Front door/ })).toBeNull();
    fireEvent.click(model);
    const [{ made }] = chosen;
    expect(made.node).toMatchObject({ type: 'room-overview-tile', props: { sourceId: expect.any(String) } });
    expect(made.node).not.toHaveProperty('props.powerSourceId');
    expect(made.node).not.toHaveProperty('action');
    expect(made.sources).toEqual([]);
    expect(compositionErrors(insertMade(home, endOf(home, 'page:page-home')!, made).document)).toEqual([]);
  });
  it('sits in "What should this tile do?" with its sentence, and is found by searching for a lock', () => {
    mount();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tiles, templates and entities' }), { target: { value: 'sensor' } });
    expect(window.document.querySelector('[data-type="tile"]')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tiles, templates and entities' }), { target: { value: 'zzz' } });
    expect(window.document.querySelector('[data-type="tile"]')).toBeNull();
  });

  it('picks an entity of a styled domain and adds the tile with its built-in style', async () => {
    const chosen = mount();
    await toEntities();
    expect(await screen.findByText('Choose an entity for the State tile.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('option', { name: /Front door/ }));
    expect(chosen).toHaveLength(1);
    expect(chosen[0].made.node).toMatchObject({ binding: { entityId: 'lock.demo_front', styleId: 'lock' } });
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

  it('does not offer the retired room-face projection', async () => {
    mount();
    fireEvent.click(window.document.querySelector('[data-type="tile"]')!);
    expect(screen.queryByText('Show a Room Face')).toBeNull();
  });

  it('adds a generic Light Tile as a reusable component', async () => {
    const chosen = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Templates' }));
    fireEvent.click(await screen.findByText('Light Tile'));
    fireEvent.click(screen.getByRole('option', { name: /Demo lamp/ }));
    const [{ made }] = chosen;
    expect(made.node).toMatchObject({ type: 'component-ref', componentId: 'tpl-light-tile', args: { entity: 'light.demo_entity_307' } });
    expect(made.sources).toEqual([]);
    const added = insertMade(home, endOf(home, 'page:page-home')!, made).document;
    expect(compositionErrors(added)).toEqual([]);
    const i = added.pages.findIndex(page => page.id === 'page-home');
    const j = added.pages[i].components.findIndex(node => node.id === made.node.id);
    expect(sourceChoices(added, ['pages', i, 'components', j])).toBeDefined();
  });
});
