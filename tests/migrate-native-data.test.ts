import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CompositionStore } from '../server/composition-store';
import { migrateComposition } from '../src/shared/composition/migrate';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { roomLightsModal } from '../src/shared/composition/room-lights';
import { installLightTemplates } from '../src/shared/composition/light-templates';
import corpus from '../contract/corpus/accept/device-bedroom-config.json';
import photoCorpus from '../contract/corpus/accept/form-camera-photo.json';
import detectCorpus from '../contract/corpus/accept/form-camera-detect.json';
import oldFields from './fixtures/bedroom-config-old-fields.json';

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });
const removed = ['tonightScript', 'outsideScheduleScript', 'scheduleSetTopic', 'hotFlashBrokerScript', 'householdAwayScript'];

describe('migrateComposition', () => {
  it('removes the five fields the app dropped and lists each rewrite', () => {
    const { document, changes } = migrateComposition(oldFields.document);
    expect(changes).toEqual([
      '/dataSources/0/inputs/beds/0/configuration/tonightScript', '/dataSources/0/inputs/beds/0/configuration/outsideScheduleScript',
      '/dataSources/0/inputs/beds/1/configuration/tonightScript', '/dataSources/0/inputs/beds/1/configuration/outsideScheduleScript',
      '/dataSources/0/inputs/environment/scheduleSetTopic', '/dataSources/0/inputs/environment/hotFlashBrokerScript',
      '/dataSources/0/inputs/environment/householdAwayScript',
    ].map(pointer => `remove ${pointer}`));
    for (const field of removed) expect(JSON.stringify(document)).not.toContain(field);
    expect(document).toEqual(corpus.document);
  });

  it('is idempotent, leaves other documents alone and does not mutate its input', () => {
    const before = JSON.stringify(oldFields.document);
    const once = migrateComposition(oldFields.document);
    expect(JSON.stringify(oldFields.document)).toBe(before);
    expect(migrateComposition(once.document)).toEqual({ document: once.document, changes: [] });
    expect(migrateComposition(corpus.document).changes).toEqual([]);
    expect(migrateComposition(null)).toEqual({ document: null, changes: [] });
    expect(migrateComposition({ dataSources: [null, { model: 'bedroom-config@1', inputs: { beds: 'x', environment: [] } }] }).changes).toEqual([]);
  });

  it('removes the copy no room device control says any more, on pages and in saved components', () => {
    const node = (labels: object) => ({ id: 'fan', type: 'room-device-control', props: { control: 'fan-power', labels: { on: 'On', ...labels } } });
    const other = { id: 'other', type: 'text', props: { labels: { sleep: 'Kept' } } };
    const input = (labels: object) => ({ pages: [{ id: 'page', components: [node(labels), other] }], componentLibrary: [{ id: 'saved', node: node(labels) }] });
    const old = { sleep: 'Sleep', tankFault: 'Tank', waterFault: 'Water', invalidTarget: 'Target', highTarget: 'High' };
    const { document, changes } = migrateComposition(input(old));
    expect(document).toEqual(input({}));
    expect(changes).toEqual(['/pages/0/components/0', '/componentLibrary/0/node'].flatMap(at => Object.keys(old).map(label => `remove ${at}/props/labels/${label}`)));
  });

  it('removes the contact settings of status tiles and Home status sources, and nothing beside them', () => {
    const tile = (extra: object) => ({ id: 'tile', type: 'status-tile', props: { appearance: 'standard', ...extra } });
    const input = (tileExtra: object, inputsExtra: object) => ({
      dataSources: [{ id: 'home', model: 'home-status@1', inputs: { projection: 'lights', ...inputsExtra } }, { id: 'other', model: 'entity@1', inputs: { awayEntityIds: [] } }],
      pages: [{ id: 'page', components: [tile(tileExtra)] }], componentLibrary: [{ id: 'saved', node: tile(tileExtra) }],
    });
    const { document, changes } = migrateComposition(input({ hidesContactSubtitle: false }, { awayEntityIds: [], alarmEntityId: { type: 'literal', value: 'alarm.demo' } }));
    expect(document).toEqual(input({}, {}));
    expect(changes).toEqual(['remove /dataSources/0/inputs/awayEntityIds', 'remove /dataSources/0/inputs/alarmEntityId',
      'remove /pages/0/components/0/props/hidesContactSubtitle', 'remove /componentLibrary/0/node/props/hidesContactSubtitle']);
    expect(migrateComposition(document).changes).toEqual([]);
  });

  it('rewrites the removed scanner and photo fields as camera fields the compiler accepts', () => {
    const at = '/pages/2/components/0/props/flow/steps/0/groups/0/fields';
    const convert = (corpus: { document: unknown }, type: string, old: (settings: object) => object) => {
      const stored = structuredClone(corpus.document) as any;
      const fields = stored.pages[2].components[0].props.flow.steps[0].groups[0].fields;
      const index = fields.findIndex((field: any) => field.camera?.type === type);
      const { label: _label, control: _control, camera: { type: _type, formats: _formats, activityText: _text, ...settings }, ...kept } = fields[index];
      fields[index] = { ...kept, label: 'Old', ...old(settings) };
      expect(() => compileCompositionDocument(stored)).toThrow();
      const { document, changes } = migrateComposition(stored) as { document: any; changes: string[] };
      expect(changes).toEqual([`rewrite ${at}/${index} to a camera field`]);
      expect(compileCompositionDocument(document).capabilities).toContain('sh.form-camera@1');
      expect(migrateComposition(document).changes).toEqual([]);
      return { field: document.pages[2].components[0].props.flow.steps[0].groups[0].fields[index], kept, settings };
    };
    const code = convert(detectCorpus, 'detect', settings => ({ control: 'barcode-scanner', scanner: { symbologies: ['ean-13', 'ean-8', 'upc-e', 'upc-a', 'code-128'], ...settings } }));
    expect(code.field).toEqual({ ...code.kept, label: 'Live barcode camera feed', control: 'camera', camera: {
      type: 'detect', formats: ['org.gs1.EAN-13', 'org.gs1.EAN-8', 'org.gs1.UPC-E', 'org.iso.Code128'], activityText: 'Looking for a Barcode', ...code.settings } });
    const photo = convert(photoCorpus, 'photo', settings => ({ control: 'photo-capture', capture: settings }));
    expect(photo.field).toEqual({ ...photo.kept, label: 'Live expiration date camera feed', control: 'camera', camera: { type: 'photo', ...photo.settings } });
  });

  it('upgrades only state-tile density and swipe rest, and removes template density values and bindings', () => {
    const document = structuredClone(corpus.document);
    const tile = { id: 'tile', type: 'state-tile', props: { density: 'compact', swipe: { rest: 'track' } } };
    const ref = { id: 'ref', type: 'component-ref', componentId: 'template', values: { density: 'compact', other: true } };
    const input = { ...document, pages: [{ ...document.pages[0], components: [tile, ref] }],
      componentLibrary: [{ id: 'template', node: { ...structuredClone(tile), id: 'body' }, params: [{ name: 'density', kind: 'value' }, { name: 'other', kind: 'value' }],
        bindings: [{ param: 'density', field: 'props/density' }, { param: 'other', field: 'props/other' }] }] };
    const first = migrateComposition(input);
    expect(first.changes).toHaveLength(7);
    expect(JSON.stringify(first.document)).not.toContain('density');
    expect(JSON.stringify(first.document)).toContain('"rest":"grabber"');
    expect(JSON.stringify(input)).toContain('"rest":"track"');
    expect(migrateComposition(first.document).changes).toEqual([]);
    expect(migrateComposition({ ...input, pages: [{ ...document.pages[0], components: [{ ...tile, props: { swipe: { rest: 'band' } } }] }] }).document)
      .toMatchObject({ pages: [{ components: [{ props: { swipe: {} } }] }] });
  });

  it('preserves unrelated component parameters named density when not bound to state-tile props/density', () => {
    const document = structuredClone(corpus.document);
    const body = { id: 'body', type: 'state-tile', title: 'Tile', props: {} };
    const ref = { id: 'ref', type: 'component-ref', componentId: 'custom-tpl', values: { density: 'compact' } };
    const input = {
      ...document,
      pages: [{ ...document.pages[0], components: [ref] }],
      componentLibrary: [{
        id: 'custom-tpl',
        node: body,
        params: [{ name: 'density', kind: 'value' }],
        bindings: [{ param: 'density', nodeId: 'body', field: 'props/label' }],
      }],
    };
    const migrated = migrateComposition(input);
    expect(migrated.changes).toEqual([]);
    expect(migrated.document).toEqual(input);
  });
});

