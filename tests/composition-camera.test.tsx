// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import baseline from './fixtures/composition-first-slice.json';
import camera from './fixtures/camera-composition.json';
import projected from '../contract/corpus/accept/camera-tile-face.json';
import { compileCompositionDocument, supportedCompositionCapabilities, legacyManifest } from '../src/shared/composition/compiler';
import { cameraTileTargets } from '../src/shared/composition/camera-tile-edit';
import { authoredVideo } from '../src/shared/composition/video-edit';
import { CompositionValidationError } from '../src/shared/composition/json';
import { compositionEditorSchema, fieldVariants, replaceAt, resolveField, valueAt, type EditorPath, type SchemaField, nodeDefinition } from '../src/composition-editor';
import type { CompositionDocument } from '../src/shared/composition/schema';
import type { Json } from '../src/shared/types';
import CompositionFields from '../src/CompositionFields';
import { buildDocumentIndex } from '../src/preview2/model';
import AddPicker, { type AddChoice } from '../src/workspace2/add/AddPicker';
import { endOf, insertMade } from '../src/workspace2/add/insert';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { Project } from './support/workspace2-surfaces';

afterEach(cleanup);

function fixture() {
  let document = structuredClone(baseline.document);
  document = replaceAt(document, ['dataSources'], [...document.dataSources, camera.source]);
  document = replaceAt(document, ['pages', 0, 'components'], [...document.pages[0].components, camera.tile]);
  document = replaceAt(document, ['modals', 0, 'components'], [camera.viewer]);
  document = replaceAt(document, ['modals', 0, 'presentation', 'width'], 'page');
  document = replaceAt(document, ['modals', 0, 'presentation', 'appearance'], 'dark');
  return compileCompositionDocument(document).document;
}

it('compiles exact camera capability closure without altering the frozen first slice', () => {
  const { document, capabilities } = compileCompositionDocument(fixture());
  expect(legacyManifest(capabilities)).toEqual([...baseline.capabilities, 'sh.camera-stream@1', 'sh.camera-tile@1',
    'sh.camera-video@1', 'sh.camera-controls@1', 'sh.camera-viewer@1'].sort());
  expect(capabilities.every(item => supportedCompositionCapabilities.includes(item))).toBe(true);
  expect(document.dataSources.at(-1)).toEqual(camera.source);
  expect(document.modals[0].components[0]).toEqual(camera.viewer);
  expect(legacyManifest(compileCompositionDocument(baseline.document).capabilities)).toEqual(legacyManifest(baseline.capabilities));
});

it('keeps a standalone camera tile and retargets its viewer without changing its identity or face', () => {
  const document = fixture();
  const entry = buildDocumentIndex(document).get('node:demo-camera-tile')!;
  const apply = vi.fn<(next: CompositionDocument) => void>();
  const panel = (draft: CompositionDocument) => <PropertiesPanel
    ws={Project.workspace(draft, { kind: 'node', key: entry.key, path: entry.path }, {}, apply)}
    onClose={() => {}} onOpenProject={() => {}} onError={message => { throw Error(message); }}/>;
  const view = render(panel(document));
  expect(screen.queryByRole('button', { name: 'Convert to State Tile' })).toBeNull();
  expect(legacyManifest(compileCompositionDocument(document).capabilities)).toEqual(legacyManifest(projected.capabilities));
  expect(compileCompositionDocument(document).document).toEqual(projected.document);
  const second = structuredClone(document);
  const source = second.dataSources.find(item => item.kind === 'model' && item.model === 'camera-stream@1')!;
  if (source.kind !== 'model' || source.model !== 'camera-stream@1' || second.modals[0].components[0].type !== 'camera-viewer') throw Error('Expected camera');
  second.dataSources.push({ ...source, id: 'side-camera', inputs: { ...source.inputs, rtcStreamId: 'demo_side', entityId: { type: 'literal', value: 'camera.demo_side' } } });
  second.modals.push({ ...second.modals[0], id: 'side-viewer', title: 'Side viewer',
    components: [{ ...second.modals[0].components[0], id: 'side-video', props: { ...second.modals[0].components[0].props, sourceId: 'side-camera' } }] });
  view.rerender(panel(second));
  fireEvent.change(screen.getByLabelText('Camera and Viewer'), { target: { value: JSON.stringify(['side-camera', 'side-viewer']) } });
  const retargeted = compileCompositionDocument(apply.mock.calls[0][0]).document;
  expect(retargeted.modals).toEqual(second.modals);
  expect(valueAt(retargeted, entry.path)).toMatchObject({ id: 'demo-camera-tile', props: { sourceId: 'side-camera', openHint: camera.tile.props.openHint },
    action: { modalId: 'side-viewer' } });
});

