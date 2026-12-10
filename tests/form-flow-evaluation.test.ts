import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Environment } from '../src/shared/composition/evaluator';
import { createFlowSession, FlowCallError, type ExitDecision, type FlowHost, type FlowSnapshot } from '../src/shared/composition/form-flow-engine';
import type { FormFlow } from '../src/shared/composition/form-flow';
import type { Json } from '../src/shared/types';

type Event =
  | { set: { key: string; value: Json } }
  | { press: string }
  | { scan: string }
  | { capture: string }
  | { settle: string }
  | { clear: string }
  | { tick: number }
  | { reopen: true }
  | { exit: true; confirmed?: boolean; decision?: ExitDecision };
interface CorpusCase {
  format: number;
  name: string;
  note: string;
  subject: { formflow: FormFlow };
  env: {
    params?: Record<string, Json>; sources?: Record<string, { status: 'value'; value: Json }>;
    viewer?: Environment['viewer']; clock: string; timeZone?: string;
    responses: Record<string, ({ after: number; json: Json } | { after: number; error: 'timeout' | 'transport' })[]>;
  };
  expected: { events: Event[]; snapshots: FlowSnapshot[] };
}
const directory = path.resolve(__dirname, '../contract/corpus/evaluation');
const files = readdirSync(directory).filter(name => /^form-flow-.*\.json$/.test(name)).sort();
const cases = files.map(name => JSON.parse(readFileSync(path.join(directory, name), 'utf8')) as CorpusCase);
const unavailable = { status: 'unavailable' as const };

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe('form-flow evaluation corpus', () => {
  it('records every normative case', () => {
    expect(cases.map(entry => `${entry.name}.json`)).toEqual(files);
    expect(cases).toHaveLength(40);
  });

  it.each(cases.map(entry => [entry.name, entry] as const))('%s agrees with its recorded snapshots', async (_name, entry) => {
    vi.useFakeTimers();
    let now = Date.parse(entry.env.clock);
    const responses = new Map(Object.entries(entry.env.responses).map(([id, list]) => [id, [...list]]));
    const waiting = new Map<string, { resolve: (json: Json) => void; reject: (error: unknown) => void }[]>();
    const activeDeadlines = new Map<string, number[]>();
    const host: FlowHost = {
      async call(call) {
        const id = call.id;
        const deadlines = activeDeadlines.get(id) ?? [];
        deadlines.push(now + call.timeoutMs);
        activeDeadlines.set(id, deadlines);
        return await new Promise<Json>((resolve, reject) => {
          const pending = waiting.get(id) ?? [];
          pending.push({ resolve, reject });
          waiting.set(id, pending);
        });
      },
      now: () => new Date(now), timeZone: entry.env.timeZone ?? 'UTC',
      uuid: (() => {
        let count = 0;
        return () => `00000000-0000-4000-8000-${String(++count).padStart(12, '0')}`;
      })(),
      async refresh() {},
    };
    const environment: Environment = {
      read: (sourceId, segments) => entry.env.sources?.[`${sourceId}/${segments.join('/')}`] ?? unavailable,
      viewer: entry.env.viewer,
      params: entry.env.params ? { get: key => entry.env.params![key] } : undefined,
      clock: { now: new Date(entry.env.clock).toISOString().slice(0, 19), utcOffsetMinutes: 0 },
    };
    let session = createFlowSession(entry.subject.formflow, environment, host);
    const snapshots: FlowSnapshot[] = [];
    for (const event of entry.expected.events) {
      if ('set' in event) session.set(event.set.key, event.set.value);
      else if ('press' in event) void session.press(event.press);
      else if ('scan' in event) void session.scan(event.scan);
      else if ('capture' in event) void session.capture(event.capture);
      else if ('clear' in event) session.clear(event.clear);
      else if ('tick' in event) {
        const nearest = Math.min(...[...activeDeadlines.values()].flat());
        if (nearest !== Infinity && now + event.tick >= nearest) {
          const states = session.snapshot().ops;
          if ([...activeDeadlines].some(([id, deadlines]) => states[id] === 'running'
            && deadlines.some(deadline => now + event.tick >= deadline)))
            throw new Error(`${entry.name}: tick reaches an active operation timeout`);
        }
        now += event.tick;
        await vi.advanceTimersByTimeAsync(event.tick);
      }
      else if ('reopen' in event) {
        session.close();
        session = createFlowSession(entry.subject.formflow, environment, host);
      }
      else if ('settle' in event) {
        const response = responses.get(event.settle)?.shift();
        const call = waiting.get(event.settle)?.shift();
        const deadlines = activeDeadlines.get(event.settle);
        deadlines?.shift();
        if (deadlines?.length === 0) activeDeadlines.delete(event.settle);
        expect(response, `${entry.name}: response for ${event.settle}`).toBeDefined();
        expect(call, `${entry.name}: call for ${event.settle}`).toBeDefined();
        if ('error' in response!) call!.reject(new FlowCallError(response.error));
        else call!.resolve(response!.json);
      } else {
        const decision = session.exit(event.confirmed ? { confirmed: true } : undefined);
        if (event.decision) expect(decision, `${entry.name}: exit decision`).toEqual(event.decision);
      }
      await vi.advanceTimersByTimeAsync(0);
      snapshots.push(session.snapshot());
    }
    session.close();
    expect(snapshots).toEqual(entry.expected.snapshots);
  });
});