describe('CompositionStore.migrateDraft', () => {
  async function directoryWithOldDraft() {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'native-migrate-'));
    cleanup.push(() => rm(directory, { recursive: true, force: true }));
    const store = await CompositionStore.open(directory);
    const draft = store.getDraft();
    await store.close();
    const statePath = path.join(directory, 'native-v2', 'state.json');
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    state.draft = { ...state.draft, document: { ...draft.document, dataSources: oldFields.document.dataSources },
      capabilities: oldFields.capabilities, updatedAt: draft.updatedAt };
    await writeFile(statePath, JSON.stringify(state));
    return { directory, statePath, draft };
  }

  it('upgrades a stored draft at boot without changing its revision', async () => {
    const { directory, draft } = await directoryWithOldDraft();
    const reopened = await CompositionStore.open(directory);
    cleanup.push(() => reopened.close());
    const saved = reopened.getDraft();
    expect(saved.revision).toBe(draft.revision);
    expect(saved.publisherId).toBe(draft.publisherId);
    expect(saved.document.dataSources).toEqual(corpus.document.dataSources);
    expect(saved.capabilities).toContain('sh.bedroom-config@1');
    expect(await CompositionStore.migrateDraft(directory, document => migrateComposition(document).document)).toBeNull();
  });

  it('upgrades both the draft and the published revision atomically, including a manifest-only retirement', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'native-tile-upgrade-'));
    cleanup.push(() => rm(directory, { recursive: true, force: true }));
    const store = await CompositionStore.open(directory);
    const base = store.getDraft();
    const template = installLightTemplates(base.document, { overwrite: true });
    const modal = roomLightsModal({ id: 'demo-lights', title: 'Demo Lights', idPrefix: 'demo', group: 'light.demo_group', members: [{ entityId: 'light.demo_a', title: 'A' }, { entityId: 'light.demo_b', title: 'B' }] });
    const saved = await store.save({ ...template, modals: [modal] }, base.revision);
    await store.publish(saved.revision);
    await store.close();
    const statePath = path.join(directory, 'native-v2', 'state.json');
    const revisionPath = path.join(directory, 'native-v2', 'revisions', `${saved.revision}.json`);
    const state = JSON.parse(await readFile(statePath, 'utf8')), revision = JSON.parse(await readFile(revisionPath, 'utf8'));
    const stale = (envelope: typeof revision) => {
      const next = structuredClone(envelope);
      next.capabilities = next.capabilities.map((id: string) => id === 'sh.tile-swipe-options@2' || id === 'sh.tile-layout-options@2' ? id.replace('@2', '@1') : id);
      return next;
    };
    await writeFile(statePath, JSON.stringify({ ...state, draft: stale(state.draft) }));
    await writeFile(revisionPath, JSON.stringify(stale(revision)));
    const reopened = await CompositionStore.open(directory);
    cleanup.push(() => reopened.close());
    expect(reopened.getDraft().capabilities).toContain('sh.tile-swipe-options@2');
    expect(reopened.getDraft().capabilities).toContain('sh.tile-layout-options@2');
    expect(reopened.getPublished().revision).toBe(saved.revision);
    expect(reopened.getPublished().publishedAt).toBe(revision.publishedAt);
    expect(JSON.parse(await readFile(revisionPath, 'utf8')).capabilities).toEqual(reopened.getPublished().capabilities);
    expect(compileCompositionDocument(reopened.getDraft().document).capabilities).toEqual(reopened.getDraft().capabilities);
  });

  it('writes nothing when the draft already compiles', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'native-migrate-'));
    cleanup.push(() => rm(directory, { recursive: true, force: true }));
    const store = await CompositionStore.open(directory);
    const before = store.getDraft();
    await store.close();
    const statePath = path.join(directory, 'native-v2', 'state.json');
    const bytes = await readFile(statePath);
    expect(await CompositionStore.migrateDraft(directory, document => migrateComposition(document).document)).toBeNull();
    expect(await readFile(statePath)).toEqual(bytes);
    const reopened = await CompositionStore.open(directory);
    cleanup.push(() => reopened.close());
    expect(reopened.getDraft()).toEqual(before);
  });
});