it('only offers compatible camera viewers when adding a standalone Camera Tile', () => {
  const document = fixture();
  document.modals.push({ ...document.modals[0], id: 'wrong-viewer', presentation: { ...document.modals[0].presentation, appearance: 'system' } });
  const choose = vi.fn<(choice: AddChoice) => void>();
  const destination = endOf(document, `page:${document.pages[0].id}`)!;
  render(<AddPicker document={document} destination={destination} onChoose={choose} onClose={() => {}} onError={vi.fn()}/>);
  fireEvent.click(screen.getByText('Tile'));
  fireEvent.click(screen.getByText('Show a Camera Preview'));
  const viewers = within(screen.getByRole('group', { name: 'Camera viewers' })).getAllByRole('button');
  expect(viewers).toHaveLength(1);
  fireEvent.click(viewers[0]);
  document.modals.pop();
  const added = insertMade(document, destination, choose.mock.calls[0][0].made);
  expect(compileCompositionDocument(added.document).capabilities).toContain('sh.camera-tile@1');
  expect(cameraTileTargets(added.document).map(target => target.action.modalId)).toEqual([camera.tile.action.modalId]);
});

it('resolves camera viewers inside initially hidden tabs and shared sections', () => {
  const document = fixture();
  document.localState = [{ id: 'camera-tab', type: 'choice', initial: 'details',
    options: [{ id: 'details', label: 'Details' }, { id: 'video', label: 'Video' }] }];
  const viewers = document.modals[0].components;
  document.modals[0].components = [{
    id: 'camera-section', title: 'Camera', type: 'section', layout: { span: 1 },
    props: { header: '', footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } },
    children: [{
      id: 'camera-tabs', title: 'Camera tabs', type: 'local-tabs', layout: { span: 1 },
      props: { stateId: 'camera-tab', transition: 'canonical-swap@1' },
      tabs: [{ id: 'details', label: 'Details', children: [] }, { id: 'video', label: 'Video', children: viewers }],
    }],
  }];
  expect(compileCompositionDocument(document).document).toEqual(document);
});

it('converts an existing viewer and edits the Video controls while preserving its camera attachment', () => {
  const document = fixture(), viewer = document.modals[0].components[0];
  if (viewer.type !== 'camera-viewer') throw Error('Expected camera viewer');
  let current = document;
  render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index!.entries.get(`node:${viewer.id}`)!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={() => {}} onOpenProject={() => {}} onError={message => { throw Error(message); }}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to Video' }));
  expect(current.modals[0].components[0]).toEqual(authoredVideo(viewer));
  expect(cameraTileTargets(current)).toEqual(cameraTileTargets(document));
  expect(compileCompositionDocument(current).capabilities).toEqual([
    ...compileCompositionDocument(document).capabilities.filter(id => id !== 'sh.camera-viewer@1'), 'sh.video-camera-source@1',
  ].sort());
  fireEvent.click(screen.getByRole('button', { name: 'Move Record Earlier' }));
  expect(current.modals[0].components[0]).toMatchObject({ props: { controls: [
    { intent: 'snapshot' }, { intent: 'record' }, { intent: 'sound' },
  ] } });
  for (const name of ['Snapshot', 'Record', 'Sound']) fireEvent.click(screen.getByRole('switch', { name }));
  const video = current.modals[0].components[0];
  if (video.type !== 'video') throw Error('Expected Video');
  expect(video.props).toEqual({});
  expect(compileCompositionDocument(current).capabilities).not.toContain('sh.camera-controls@1');
  expect(cameraTileTargets(current)).toEqual(cameraTileTargets(document));
  expect(current.dataSources).toEqual(document.dataSources);
});

