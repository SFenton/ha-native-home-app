/**
 * The corpus cases of `sh.state-words@1`: an optional `props.words` on `room-overview-tile`.
 *
 *   tsx scripts/generate-state-words-corpus.ts   # rewrites contract/corpus/{accept,reject}/{pending-,}state-words-*.json and their index entries
 *
 * The keys each tile draws and the token each word holds are `src/shared/composition/state-words.ts`. Accepted cases are `reject/pending-state-words-*`; refusals
 * are `reject/state-words-*` with the Studio's first issue written here by hand. Demo ids only.
 */
import { at, demoSources, lit, node, symbolOf, writeFamily, type J, type TileCase } from './tilecontract-lib';

const cases: TileCase[] = [];
const accept = (name: string, note: string, components: J[], tweak?: TileCase['tweak']) =>
  cases.push({ name: `pending-state-words-${name}`, note, needs: ['state-words'], components, reject: false, tweak });
const reject = (name: string, note: string, components: J[], expect: TileCase['expect'], tweak?: TileCase['tweak']) =>
  cases.push({ name: `state-words-${name}`, note, needs: ['state-words'], components, reject: true, expect, tweak });

// MARK: Builders
const labels = { idle: 'All Off', active: 'On', countSuffix: ' On', loading: 'Loading', unavailable: 'Unavailable', empty: 'None', hidden: 'Hidden' };
const status = (id: string, projection: string, entityIds: string[]): J => ({
  id, kind: 'model', model: 'home-status@1', labels, inputs: { projection, format: 'room', entityIds: entityIds.map(value => lit(value)) },
});
const sources: J[] = [
  ...demoSources, status('rooms-lights', 'lights', ['light.demo_a', 'light.demo_b']),
  status('rooms-reading', 'entity', ['sensor.demo_reading']),
];
const overview = (sourceId: string, words?: J): J => node('room', 'room-overview-tile', {
  props: { sourceId, states: [], fallback: { icon: symbolOf('lightbulb'), fill: { type: 'standard' } }, announcement: 'none', ...(words ? { words } : {}) },
});
const wordsPath = (rest: string) => at(0, `/props/words${rest}`);

// MARK: Accepted
accept('overview-lights-all-keys', 'A lights room overview: on for a room with one light, count for more, off and unavailable.', [overview('rooms-lights', { on: 'Lit', off: 'Dark', unavailable: 'No Answer', count: '{count} Lit' })]);
accept('overview-entity-unavailable', 'An overview that is not a lights room takes only the unavailable word: it draws its entity\'s own state.', [overview('rooms-reading', { unavailable: 'No Answer' })]);
accept('max-length-overview', 'The longest overview words: 240 characters for on, off and unavailable, 80 for count.', [overview('rooms-lights', { on: 'a'.repeat(240), off: 'a'.repeat(240), unavailable: 'a'.repeat(240), count: `${'a'.repeat(72)} {count}` })]);

// MARK: Refused: keys the tile cannot draw
reject('overview-lights-level', 'A lights overview has no level: it counts its lights.', [overview('rooms-lights', { level: '{value}%' })], { code: 'unknown_field', pointer: wordsPath('/level') });
reject('overview-entity-on', 'An entity overview draws the state itself: "on" is a key it cannot draw.', [overview('rooms-reading', { on: 'Open' })], { code: 'invalid_combination', pointer: wordsPath('/on') });
reject('overview-entity-off', 'An entity overview has no "off" either.', [overview('rooms-reading', { off: 'Dark' })], { code: 'invalid_combination', pointer: wordsPath('/off') });

// MARK: Refused: tokens, length, shape
reject('count-without-token', 'Count Text must hold `{count}`, or every room would read the same.', [overview('rooms-lights', { count: 'Some On' })], { code: 'invalid_value', pointer: wordsPath('/count') });
reject('count-with-unknown-token', 'No token but `{count}`.', [overview('rooms-lights', { count: '{count} of {total}' })], { code: 'invalid_value', pointer: wordsPath('/count') });
reject('on-with-a-token', 'On, off and unavailable hold no token.', [overview('rooms-lights', { on: '{value} On' })], { code: 'invalid_value', pointer: wordsPath('/on') });
reject('stray-brace', 'A brace that is not a token is refused.', [overview('rooms-lights', { off: 'Off }' })], { code: 'invalid_value', pointer: wordsPath('/off') });
reject('on-too-long', 'A word of 241 characters is over the 240 that `on` allows.', [overview('rooms-lights', { on: 'a'.repeat(241) })], { code: 'limit_exceeded', pointer: wordsPath('/on') });
reject('blank-word', 'A blank word is refused: an empty field stores nothing, so the key is absent.', [overview('rooms-lights', { off: '  ' })], { code: 'invalid_value', pointer: wordsPath('/off') });
reject('unknown-key', 'A word the contract does not have is refused.', [overview('rooms-lights', { loading: 'Waiting' })], { code: 'unknown_field', pointer: wordsPath('/loading') });
reject('capability-not-declared', 'A document with `words` whose manifest lacks `sh.state-words@1` does not match.', [overview('rooms-lights', { on: 'Lit' })], { code: 'capability_manifest_mismatch', pointer: '/capabilities' });
cases[cases.length - 1].finish = envelope => { envelope.capabilities = envelope.capabilities.filter((name: string) => name !== 'sh.state-words@1'); };

writeFamily('state-words', cases, { 'state-words': 'sh.state-words@1' }, sources);
