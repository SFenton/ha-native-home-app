import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runEvaluation, type EvaluationCase } from '../scripts/form-flow-evaluation-runner';

const directory = path.resolve(__dirname, '../contract/corpus/evaluation');
const files = readdirSync(directory).filter(name => /^form-flow-.*\.json$/.test(name)).sort();
const cases = files.map(name => JSON.parse(readFileSync(path.join(directory, name), 'utf8')) as EvaluationCase);

const runCorpusCase = (entry: EvaluationCase) => runEvaluation(entry, {
  advanceTick: async milliseconds => { await vi.advanceTimersByTimeAsync(milliseconds); },
  flush: async () => { await vi.advanceTimersByTimeAsync(0); },
});

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe('form-flow evaluation corpus', () => {
  it('records every normative case', () => {
    expect(cases.map(entry => `${entry.name}.json`)).toEqual(files);
    expect(cases).toHaveLength(40);
  });

  it.each(cases.map(entry => [entry.name, entry] as const))('%s agrees with its recorded snapshots', async (_name, entry) => {
    vi.useFakeTimers();
    expect(await runCorpusCase(entry)).toEqual(entry.expected.snapshots);
  });

  it('rejects a 5,000 ms stale-settle tick in the generator and corpus runner', async () => {
    const recorded = cases.find(entry => entry.name === 'form-flow-stale-settle-keeps-new-deadline');
    expect(recorded).toBeDefined();
    const entry = structuredClone(recorded!);
    const tick = entry.expected.events.find(event => 'tick' in event && event.tick === 3_999);
    expect(tick && 'tick' in tick).toBe(true);
    if (!tick || !('tick' in tick)) throw new Error('expected the stale-settle tick event');
    tick.tick = 5_000;
    await expect(runEvaluation(entry)).rejects.toThrow('tick reaches an active operation timeout');

    vi.useFakeTimers();
    await expect(runCorpusCase(entry)).rejects.toThrow('tick reaches an active operation timeout');
  });
});
