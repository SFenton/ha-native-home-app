import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { stylePreset, stylePresets, suggestStylePreset } from '../src/shared/composition/state-style-presets';
import { binarySensorTile, binarySensorLook } from '../src/shared/composition/templates/binary-sensor-tile';
import { installTemplate, quickAddTemplate, templateRef } from '../src/shared/composition/templates';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';

const literal = (value: string) => ({ type: 'literal' as const, value });
const icon = { type: 'sf-symbol' as const, name: 'circle', rendering: 'canonical' as const, unavailable: 'fallback' as const };
const source = { id: 'entity', kind: 'ha-entity' as const, entityId: literal('switch.example') };
const base = (): CompositionDocument => ({ ...createCompositionDocument('w06'), dataSources: [source], stateStyles: { type: 'state-styles@1', styles: [stylePreset('switch-plain')!] } });
const tile = (extra: object = {}): CompositionNode => ({ id: 'tile', type: 'state-tile', title: 'Tile', icon, layout: { span: 1 }, binding: { entityId: 'switch.example', styleId: 'switch-plain' }, props: {}, ...extra });
const alert = (extra: object = {}): CompositionNode => ({ id: 'alert', type: 'inline-alert', title: 'Alert', layout: { span: 1 }, props: { severity: 'info', message: literal('A message') }, ...extra });
const compile = (node: CompositionNode, document = base()) => compileCompositionDocument({ ...document, pages: [{ ...document.pages[0], components: [node] }] });
const issues = (node: CompositionNode, document = base()) => {
  try { compile(node, document); return []; }
  catch (error) { if (error instanceof CompositionValidationError) return error.issues; throw error; }
};

describe('W06 generic tiles and alerts', () => {
  it('requires a document style matching the entity domain and preserves explicit presets', () => {
    expect(stylePresets).toHaveLength(10);
    expect(suggestStylePreset({ entityId: 'binary_sensor.example', deviceClass: 'connectivity' })).toBe('binary-connectivity');
    expect(suggestStylePreset({ entityId: 'binary_sensor.example', deviceClass: 'plug' })).toBeUndefined();
    expect(suggestStylePreset({ entityId: 'cover.example', deviceClass: 'garage' })).toBe('garage-door');
    expect(suggestStylePreset({ entityId: 'vacuum.example' })).toBe('robot-vacuum');
    expect(suggestStylePreset({ entityId: 'lawn_mower.example' })).toBe('robot-mower');
    expect(stylePreset('garage-door')).toMatchObject({ name: 'Garage door', domain: 'cover' });
    expect(stylePreset('robot-vacuum')).toMatchObject({ name: 'Robot vacuum', domain: 'vacuum', rules: expect.arrayContaining([{ states: ['paused'], class: 'warning', active: false, icon: 'robotic.vacuum' }]) });
    expect(stylePreset('lock')?.request?.pendingStates).toEqual({ lock: 'locking', unlock: 'unlocking' });
    expect(stylePreset('garage-door')?.request?.pendingStates).toEqual({ open_cover: 'opening', close_cover: 'closing' });
    expect(issues(tile())).toEqual([]);
    expect(issues(tile({ binding: { entityId: 'switch.example', styleId: 'missing' } }))).toContainEqual({ code: 'invalid_reference', pointer: '/document/pages/0/components/0/binding/styleId' });
    expect(issues(tile({ binding: { entityId: 'light.example', styleId: 'switch-plain' } }))).toContainEqual({ code: 'invalid_combination', pointer: '/document/pages/0/components/0/binding/entityId' });
  });
  it('registers artwork references and refuses wrong kinds and roles', () => {
    const document = base();
    const asset = { id: 'picture', role: 'content-image' as const, source: { type: 'publisher' as const, path: `/api/assets/${'1'.repeat(64)}.png` }, sha256: '1'.repeat(64), mimeType: 'image/png' as const, byteLength: 1, pixelWidth: 1, pixelHeight: 1 };
    const doc = { ...document, assets: [asset] };
    expect(compile(tile({ props: { artwork: { type: 'asset', assetId: 'picture' } } }), doc).capabilities).toEqual(expect.arrayContaining(['sh.tile-artwork@1', 'sh.assets.publisher@1']));
    expect(compile(tile({ props: { artwork: { type: 'entity-picture', sourceId: 'entity' } } }), document).capabilities).toContain('sh.tile-artwork@1');
    expect(issues(tile({ props: { artwork: { type: 'asset', assetId: 'missing' } } }), doc)).toContainEqual({ code: 'invalid_reference', pointer: '/document/pages/0/components/0/props/artwork/assetId' });
    expect(issues(tile({ props: { artwork: { type: 'entity-picture', sourceId: 'missing' } } }), doc)).toContainEqual({ code: 'invalid_reference', pointer: '/document/pages/0/components/0/props/artwork/sourceId' });
    expect(issues(tile({ props: { artwork: { type: 'asset', assetId: 'picture' } } }), { ...doc, assets: [{ ...asset, role: 'backdrop' }] })).toContainEqual({ code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/artwork/assetId' });
  });
  it('compiles generic alerts and rejects domain actions at /type', () => {
    expect(compile(alert()).capabilities).toContain('sh.inline-alert@1');
    const domain = { type: 'domain', sourceId: 'missing', intent: 'power.toggle', feedback: 'policy', confirmation: { type: 'policy' } };
    expect(issues(alert({ action: domain, props: { severity: 'error', message: literal('Alert'), actionLabel: 'Open' } }))).toEqual([{ code: 'invalid_combination', pointer: '/document/pages/0/components/0/action/type' }]);
    expect(issues(alert({ action: { type: 'push', pageId: 'page-home', arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' } }))).toContainEqual({ code: 'missing_required', pointer: '/document/pages/0/components/0/props/actionLabel' });
  });
  it('installs binary sensor looks without colliding and never auto-matches an appliance', () => {
    expect(quickAddTemplate('binary_sensor', 'smoke')).toBe(binarySensorTile);
    expect(quickAddTemplate('binary_sensor', 'connectivity')).toBe(binarySensorTile);
    expect(quickAddTemplate('binary_sensor', 'plug')).toBeUndefined();
    expect(quickAddTemplate('binary_sensor', 'power')).toBeUndefined();
    expect(binarySensorLook('smoke')).toBe('detector');
    expect(binarySensorLook('connectivity')).toBe('connectivity');
    const first = installTemplate(base(), binarySensorTile, { entityId: 'binary_sensor.demo', deviceClass: 'smoke' });
    const second = installTemplate(first.document, binarySensorTile, { entityId: 'binary_sensor.demo_other', deviceClass: 'battery' });
    const ref = templateRef(binarySensorTile, 'sensor', second.installed, { entityId: 'binary_sensor.demo_other', deviceClass: 'battery' });
    expect(ref.values).toMatchObject({ look: 'notice', style: 'binary-notice' });
    expect(second.document.stateStyles?.styles.map(style => style.id)).toEqual(expect.arrayContaining(['binary-detector', 'binary-notice']));
    expect(compile(ref, second.document).capabilities).toContain('sh.state-style@1');
  });
});