it('adds Video using only typed camera sources and refuses a mismatched or non-recording source', () => {
  const document = fixture();
  const choice = vi.fn<(choice: AddChoice) => void>();
  const destination = endOf(document, `page:${document.pages[0].id}`)!;
  render(<AddPicker document={document} destination={destination} onChoose={choice} onClose={() => {}} onError={vi.fn()}/>);
  fireEvent.click(screen.getByText('Video', { exact: true }));
  const sources = within(screen.getByRole('group', { name: 'Video sources' })).getAllByRole('button');
  expect(sources).toHaveLength(1);
  fireEvent.click(sources[0]);
  const added = insertMade(document, destination, choice.mock.calls[0][0].made);
  expect(compileCompositionDocument(added.document).capabilities).toContain('sh.video-camera-source@1');
  expect(added.document.dataSources).toEqual(document.dataSources);
  const viewer = document.modals[0].components[0];
  if (viewer.type !== 'camera-viewer') throw Error('Expected camera viewer');
  const path = ['modals', 0, 'components', 0];
  const converted = replaceAt(document, path, authoredVideo(viewer));
  expect(() => compileCompositionDocument(replaceAt(converted, [...path, 'binding', 'sourceId'], 'source-power'))).toThrow(CompositionValidationError);
  expect(() => compileCompositionDocument(replaceAt(converted, ['dataSources', 2, 'inputs', 'recording'], { type: 'disabled' }))).toThrow(CompositionValidationError);
});

it.each([
  [['dataSources', 2, 'inputs', 'entityId', 'value'], 'switch.demo_entry', 'invalid_combination'],
  [['dataSources', 2, 'inputs', 'snapshotEntityId', 'value'], 'camera.demo_still\n', 'invalid_value'],
  [['dataSources', 2, 'inputs', 'rtcStreamId'], 'https://example.invalid/stream', 'invalid_value'],
  [['dataSources', 2, 'inputs', 'aspectRatio'], 0, 'limit_exceeded'],
  [['dataSources', 2, 'inputs', 'recording', 'scriptEntityId', 'value'], 'light.demo_record', 'invalid_combination'],
  [['dataSources', 2, 'labels', 'hidden'], ' ', 'invalid_value'],
  [['modals', 0, 'components', 0, 'props', 'sourceId'], 'source-power', 'binding_type'],
  [['modals', 0, 'components', 0, 'props', 'controls', 1, 'intent'], 'snapshot', 'invalid_combination'],
  [['modals', 0, 'components', 0, 'props', 'controls', 0, 'tint'], 'arbitrary-color', 'unknown_variant'],
  [['modals', 0, 'presentation', 'width'], 'form', 'invalid_combination'],
  [['modals', 0, 'presentation', 'appearance'], 'system', 'invalid_combination'],
] satisfies [EditorPath, Json, string][])('rejects invalid camera contracts at %j', (path, replacement, code) => {
  try { compileCompositionDocument(replaceAt(fixture(), path, replacement)); throw Error('Expected rejection'); }
  catch (error) {
    expect(error).toBeInstanceOf(CompositionValidationError);
    if (!(error instanceof CompositionValidationError)) throw error;
    expect(error.issues).toContainEqual({ code, pointer: `/document/${path.join('/')}` });
  }
});

