// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CompositionFields from '../src/CompositionFields';
import { compositionEditorSchema, fieldVariants, resolveField, valueAt, type EditorPath, type SchemaField, nodeDefinition } from '../src/composition-editor';
import { compileCompositionDocument, legacyManifest } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import type { Json } from '../src/shared/types';
import { authoredAppLaunchTile } from '../src/shared/composition/app-launch-tile-edit';
import AddPicker, { type AddChoice } from '../src/workspace2/add/AddPicker';
import { endOf, insertMade } from '../src/workspace2/add/insert';
import { WorkspaceDataProvider } from '../src/workspace2/pickers/WorkspaceData';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { Project } from './support/workspace2-surfaces';
import pendingApp from '../contract/corpus/accept/app-launch-tile.json';
import controls from '../src/preview2/fixtures/device-controls.json';
import fixture from './fixtures/remote-composition.json';

afterEach(cleanup);
const document = () => compileCompositionDocument(structuredClone(fixture.document)).document;

function fields(schema: SchemaField, path: EditorPath) {
  let current = document();
  const form = () => <CompositionFields schema={schema} value={valueAt(current, path) as Json}
    document={current} path={path} label="Remote fields"
    onChange={next => { current = next; rendered.rerender(form()); }}
    onError={message => { throw Error(message); }}/>;
  const rendered = render(form());
  return () => current;
}

function atomSchema() {
  const nodes = nodeDefinition();
  return fieldVariants(nodes).find(variant => variant.properties?.type?.const === 'remote-control')!;
}

it('matches the native all-atom fixture and exact capability closure without widening the first slice', () => {
  const result = compileCompositionDocument(fixture.document);
  expect(legacyManifest(result.capabilities)).toEqual(legacyManifest(fixture.capabilities));
  expect(result.document.pages[0].components).toHaveLength(11);
  expect(result.capabilities).not.toContain('sh.tiles@1');
  expect(result.capabilities).not.toContain('sh.power-toggle@1');
});

it('rejects binding remote atoms to an ordinary entity source', () => {
  const input = document();
  input.dataSources = [{ id: 'source-demo', kind: 'ha-entity', entityId: { type: 'literal', value: 'media_player.demo_unit' } }];
  try { compileCompositionDocument(input); throw Error('Expected rejection'); }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    expect(error.issues).toContainEqual({ code: 'binding_type', pointer: '/document/pages/0/components/0/binding/sourceId' });
  }
});

it.each([
  [0, 'service', 'remote.send_command', 'unknown_field', 'service'],
  [7, 'options', [], 'invalid_combination', 'options'],
  [7, 'options', [{ value: 'game', label: 'Game' }, { value: 'game', label: 'Game' }], 'invalid_combination', 'options/1/value'],
  [10, 'action', { type: 'back' }, 'unknown_variant', 'action/type'],
] as const)('rejects invalid authored remote data (%s, %s)', (index, field, replacement, code, suffix) => {
  const input = structuredClone(fixture.document);
  Object.assign(input.pages[0].components[index].props, { [field]: replacement });
  try { compileCompositionDocument(input); throw Error('Expected rejection'); }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    expect(error.issues).toContainEqual({
      code, pointer: `/document/pages/0/components/${index}/props/${suffix}`,
    });
  }
});

it('edits typed provider references rather than executable command fields', () => {
  const sources = resolveField(compositionEditorSchema.properties!.dataSources);
  if (!sources.items || Array.isArray(sources.items)) throw Error('Expected sources');
  const current = fields(sources.items, ['dataSources', 0]);
  fireEvent.change(screen.getByLabelText('Provider Id'), { target: { value: 'alternate-demo-provider' } });
  expect(compileCompositionDocument(current()).document.dataSources[0]).toMatchObject({
    model: 'media-remote@1', inputs: { providerId: 'alternate-demo-provider' },
  });
  expect(screen.queryByLabelText('Command')).toBeNull();
});

it('edits key geometry, glyphs and state copy with structured fields', () => {
  const props = resolveField(atomSchema().properties!.props);
  const current = fields(props, ['pages', 0, 'components', 0, 'props']);
  const keys = screen.getByRole('group', { name: 'Keys (4)' });
  fireEvent.click(within(keys).getByText('1. Power', { selector: 'summary' }));
  const power = within(keys).getByRole('group', { name: 'Power' });
  fireEvent.change(within(power).getByLabelText('Label'), { target: { value: 'Wake display' } });
  fireEvent.change(within(power).getByLabelText('Active Text'), { target: { value: 'Awake' } });
  fireEvent.change(within(power).getByLabelText('Rotation'), { target: { value: '30' } });
  const result = compileCompositionDocument(current());
  const node = result.document.pages[0].components[0];
  if (node.type !== 'remote-control' || node.props.kind !== 'keys') throw Error('Expected keys');
  expect(node.props.keys[0]).toMatchObject({ label: 'Wake display', rotation: 30, activeText: 'Awake' });
});

