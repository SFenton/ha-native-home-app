// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import CompositionFields from '../src/CompositionFields';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { componentLocations, compositionEditorSchema, fieldVariants, moveCompositionNode, resolveField, valueAt, type EditorPath, type SchemaField, nodeDefinition } from '../src/composition-editor';
import { compileCompositionDocument, legacyManifest } from '../src/shared/composition/compiler';
import { authoredRoomTile } from '../src/shared/composition/room-tile-edit';
import { authoredRoomSection } from '../src/shared/composition/room-section-edit';
import { authoredNavigationGrid, navigationItemsGridCapability } from '../src/shared/composition/navigation-grid';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { Json } from '../src/shared/types';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { bindEntity, sourceChoices } from '../src/workspace2/add/sources';
import { Project } from './support/workspace2-surfaces';
import { canHold, endOf } from '../src/workspace2/add/insert';
import { moveTargets } from '../src/workspace2/nodeActions';

afterEach(cleanup);

function fixture(): CompositionDocument {
  const document = createCompositionDocument('demo-rooms'), pageId = document.pages[0].id, icon = document.pages[0].icon;
  document.dataSources = [
    { id: 'source-state', kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_room' } },
    { id: 'source-visible', kind: 'ha-entity', entityId: { type: 'literal', value: 'input_boolean.demo_visible' } },
    { id: 'source-power', kind: 'model', model: 'power-toggle@1', inputs: { entityId: { type: 'literal', value: 'switch.demo_room' } } },
    { id: 'source-rooms', kind: 'model', model: 'room-navigation@1', ranking: 'visits-descending-configured-ties@1',
      visitScriptEntityId: { type: 'literal', value: 'script.demo_visit' }, items: [
        { id: 'room-a', title: 'Demo A', icon, fill: { type: 'solid-rgb', red: 20, green: 60, blue: 100 },
          counterEntityId: { type: 'literal', value: 'counter.demo_a' }, visitKey: 'demo-a',
          visibility: { sourceId: 'source-visible', states: ['on'] }, bodyHint: 'Opens Demo A',
          action: { type: 'dismiss-then-push', destination: { type: 'push', pageId, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' } } },
      ] },
  ];
  const card: Extract<CompositionNode, { type: 'room-card' }> = {
    id: 'demo-card', title: 'Demo device', type: 'room-card', layout: { span: 1 }, icon,
    binding: { sourceId: 'source-state', projection: 'room-state@1' },
    props: { kind: 'power', showState: true, subtitleSourceIds: [], activeStates: ['on'], disabledStates: ['locked'],
      stateLabels: [{ state: 'on', label: 'Running' }], visibility: { sourceId: 'source-visible', states: ['on'] },
      action: { type: 'push', pageId, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' },
      power: { type: 'domain', sourceId: 'source-power', intent: 'power.toggle', feedback: 'policy',
        confirmation: { type: 'policy' }, icon: { type: 'sf-symbol', name: 'bolt.fill', rendering: 'canonical', unavailable: 'fallback' } } },
  };
  document.pages[0].components = [
    { id: 'demo-section', title: 'Devices', type: 'room-section', layout: { span: 1 },
      props: { arrangement: 'lead-row', leadJoinsAtRegularWidth: false }, children: [card,
        { ...card, id: 'demo-chip', type: 'room-chip', props: {
          kind: 'occupancy', showState: true, subtitleSourceIds: [], activeStates: [], disabledStates: [], stateLabels: [],
        } }] },
    { id: 'demo-navigation', title: 'Rooms', type: 'room-navigation-grid', layout: { span: 1 },
      binding: { sourceId: 'source-rooms', projection: 'room-navigation@1' }, props: {} },
  ];
  return document;
}

function form(document: CompositionDocument, schema: SchemaField, path: EditorPath) {
  let current = document;
  const fields = () => <CompositionFields schema={schema} value={valueAt(current, path) as Json}
    document={current} path={path} label="Configured room"
    onChange={next => { current = next; rendered.rerender(fields()); }}
    onError={message => { throw Error(message); }}/>;
  const rendered = render(fields());
  return () => current;
}

it('compiles exact room capability closure, targets, labels, separate body/disc and dismissal intent', () => {
  const { document, capabilities } = compileCompositionDocument(fixture());
  expect(legacyManifest(capabilities)).toEqual([
    'sh.actions.navigation@1', 'sh.backdrop@1', 'sh.bindings@1', 'sh.chrome@1', 'sh.composition@1',
    'sh.grid@1', 'sh.page@1', 'sh.power-toggle@1', 'sh.room-card@1', 'sh.room-chip@1',
    'sh.room-navigation@1', 'sh.room-power-icon@1', 'sh.room-section@1', 'sh.room-visibility@1',
    'sh.shell@1', 'sh.symbols@1', 'sh.tiles@1',
  ]);
  expect(document.dataSources[3]).toMatchObject({ model: 'room-navigation@1', ranking: 'visits-descending-configured-ties@1',
    items: [{ visitKey: 'demo-a', action: { type: 'dismiss-then-push' } }] });
  const section = document.pages[0].components[0];
  if (section.type !== 'room-section') throw Error('Expected room section');
  expect(section.children[0]).toMatchObject({ props: { power: { icon: { name: 'bolt.fill' } } } });
  expect(componentLocations(document).map(item => item.node.id)).toEqual(['demo-section', 'demo-card', 'demo-chip', 'demo-navigation']);
});

it('keeps an iconless room Power action inside the original capability closure', () => {
  const document = fixture();
  const section = document.pages[0].components[0];
  if (section.type !== 'room-section' || section.children[0].type !== 'room-card') throw Error('Expected room card');
  delete section.children[0].props.power?.icon;
  expect(compileCompositionDocument(document).capabilities).not.toContain('sh.room-power-icon@1');
});

it('converts the room navigation grid and lets a generic grid choose its collection without editing route data', () => {
  const document = fixture(), legacy = document.pages[0].components[1];
  if (legacy.type !== 'room-navigation-grid') throw Error('Expected a room navigation grid');
  const onError = vi.fn();
  let current = document;
  render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index!.entries.get(`node:${legacy.id}`)!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={onError}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to Tile Grid' }));
  expect(current.pages[0].components[1]).toEqual(authoredNavigationGrid(legacy));
  const key = `node:${legacy.id}` as const;
  expect(endOf(current, key)).toBeUndefined();
  expect(canHold(current, key, 'navigation-tile')).toBe(false);
  expect(moveTargets(current, 'demo-card').some(target => target.parent.id === legacy.id)).toBe(false);
  expect(screen.queryByRole('option', { name: /source-power/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('Fill Grid From'), { target: { value: '' } });
  expect(current.pages[0].components[1]).not.toHaveProperty('binding');
  fireEvent.change(screen.getByLabelText('Fill Grid From'), { target: { value: 'source-rooms' } });
  expect(current.pages[0].components[1]).toEqual(authoredNavigationGrid(legacy));
  expect(current.dataSources).toEqual(document.dataSources);
  expect(onError).not.toHaveBeenCalled();
  expect(compileCompositionDocument(current).capabilities).toEqual([
    ...compileCompositionDocument(document).capabilities, 'sh.grid-dynamic-type@1', navigationItemsGridCapability,
  ].sort());
});

it('refuses a power source or manually added tiles in a navigation-backed grid', () => {
  const document = fixture(), legacy = document.pages[0].components[1];
  if (legacy.type !== 'room-navigation-grid') throw Error('Expected a room navigation grid');
  const grid = authoredNavigationGrid(legacy);
  document.pages[0].components[1] = { ...grid, binding: { projection: 'navigation-items@1', sourceId: 'source-power' } };
  expect(() => compileCompositionDocument(document)).toThrow(CompositionValidationError);
  document.pages[0].components[1] = { ...grid, children: [document.pages[0].components[0]] };
  expect(() => compileCompositionDocument(document)).toThrow(CompositionValidationError);
});

it('converts a room card from the inspector without retargeting its body or Power action', () => {
  const document = fixture();
  const section = document.pages[0].components[0];
  if (section.type !== 'room-section' || section.children[0].type !== 'room-card') throw new Error('fixture');
  const card = section.children[0];
  const onError = vi.fn();
  let current = document;
  render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index?.entries.get(`node:${card.id}`);
    if (!entry) throw new Error('Expected room tile in the index');
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={onError}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to State Tile' }));
  const projected = current.pages[0].components[0];
  if (projected.type !== 'room-section') throw new Error('fixture changed unexpectedly');
  expect(projected.children[0]).toEqual(authoredRoomTile(card));
  expect(projected.children[1]).toEqual(section.children[1]);
  expect(current.dataSources).toEqual(document.dataSources);
  expect(screen.getByRole('button', { name: /Face from/ })).toBeTruthy();
  expect(screen.getByLabelText('Room appearance')).toBeTruthy();
  expect(screen.getByText('Words by state')).toBeTruthy();
  expect(screen.getByText('Subtitle from')).toBeTruthy();
  expect(screen.getByText('Opens')).toBeTruthy();
  expect(screen.getByText('Power')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Convert to State Tile' })).toBeNull();
  expect(onError).not.toHaveBeenCalled();
  expect(compileCompositionDocument(current).capabilities).toEqual(
    [...compileCompositionDocument(document).capabilities.filter(id => id !== 'sh.room-card@1'), 'sh.room-tile-face@1'].sort(),
  );
  const tile = projected.children[0];
  if (tile.type !== 'state-tile') throw new Error('conversion did not commit');
  const path = ['pages', 0, 'components', 0, 'children', 0];
  expect(sourceChoices(current, path)).toEqual({ acceptsEntity: true, models: [] });
  const rebound = bindEntity(current, path, 'sensor.demo_replacement');
  expect(valueAt(rebound, path)).toMatchObject({ binding: { projection: 'room-state@1' },
    props: { roomFace: { power: card.props.power, action: card.props.action } } });
  expect(rebound.dataSources).toEqual([...current.dataSources, expect.objectContaining({
    kind: 'ha-entity', entityId: { type: 'literal', value: 'sensor.demo_replacement' },
  })]);
  tile.binding.sourceId = 'source-power';
  expect(() => compileCompositionDocument(current)).toThrow(CompositionValidationError);
});

it('converts a two-column room section into editable layout without changing its tile actions', () => {
  const document = fixture();
  const legacy = document.pages[0].components[0];
  if (legacy.type !== 'room-section') throw Error('Expected a room section');
  legacy.props.arrangement = 'two-column-fill';
  const error = vi.fn();
  let current = document;
  const inspector = render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index?.entries.get(`node:${legacy.id}`);
    if (!entry) throw Error('Expected the room section');
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={error}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to Section and Tile Grid' }));
  const section = current.pages[0].components[0];
  if (section.type !== 'section' || section.children[0].type !== 'tile-grid') throw Error('Expected a Section and Tile Grid');
  const [grid] = section.children;
  expect(section).toMatchObject({ id: legacy.id, title: legacy.title, layout: legacy.layout, props: { header: 'Devices', style: 'plain' } });
  expect(grid.children).toEqual(legacy.children);
  expect(grid.props).toMatchObject({ maxColumns: 2, minimum: 'tile-dynamic-type@1', equalRowHeights: true, shortRow: 'share', fold: 'page' });
  expect(current.dataSources).toEqual(document.dataSources);
  expect(compileCompositionDocument(current).capabilities).not.toContain('sh.room-section@1');
  expect(error).not.toHaveBeenCalled();
  inspector.unmount();
  render(<Preview2 document={current} mode="use" surface={{ kind: 'page', id: document.pages[0].id }}
    onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false} overlay={emptyOverlay} onOverlayChange={vi.fn()}
    house={houseFrom({ states: [{ entityId: 'switch.demo_room', name: 'Device', state: 'on' },
      { entityId: 'input_boolean.demo_visible', name: 'Visibility', state: 'on' }] })}/>);
  const region = screen.getByRole('region', { name: 'Devices' });
  expect(within(region).getByRole('heading', { name: 'Devices' })).toBeTruthy();
  expect(within(region).getByRole('button', { name: 'Turn Off Demo device' })).toBeTruthy();
});

it('does not substitute ordinary layout for a lead row or a provider-gated section', () => {
  const legacy = fixture().pages[0].components[0];
  if (legacy.type !== 'room-section') throw Error('Expected a room section');
  expect(authoredRoomSection(legacy, 'tiles')).toBeUndefined();
  legacy.props.arrangement = 'grid';
  expect(authoredRoomSection(legacy, 'tiles')?.children[0]).toMatchObject({ props: { maxColumns: 4 } });
  legacy.props.visibility = { sourceId: 'source-visible', states: ['on'] };
  expect(authoredRoomSection(legacy, 'tiles')).toBeUndefined();
});

it('previews authored room words and separate body and Power targets, and honors room visibility', () => {
  const document = fixture();
  const section = document.pages[0].components[0];
  if (section.type !== 'room-section' || section.children[0].type !== 'room-card') throw new Error('fixture');
  const card = section.children[0];
  section.children[0] = authoredRoomTile(card);
  const props = { document, mode: 'use' as const, surface: { kind: 'page' as const, id: document.pages[0].id },
    onSurfaceChange: vi.fn(), onSelect: vi.fn(), window: previewWindows[0], bezel: false, overlay: emptyOverlay, onOverlayChange: vi.fn() };
  const house = (visible: string, state = 'on') => houseFrom({ states: [
    { entityId: 'switch.demo_room', state, name: 'Demo switch' },
    { entityId: 'input_boolean.demo_visible', state: visible, name: 'Room visibility' },
  ] });
  const { rerender } = render(<Preview2 {...props} house={house('on')}/>);
  expect(screen.getByRole('button', { name: 'Demo device Running' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Turn Off Demo device' })).toBeTruthy();
  rerender(<Preview2 {...props} house={house('on', 'unavailable')}/>);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Turn On Demo device' }).disabled).toBe(true);
  rerender(<Preview2 {...props} house={house('off')}/>);
  expect(screen.queryByRole('button', { name: 'Demo device Running' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Turn Off Demo device' })).toBeNull();
});

it('permits canonical room chips in rails without accepting arbitrary cards or unknown auxiliary sources', () => {
  const document = fixture();
  const section = document.pages[0].components[0];
  if (section.type !== 'room-section' || section.children[1].type !== 'room-chip') throw new Error('fixture');
  const chip = section.children[1];
  chip.props.chipSources = { homeAwaySourceId: 'source-state', awaySourceIds: ['source-visible'], pluralContacts: true };
  const rail: Extract<CompositionNode, { type: 'status-rail' }> = {
    id: 'rail', type: 'status-rail', title: 'Overview', layout: { span: 1 }, props: {}, children: [chip],
  };
  section.children.splice(1, 1, rail);
  expect(compileCompositionDocument(document).capabilities).toContain('sh.status-rail@1');
  chip.props.chipSources.homeAwaySourceId = 'absent-source';
  expect(() => compileCompositionDocument(document)).toThrow();
  chip.props.chipSources.homeAwaySourceId = 'source-state';
  rail.children[0] = { ...chip, type: 'room-card' };
  expect(() => compileCompositionDocument(document)).toThrow();
});

it.each([
  ['wrong visit target', (document: CompositionDocument) => {
    const source = document.dataSources[3];
    if (source.kind === 'model' && source.model === 'room-navigation@1') source.visitScriptEntityId!.value = 'switch.demo_wrong';
  }, '/document/dataSources/3/visitScriptEntityId/value'],
  ['missing counter', (document: CompositionDocument) => {
    const source = document.dataSources[3];
    if (source.kind === 'model' && source.model === 'room-navigation@1') delete source.items[0].counterEntityId;
  }, '/document/dataSources/3/items/0/counterEntityId'],
  ['missing visit key', (document: CompositionDocument) => {
    const source = document.dataSources[3];
    if (source.kind === 'model' && source.model === 'room-navigation@1') delete source.items[0].visitKey;
  }, '/document/dataSources/3/items/0/visitKey'],
  ['wrong state provider', (document: CompositionDocument) => {
    const section = document.pages[0].components[0];
    if (section.type === 'room-section' && section.children[0].type === 'room-card') section.children[0].binding.sourceId = 'source-rooms';
  }, '/document/pages/0/components/0/children/0/binding/sourceId'],
  ['ambiguous state labels', (document: CompositionDocument) => {
    const section = document.pages[0].components[0];
    if (section.type === 'room-section' && section.children[0].type === 'room-card') section.children[0].props.stateLabels.push({ state: 'on', label: 'Different' });
  }, '/document/pages/0/components/0/children/0/props/stateLabels/1/state'],
] as const)('rejects %s instead of publishing a placeholder', (_name, mutate, pointer) => {
  const document = fixture();
  mutate(document);
  try { compileCompositionDocument(document); throw Error('Expected rejection'); }
  catch (error) {
    expect(error).toBeInstanceOf(CompositionValidationError);
    expect((error as CompositionValidationError).issues).toContainEqual(expect.objectContaining({ pointer }));
  }
});

it('authors navigation ranking, visit intent, counter and live visibility with generated controls', () => {
  const document = fixture(), schema = resolveField(compositionEditorSchema.properties!.dataSources);
  if (!schema.items || Array.isArray(schema.items)) throw Error('Expected source items');
  const current = form(document, schema.items, ['dataSources', 3]);
  fireEvent.change(screen.getByLabelText('Ranking'), { target: { value: 'configured' } });
  fireEvent.change(within(screen.getByRole('group', { name: 'Visit Script Entity Id' })).getByLabelText('Value'),
    { target: { value: 'script.demo_other_visit' } });
  fireEvent.change(screen.getByLabelText('Visit Key'), { target: { value: 'demo-b' } });
  fireEvent.change(within(screen.getByRole('group', { name: 'Counter Entity Id' })).getByLabelText('Value'),
    { target: { value: 'counter.demo_b' } });
  fireEvent.change(screen.getByLabelText('Source Id'), { target: { value: 'source-state' } });
  const result = compileCompositionDocument(current());
  expect(result.document.dataSources[3]).toMatchObject({ ranking: 'configured',
    visitScriptEntityId: { value: 'script.demo_other_visit' }, items: [{ visitKey: 'demo-b',
      counterEntityId: { value: 'counter.demo_b' }, visibility: { sourceId: 'source-state' } }] });
});

it('authors room section arrangement and moves retained nodes between section parents', () => {
  const document = fixture();
  const nodes = nodeDefinition();
  const section = fieldVariants(nodes).find(variant => variant.properties?.type?.const === 'room-section')!;
  const current = form(document, section.properties!.props, ['pages', 0, 'components', 0, 'props']);
  fireEvent.change(screen.getByLabelText('Arrangement'), { target: { value: 'two-column-fill' } });
  fireEvent.click(screen.getByLabelText('Lead Joins At Regular Width'));
  const moved = moveCompositionNode(current(), 'demo-navigation', { kind: 'grid', id: 'demo-section' });
  const result = compileCompositionDocument(moved);
  expect(result.document.pages[0].components[0]).toMatchObject({ props: { arrangement: 'two-column-fill', leadJoinsAtRegularWidth: true },
    children: [{ id: 'demo-card' }, { id: 'demo-chip' }, { id: 'demo-navigation' }] });
});

it('keeps app launch an explicit sibling capability gap', () => {
  const document = fixture();
  const input = { ...document, pages: [{ ...document.pages[0], components: [
    { id: 'demo-apps', title: 'Apps', type: 'room-app-launch', layout: { span: 1 }, props: {} },
  ] }] };
  try { compileCompositionDocument(input); throw Error('Expected capability rejection'); }
  catch (error) {
    expect(error).toBeInstanceOf(CompositionValidationError);
    expect((error as CompositionValidationError).issues).toContainEqual({
      code: 'unsupported_capability', pointer: '/document/pages/0/components/0', capability: 'sh.room-app-launch@1',
    });
  }
});
