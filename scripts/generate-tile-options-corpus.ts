import { at, demoSources, lit, node, symbolOf, writeFamily, type J, type TileCase } from './tilecontract-lib';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument, INK_DEFAULT_CAPABILITY, TILE_LAYOUT_OPTIONS_CAPABILITY, TILE_SWIPE_OPTIONS_CAPABILITY } from '../src/shared/composition/compiler';
import { migrateComposition } from '../src/shared/composition/migrate';

const tile = (props: J = {}, binding: J = { entityId: 'cover.demo_blinds', builtIn: 'blind' }): J => node('tile', 'state-tile', { icon: symbolOf('lightbulb'), binding, props });
const swipe = (extra: J = {}): J => ({ axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, commit: 'release', value: lit(0), action: { type: 'call-service', domain: 'cover', service: 'set_cover_position', target: { entity_id: lit('cover.demo_blinds') }, data: { type: 'object', fields: { position: { type: 'control' } } } }, label: 'position', ...extra });
const cases = (family: string, id: string, accepted: J[], rejected: [string, J[], string, string][]): void => {
  const items: TileCase[] = [{ name: `${family}-accept`, note: `Accepts ${id}.`, needs: [id], components: accepted, reject: false }];
  for (const [name, components, code, pointer] of rejected) {
    const item: TileCase = { name: `${family}-${name}`, note: `Rejects ${name} for ${id}.`, needs: [id], components, reject: true, expect: { code, pointer } };
    if (name === 'capability-missing') item.finish = envelope => { envelope.capabilities = envelope.capabilities.filter((value: string) => value !== (id.startsWith('sh.') ? id : `sh.${id}@1`)); };
    items.push(item);
  }
  writeFamily(family, items, { [id]: id.startsWith('sh.') ? id : `sh.${id}@1` }, [...demoSources,
    { id: 'source-bedroom', kind: 'model', model: 'bedroom-provider@1', inputs: { providerId: 'demo', kind: 'bed-side' } },
    { id: 'rooms-lights', kind: 'model', model: 'home-status@1', labels: { idle: 'All Off', active: 'On', countSuffix: ' On', loading: 'Loading', unavailable: 'Unavailable', empty: 'None', hidden: 'Hidden' }, inputs: { projection: 'lights', format: 'room', entityIds: [lit('light.demo_lamp')], awayEntityIds: [] } },
  ]);
};
const pointer = (path: string) => at(0, path);
cases('tile-layout-options', TILE_LAYOUT_OPTIONS_CAPABILITY, [tile({ glyphPlacement: 'leading' })], [
  ['capability-missing', [tile({ glyphPlacement: 'leading' })], 'capability_manifest_mismatch', '/capabilities'],
  ['tile-face', [tile({ glyphPlacement: 'leading' }, { sourceId: 'source-bedroom', projection: 'tile-face@1' })], 'unknown_field', pointer('/props/glyphPlacement')],
  ['density', [tile({ density: 'compact' })], 'unknown_field', pointer('/props/density')],
]);
cases('tile-swipe-options', TILE_SWIPE_OPTIONS_CAPABILITY, [tile({ swipe: swipe({ rest: 'grabber', zeroWord: 'Off', zeroAction: { type: 'call-service', domain: 'cover', service: 'close_cover' } }) })], [
  ['capability-missing', [tile({ swipe: swipe({ rest: 'grabber' }) })], 'capability_manifest_mismatch', '/capabilities'],
  ['grabber-band-false', [tile({ swipe: swipe({ rest: 'grabber', band: false }) })], 'invalid_combination', pointer('/props/swipe/rest')],
  ['rest-track', [tile({ swipe: swipe({ rest: 'track' }) })], 'unknown_variant', pointer('/props/swipe/rest')],
  ['zero-control', [tile({ swipe: swipe({ zeroAction: { type: 'call-service', domain: 'cover', service: 'close_cover', data: { type: 'object', fields: { position: { type: 'control' } } } } }) })], 'invalid_combination', pointer('/props/swipe/zeroAction/data/fields/position')],
  ['zero-confirmation', [tile({ swipe: swipe({ zeroAction: { type: 'call-service', domain: 'cover', service: 'close_cover', confirmation: { type: 'additional', style: 'alert', title: 'Close?', confirmLabel: 'Close', cancelLabel: 'Cancel', destructive: false } } }) })], 'invalid_combination', pointer('/props/swipe/zeroAction/confirmation')],
  ['tile-face', [tile({ swipe: swipe({ rest: 'grabber' }) }, { sourceId: 'source-bedroom', projection: 'tile-face@1' })], 'unknown_field', pointer('/props/swipe/rest')],
]);
const appearance = { icon: symbolOf('lightbulb'), fill: { type: 'standard' }, glyph: { type: 'solid-appearance', light: { type: 'solid-rgb', red: 110, green: 110, blue: 115 }, dark: { type: 'solid-rgb', red: 142, green: 142, blue: 147 } } };
const overview = (glyph = true): J => node('overview', 'room-overview-tile', { props: { sourceId: 'rooms-lights', states: [{ state: 'idle', appearance: glyph ? appearance : { icon: appearance.icon, fill: appearance.fill } }], fallback: glyph ? appearance : { icon: appearance.icon, fill: appearance.fill }, announcement: 'none', hidesContactSubtitle: false } });
cases('overview-glyph-tint', 'overview-glyph-tint', [overview()], [['capability-missing', [overview()], 'capability_manifest_mismatch', '/capabilities']]);

for (const file of ['src/preview2/fixtures/home-domains.json', 'contract/corpus/accept/fixture-home-domains.json']) {
  const absolute = path.resolve(import.meta.dirname, '..', file);
  const fixture = JSON.parse(readFileSync(absolute, 'utf8'));
  const migrated = migrateComposition(fixture.document);
  if (migrated.changes.length) {
    fixture.document = migrated.document;
    fixture.capabilities = compileCompositionDocument(migrated.document, { tileInkDefault: fixture.capabilities.includes(INK_DEFAULT_CAPABILITY) }).capabilities;
    writeFileSync(absolute, `${JSON.stringify(fixture)}\n`);
  }
}
