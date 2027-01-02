import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { compileCompositionDocument } from '../../../src/shared/composition/compiler';
import { decodeCompositionPublication } from '../../../server/composition';
import { CompositionValidationError } from '../../../src/shared/composition/json';
import {
  activeCompatibilityAdditions,
  compatibilityHash,
  compatibilityHashes,
  frozenCompatibilityCases,
  migratedCompatibilityCases,
  reviewedCompatibilityHashes,
} from './compatibility-corpus';

const files = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(`${directory}/${entry.name}`) : entry.name.endsWith('.json') ? [`${directory}/${entry.name}`] : []);
function result(operation: () => unknown) {
  try { return { ok: true, value: operation() }; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return { ok: false, issues: error.issues };
  }
}

it('keeps the active corpus identity and every untouched legacy case fixed to the pre-promotion baseline', () => {
  const paths = ['contract/corpus/accept', 'contract/corpus/reject', 'tests/fixtures', 'src/preview2/fixtures'].flatMap(files).filter(file => !/\/(?:action-sequence|optimistic-targets|action-undo|repeat-collection)-/.test(file)).sort();
  const cases = paths.flatMap(file => {
    const bytes = readFileSync(file);
    let envelope;
    try { envelope = JSON.parse(bytes.toString('utf8')); }
    catch { return [{ file, decode: result(() => decodeCompositionPublication(bytes)) }]; }
    if (!file.startsWith('contract/') && envelope?.document?.schemaVersion !== '2.0') return [];
    return [{
      file,
      compile: result(() => compileCompositionDocument(envelope.document, {
        tileInkDefault: Array.isArray(envelope.capabilities) && envelope.capabilities.includes('sh.tile-ink-default@1'),
      })),
      decode: result(() => decodeCompositionPublication(bytes)),
    }];
  });
  expect(cases).toHaveLength(compatibilityHashes.activeCount);
  expect(cases.filter(item => activeCompatibilityAdditions.includes(item.file)).map(item => item.file).sort()).toEqual(activeCompatibilityAdditions);
  expect(migratedCompatibilityCases.every(item => !cases.some(test => test.file === item.before)
    && cases.some(test => test.file === item.after))).toBe(true);
  const frozen = frozenCompatibilityCases(cases);
  expect(frozen).toHaveLength(compatibilityHashes.frozenCount);
  expect(compatibilityHash(frozen.map(item => item.file))).toBe(compatibilityHashes.frozenIdentity);
  expect(compatibilityHash(frozen)).toBe(compatibilityHashes.frozenResult);
}, 120_000);

it('pins the reviewed legacy migrations and manifest updates case by case', () => {
  const paths = ['contract/corpus/accept', 'contract/corpus/reject', 'tests/fixtures', 'src/preview2/fixtures'].flatMap(files).filter(file => !/\/(?:action-sequence|optimistic-targets|action-undo|repeat-collection)-/.test(file)).sort();
  const cases = paths.flatMap(file => {
    const bytes = readFileSync(file);
    let envelope;
    try { envelope = JSON.parse(bytes.toString('utf8')); }
    catch { return [{ file, decode: result(() => decodeCompositionPublication(bytes)) }]; }
    if (!file.startsWith('contract/') && envelope?.document?.schemaVersion !== '2.0') return [];
    return [{
      file,
      compile: result(() => compileCompositionDocument(envelope.document, {
        tileInkDefault: Array.isArray(envelope.capabilities) && envelope.capabilities.includes('sh.tile-ink-default@1'),
      })),
      decode: result(() => decodeCompositionPublication(bytes)),
    }];
  });
  for (const [file, hash] of Object.entries(reviewedCompatibilityHashes)) {
    const test = cases.find(item => item.file === file);
    expect(test, file).toBeDefined();
    expect(compatibilityHash(test), file).toBe(hash);
  }
}, 120_000);
