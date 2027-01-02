/**
 * The corpus cases of `sh.tile-ink-default@1`: a capability with no field, declared by every document the Studio compiles from now on
 * (`build/design/sim-fidelity-contract.md`, section 1). One compiling case per tile type that draws a glyph and a state line; an app that predates the id
 * refuses each with `unsupported_capability`, so they sit as `reject/pending-tile-ink-default-*`. There is no refusal: the id has no field to get wrong.
 *
 *   tsx scripts/generate-tile-ink-corpus.ts   # rewrites contract/corpus/reject/pending-tile-ink-default-*.json and their index entries
 *
 * The rest of the corpus is not regenerated: a publication made before the id lists the manifest without it, which the Studio still accepts. Demo ids only.
 */
import { demoSources, lit, node, symbolOf, writeFamily, type J, type TileCase } from './tilecontract-lib';
import { corpusLightsSource } from './corpus-lights-source';

const cases: TileCase[] = [];
const accept = (name: string, note: string, components: J[], tweak?: TileCase['tweak']) =>
  cases.push({ name: `pending-tile-ink-default-${name}`, note, needs: ['tile-ink-default'], components, reject: false, tweak });

const sources: J[] = [
  ...demoSources,
  { id: 'power', kind: 'ha-entity', entityId: lit('switch.demo_lamp') },
  corpusLightsSource('rooms-lights'),
];

accept('state-tile', 'A state tile with no family and no tint: its glyph and its state line draw the primary ink when idle.', [node('blinds-tile', 'state-tile', {
  icon: symbolOf('blinds.horizontal.open'), binding: { entityId: 'cover.demo_blinds', styleId: 'blind' }, props: {} })]);
accept('room-overview-tile', 'A generic overview tile: the idle glyph and its count line draw the primary ink.', [node('room', 'state-tile', {
  icon: symbolOf('lightbulb'), binding: { entityId: 'light.demo_a', styleId: 'demo-light' }, props: {} })]);
accept('action-tile', 'A generic switch state tile: its glyph and state line draw the primary ink when off.', [node('power-tile', 'state-tile', {
  icon: symbolOf('power'), binding: { entityId: 'switch.demo_lamp', styleId: 'switch-plain' }, props: {} })]);

writeFamily('tile-ink-default', cases, { 'tile-ink-default': 'sh.tile-ink-default@1' }, sources);
