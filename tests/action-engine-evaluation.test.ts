import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runActionEvaluation, type ActionEvaluationCase } from '../scripts/action-engine-evaluation-runner';

const directory = path.resolve(import.meta.dirname, '../contract/corpus/evaluation');
const cases = readdirSync(directory).filter(name => /^action-engine-.*\.json$/.test(name)).sort().map(name => JSON.parse(readFileSync(path.join(directory, name), 'utf8')) as ActionEvaluationCase);
describe('action engine evaluation corpus', () => {
  it('records all action engine, store and undo cases', () => expect(cases.length).toBeGreaterThanOrEqual(60));
  it.each(cases.map(entry => [entry.name, entry] as const))('%s', async (_name, entry) => {
    expect(await runActionEvaluation(entry)).toEqual(entry.expected);
  });
});