it('rejects record controls without recording support, conflicting pooled identities, unknown fields and mismatched viewers', () => {
  const document = fixture();
  for (const [path, replacement] of [
    [['dataSources', 2, 'inputs', 'recording'], { type: 'disabled' }],
    [['dataSources'], [...document.dataSources, { ...camera.source, id: 'conflicting-source' }]],
    [['dataSources', 2, 'inputs', 'url'], 'https://example.invalid/private'],
    [['modals', 0, 'components'], []],
  ] satisfies [EditorPath, Json][]) {
    expect(() => compileCompositionDocument(replaceAt(document, path, replacement))).toThrow(CompositionValidationError);
  }
});

function fields(document: CompositionDocument, schema: SchemaField, path: EditorPath) {
  let current = document;
  const form = () => <CompositionFields schema={schema} value={valueAt(current, path) as Json}
    document={current} path={path} label="Camera configuration"
    onChange={next => { current = next; rendered.rerender(form()); }} onError={message => { throw Error(message); }}/>;
  const rendered = render(form());
  return () => current;
}

it('authors native camera targets, privacy/permission copy and recording through structured fields', () => {
  const sourceSchema = resolveField(compositionEditorSchema.properties!.dataSources);
  if (!sourceSchema.items || Array.isArray(sourceSchema.items)) throw Error('Expected source items');
  const current = fields(fixture(), sourceSchema.items, ['dataSources', 2]);
  expect(within(screen.getByLabelText('Camera configuration type')).getByRole<HTMLOptionElement>('option', { name: 'camera-stream@1' }).selected).toBe(true);
  fireEvent.change(screen.getByLabelText('Rtc Stream Id'), { target: { value: 'demo_side' } });
  fireEvent.change(within(screen.getByRole('group', { name: 'Snapshot Entity Id' })).getByLabelText('Value'),
    { target: { value: 'camera.demo_side' } });
  fireEvent.change(screen.getByLabelText('Hidden'), { target: { value: 'Camera hidden for privacy' } });
  fireEvent.change(screen.getByLabelText('Photos Message'), { target: { value: 'Allow photo additions in Settings to save a snapshot.' } });
  fireEvent.change(within(screen.getByRole('group', { name: 'Script Entity Id' })).getByLabelText('Value'),
    { target: { value: 'script.demo_side_record' } });
  expect(compileCompositionDocument(current()).document.dataSources.at(-1)).toMatchObject({
    inputs: { rtcStreamId: 'demo_side', snapshotEntityId: { value: 'camera.demo_side' },
      recording: { scriptEntityId: { value: 'script.demo_side_record' } } },
    labels: { hidden: 'Camera hidden for privacy' },
  });
});

it('authors control order, labels, symbols and source selection without raw JSON', () => {
  const nodes = nodeDefinition();
  const schema = fieldVariants(nodes).find(variant => variant.properties?.type?.const === 'camera-viewer')!;
  const current = fields(fixture(), schema, ['modals', 0, 'components', 0]);
  expect(screen.getByLabelText('Source Id').tagName).toBe('SELECT');
  fireEvent.change(within(screen.getByRole('group', { name: 'Snapshot' })).getByLabelText('Active Title'),
    { target: { value: 'Photo saved' } });
  fireEvent.change(within(screen.getByRole('group', { name: 'Snapshot' })).getByLabelText('Tint'),
    { target: { value: 'danger' } });
  fireEvent.click(screen.getByRole('button', { name: 'Move Record up' }));
  const result = compileCompositionDocument(current()).document.modals[0].components[0];
  if (result.type !== 'camera-viewer') throw Error('Expected camera viewer');
  expect(result.props.controls.map(control => control.intent)).toEqual(['snapshot', 'record', 'sound']);
  expect(result.props.controls[0].activeTitle).toBe('Photo saved');
  expect(result.props.controls[0].tint).toBe('danger');
});
