import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { decodeCompositionPublication } from '../server/composition';
import { CompositionValidationError } from '../src/shared/composition/json';

const changed = new Set([...execFileSync('git', ['diff', '--name-only', 'HEAD'], { encoding: 'utf8' }).trim().split('\n'), ...execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' }).trim().split('\n')].filter(file => /^(contract\/corpus\/(accept|reject)\/|tests\/fixtures\/|src\/preview2\/fixtures\/)/.test(file)));
const files = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(`${directory}/${entry.name}`) : entry.name.endsWith('.json') ? [`${directory}/${entry.name}`] : []);
const paths = ['contract/corpus/accept', 'contract/corpus/reject', 'tests/fixtures', 'src/preview2/fixtures'].flatMap(files).filter(file => !/\/(?:action-sequence|optimistic-targets|action-undo|repeat-collection)-/.test(file)).sort();
const result = (operation: () => unknown) => { try { return { ok: true, value: operation() }; } catch (error) { if (!(error instanceof CompositionValidationError)) throw error; return { ok: false, issues: error.issues }; } };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const cases = paths.flatMap(file => {
  const bytes = readFileSync(file); let envelope;
  try { envelope = JSON.parse(bytes.toString('utf8')); } catch { return [{ file, decode: result(() => decodeCompositionPublication(bytes)) }]; }
  if (!file.startsWith('contract/') && envelope?.document?.schemaVersion !== '2.0') return [];
  return [{ file, compile: result(() => compileCompositionDocument(envelope.document, { tileInkDefault: Array.isArray(envelope.capabilities) && envelope.capabilities.includes('sh.tile-ink-default@1') })), decode: result(() => decodeCompositionPublication(bytes)) }];
});
const hashes = Object.fromEntries(cases.filter(item => changed.has(item.file)).map(item => [item.file, hash(item)]));
writeFileSync('tests/flows-canvas/draft/w12-compatibility.json', `${JSON.stringify({ changed: [...changed].filter(file => cases.some(item => item.file === file)).sort(), hashes, activeCount: cases.length }, null, 2)}\n`);