it('authors Hue option labels and order without hidden canonical mode ordering', () => {
  const current = fields(resolveField(atomSchema().properties!.props), ['pages', 0, 'components', 7, 'props']);
  const options = screen.getByRole('group', { name: 'Options (2)' });
  fireEvent.click(within(options).getByText('2. Video', { selector: 'summary' }));
  fireEvent.click(within(options).getByRole('button', { name: 'Move Video up' }));
  fireEvent.click(within(options).getByText('1. Video', { selector: 'summary' }));
  const video = within(options).getByRole('group', { name: 'Video' });
  fireEvent.change(within(video).getByLabelText('Label'), { target: { value: 'Cinema' } });
  const node = compileCompositionDocument(current()).document.pages[0].components[7];
  expect(node).toMatchObject({ props: { options: [{ value: 'video', label: 'Cinema' }, { value: 'game', label: 'Game' }] } });
});

it('exposes keyboard failure copy and media-card action order and volume attachment', () => {
  const props = resolveField(atomSchema().properties!.props);
  const keyboard = fields(props, ['pages', 0, 'components', 3, 'props']);
  fireEvent.change(screen.getByLabelText('Error Text'), { target: { value: 'Keep this draft and retry' } });
  expect(compileCompositionDocument(keyboard()).document.pages[0].components[3]).toMatchObject({
    props: { errorText: 'Keep this draft and retry' },
  });
  cleanup();
  const card = fields(props, ['pages', 0, 'components', 10, 'props']);
  fireEvent.click(screen.getByLabelText('Shows Volume'));
  fireEvent.click(screen.getByText('5. Next', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('button', { name: 'Move Next up' }));
  expect(compileCompositionDocument(card()).document.pages[0].components[10]).toMatchObject({
    props: { showsVolume: false, actions: [{ slot: 'power' }, { slot: 'previous' }, { slot: 'pause' }, { slot: 'next' }, { slot: 'play' }] },
  });
});

describe('App Launch Action Tile', () => {
  function appDocument() {
    const catalog = controls.document.dataSources.find(source => source.id === 'demo-provider');
    if (!catalog) throw Error('Expected a configured catalog');
    return compileCompositionDocument({ ...pendingApp.document, dataSources: [...pendingApp.document.dataSources,
      { ...catalog, id: 'configured-demo-provider' },
      { id: 'demo-remote', kind: 'model', model: 'media-remote@1', inputs: { providerId: 'configured-demo-provider' } },
    ] }).document;
  }

  it.each([['source-demo', 'Demo app'], ['demo-remote', 'Plex']])('adds an App Launch tile from %s without creating a command or source', async (sourceId, key) => {
    const doc = appDocument();
    const destination = endOf(doc, 'page:page-home')!;
    const chosen: AddChoice[] = [];
    render(<WorkspaceDataProvider document={doc} house={houseFrom({ states: [] })}>
      <AddPicker document={doc} destination={destination} onChoose={choice => chosen.push(choice)} onClose={vi.fn()} onError={vi.fn()}/>
    </WorkspaceDataProvider>);
    fireEvent.click(window.document.querySelector('[data-type="tile"]')!);
    fireEvent.click(await screen.findByText('Launch an App'));
    const add = screen.getByRole<HTMLButtonElement>('button', { name: 'Add App Launch Tile' });
    fireEvent.change(screen.getByLabelText('Media Remote'), { target: { value: sourceId } });
    expect(add.disabled).toBe(true);
    if (sourceId === 'source-demo') fireEvent.change(screen.getByLabelText('App Key'), { target: { value: key } });
    else {
      expect(screen.queryByLabelText('App Key')).toBeNull();
      fireEvent.change(screen.getByLabelText('App'), { target: { value: key } });
    }
    fireEvent.click(add);
    expect(chosen).toHaveLength(1);
    const { made } = chosen[0];
    expect(made.node).toMatchObject({ title: key, type: 'action-tile', binding: { sourceId, projection: 'app-launch@1' }, props: { appFace: { key } } });
    expect(made.node).not.toHaveProperty('action');
    expect(made.sources).toEqual([]);
    expect(() => compileCompositionDocument(insertMade(doc, destination, made).document)).not.toThrow();
  });

  it('converts the exact legacy app, then changes the source and app key together', () => {
    const doc = appDocument();
    const legacy = document().pages[0].components.find(node => node.type === 'remote-control' && node.props.kind === 'app');
    if (legacy?.type !== 'remote-control') throw Error('Expected the legacy app fixture');
    const original = { ...legacy, layout: { span: 2 }, visibleWhen: { type: 'exists', value: { type: 'literal', value: true } },
      whenUnknown: 'hide' } satisfies CompositionNode;
    doc.pages[0].components = [{ id: 'demo-app-grid', type: 'tile-grid', title: 'Apps', layout: { span: 1 },
      props: { minimum: 'tile@1', maxColumns: 2, spacing: { type: 'token', name: 'm' }, equalRowHeights: false, shortRow: 'share', fold: 'page' },
      children: [original] }];
    const changes: CompositionDocument[] = [];
    const error = vi.fn();
    render(<Project.Live document={doc} seen={next => { changes.push(next); }}>{ws => {
      const entry = ws.index?.entries.get(`node:${original.id}`);
      if (!entry) throw Error('Expected the app tile');
      return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
        onClose={vi.fn()} onOpenProject={vi.fn()} onError={error}/>;
    }}</Project.Live>);
    fireEvent.click(screen.getByRole('button', { name: 'Convert to Action Tile' }));
    const current = () => {
      const grid = changes.at(-1)?.pages[0].components[0];
      if (grid?.type !== 'tile-grid') throw Error('Expected the app grid');
      return grid.children[0];
    };
    expect(current()).toEqual(authoredAppLaunchTile(original));
    const count = changes.length;
    fireEvent.change(screen.getByLabelText('Media Remote'), { target: { value: 'demo-remote' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Set App Target' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('App'), { target: { value: 'Plex' } });
    expect(changes).toHaveLength(count);
    fireEvent.click(screen.getByRole('button', { name: 'Set App Target' }));
    expect(changes).toHaveLength(count + 1);
    expect(current()).toMatchObject({ binding: { sourceId: 'demo-remote' }, props: { appFace: { key: 'Plex' } } });
    fireEvent.change(screen.getByLabelText('When Playing'), { target: { value: 'Now showing' } });
    fireEvent.change(screen.getByLabelText('When Launch Fails'), { target: { value: 'Try again' } });
    expect(current()).toMatchObject({ props: { appFace: { activeText: 'Now showing' } }, feedback: { errorText: 'Try again' } });
    expect(screen.queryByRole('button', { name: /Remove.*(Artwork|Playing|Launch|Loading)/i })).toBeNull();
    expect(() => compileCompositionDocument(changes.at(-1)!)).not.toThrow();
    expect(error).not.toHaveBeenCalled();
  });

  it('previews active copy without drawing it, refuses unavailable apps and never performs the launch', () => {
    const doc = appDocument(), node = doc.pages[0].components[0];
    if (node.type !== 'action-tile' || !node.props.appFace) throw Error('Expected the App Launch fixture');
    node.binding.sourceId = 'demo-remote';
    node.props.appFace.key = 'Plex';
    const onOverlayChange = vi.fn(), onSurfaceChange = vi.fn();
    const props = { document: doc, mode: 'use' as const, surface: { kind: 'page' as const, id: 'page-home' },
      onSurfaceChange, onSelect: vi.fn(), window: previewWindows[0], bezel: false, overlay: emptyOverlay, onOverlayChange };
    const house = (state: string) => houseFrom({ states: [
      { entityId: 'sensor.demo_app', name: 'App', state },
      { entityId: 'media_player.demo_unit', name: 'Player', state: 'unavailable' },
    ] });
    const { rerender } = render(<Preview2 {...props} house={house('Plex')}/>);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Demo app' });
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-description')).toBe('On screen');
    expect(screen.queryByText('On screen')).toBeNull();
    fireEvent.click(button);
    expect(onSurfaceChange).not.toHaveBeenCalled();
    expect(onOverlayChange).not.toHaveBeenCalled();
    rerender(<Preview2 {...props} house={house('unavailable')}/>);
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute('aria-description')).toBe(false);
  });

  it.each([
    ['binding', { sourceId: 'demo-settings-household', projection: 'app-launch@1' }, 'binding_type', 'binding/sourceId'],
    ['props', { appFace: { ...pendingApp.document.pages[0].components[0].props.appFace, service: 'script.demo_app' } }, 'unknown_field', 'props/appFace/service'],
  ] as const)('rejects invalid App Launch %s', (field, value, code, pointer) => {
    const doc = structuredClone(pendingApp.document);
    const input = { ...doc, dataSources: field === 'binding' ? [{ id: 'demo-settings-household', kind: 'ha-entity',
      entityId: { type: 'literal', value: 'media_player.demo_unit' } }] : doc.dataSources };
    Object.assign(input.pages[0].components[0], { [field]: value });
    try { compileCompositionDocument(input); throw Error('Expected rejection'); }
    catch (error) {
      if (!(error instanceof CompositionValidationError)) throw error;
      expect(error.issues).toContainEqual({ code, pointer: `/document/pages/0/components/0/${pointer}` });
    }
  });
});
