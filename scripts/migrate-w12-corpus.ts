import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { migrateW12Corpus } from './corpus-lights-source';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { decodeCompositionPublication } from '../server/composition';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const oldIndex = JSON.parse(execFileSync('git', ['show', 'HEAD:contract/corpus/index.json'], { encoding: 'utf8' }));
const currentIndex = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8'));
const previous = new Map([...oldIndex.cases, ...currentIndex.cases].map((entry: any) => [entry.file, entry]));
const files = ['accept', 'reject'].flatMap(folder => readdirSync(path.join(root, folder)).filter(name => name.endsWith('.json')).map(name => `${folder}/${name}`));
const refresh = /(?:fixture-|family-|grid-navigation|overview-glyph|home-status|room-tile|parts-|tile-ground-|tile-ink-|tile-options-|component-|state-words-|w06-)/;
for (const file of files) {
  const full = path.join(root, file), raw = readFileSync(full, 'utf8');
  let source = raw;
  if (refresh.test(file)) try { const original = execFileSync('git', ['show', `HEAD:contract/corpus/${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); if (/home-status@1|status-chip|room-card|room-chip|room-overview-tile|room-section|room-navigation-grid|room-navigation@1|navigation-items@1/.test(original)) source = original; } catch {}
  if (!/home-status@1|status-chip|room-card|room-chip|room-overview-tile|room-section|room-navigation-grid|room-navigation@1|navigation-items@1/.test(source)) continue;
  const envelope = JSON.parse(source);
  const original = JSON.stringify(envelope);
  const migrated = migrateW12Corpus(envelope);
  if (migrated.capabilities) {
    const deleted = new Set(['sh.home-status@1','sh.home-status-counts@1','sh.status-chip@1','sh.room-overview-tile@1','sh.overview-glyph-tint@1','sh.room-card@1','sh.room-chip@1','sh.room-section@1','sh.room-visibility@1','sh.room-navigation@1','sh.grid-navigation-items@1']);
    migrated.capabilities = migrated.capabilities.filter((id: string) => !deleted.has(id));
    if (JSON.stringify(migrated.document).includes('"pipeline@1"')) migrated.capabilities.push('sh.pipeline@1');
    if (JSON.stringify(migrated.document).includes('"status-pill"')) migrated.capabilities.push('sh.status-pill@1', 'sh.status-pill-parts@1');
    if (JSON.stringify(migrated.document).includes('"type":"state-tile"')) migrated.capabilities.push('sh.tiles@1');
    migrated.capabilities = [...new Set(migrated.capabilities)].sort();
  }
  if (file.startsWith('accept/') && migrated.document) try { migrated.capabilities = compileCompositionDocument(migrated.document, { tileInkDefault: migrated.capabilities?.includes('sh.tile-ink-default@1') }).capabilities; } catch {}
  if (JSON.stringify(migrated) !== original) writeFileSync(full, `${JSON.stringify(migrated)}\n`);
}
const shipped = JSON.parse(readFileSync(path.join(root, 'capabilities.json'), 'utf8')) as string[];
const cases = files.sort().map(file => {
  const held = previous.get(file) as any;
  if (held) {
    if (held.pending) {
      const envelope = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
      const at = envelope.capabilities.findIndex((id: string) => !shipped.includes(id));
      if (at >= 0) held.issue = { code: 'unsupported_capability', pointer: `/capabilities/${at}`, capability: envelope.capabilities[at] };
    }
    return held;
  }
  return { file, outcome: file.startsWith('accept/') ? 'accept' : 'reject', note: `W12 contract case ${file.slice(file.indexOf('/') + 1, -5)}` };
});
const obsolete = /(?:overview-glyph-tint-|state-words-(?:overview-|max-length-overview|count-|on-|stray-brace|blank-word|unknown-key|capability-not-declared)|grammar-visible-when-in-room-section|tile-ground-on-a-room-face)/;
for (const file of files.filter(file => obsolete.test(file))) {
  unlinkSync(path.join(root, file));
}
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify({ ...currentIndex, cases: cases.filter(entry => !obsolete.test(entry.file)) }, null, 2)}\n`);
for (const directory of ['tests/fixtures', 'src/preview2/fixtures']) for (const name of readdirSync(directory).filter(name => name.endsWith('.json'))) {
  const file = path.join(directory, name), raw = readFileSync(file, 'utf8');
  if (!/home-status@1|status-chip|room-card|room-chip|room-overview-tile|room-section|room-navigation-grid|room-navigation@1|navigation-items@1/.test(raw)) continue;
  const envelope = JSON.parse(raw), before = JSON.stringify(envelope);
  const migrated = migrateW12Corpus(envelope);
  if (migrated.capabilities) migrated.capabilities = migrated.capabilities.filter((id: string) => !/^sh\.(home-status|status-chip|room-overview-tile|overview-glyph-tint|room-card|room-chip|room-section|room-visibility|room-navigation|grid-navigation-items)/.test(id));
  if (JSON.stringify(migrated) !== before) writeFileSync(file, `${JSON.stringify(migrated, null, 2)}\n`);
}
console.log(`W12 corpus: ${files.length} publication files`);
