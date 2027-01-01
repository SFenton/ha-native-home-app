import { createFlowSession, FlowCallError, type ExitDecision, type FlowHost, type FlowSnapshot } from '../src/shared/composition/form-flow-engine';
import type { FormFlow } from '../src/shared/composition/form-flow';
import type { Environment } from '../src/shared/composition/evaluator';
import type { Json } from '../src/shared/types';

export type EvaluationEvent =
  | { set: { key: string; value: Json } }
  | { press: string }
  | { detect: string }
  | { capture: string }
  | { settle: string }
  | { clear: string }
  | { tick: number }
  | { reopen: true }
  | { exit: true; confirmed?: boolean; decision?: ExitDecision };

export interface EvaluationCase {
  format: number;
  name: string;
  note: string;
  subject: { formflow: FormFlow };
  env: {
    params?: Record<string, Json>; sources?: Record<string, { status: 'value'; value: Json }>;
    viewer?: Environment['viewer']; clock: string; timeZone?: string;
    responses: Record<string, ({ after: number; json: Json } | { after: number; error: 'timeout' | 'transport' })[]>;
  };
  expected: { events: EvaluationEvent[]; snapshots: FlowSnapshot[] };
}

interface EvaluationRunOptions {
  advanceTick?(milliseconds: number): Promise<void>;
  flush?(): Promise<void>;
}

const defaultFlush = async () => await new Promise<void>(resolve => setImmediate(resolve));
const unavailable = { status: 'unavailable' as const };

export async function runEvaluation(entry: EvaluationCase, options: EvaluationRunOptions = {}): Promise<FlowSnapshot[]> {
  let now = Date.parse(entry.env.clock);
  const responses = new Map(Object.entries(entry.env.responses).map(([id, list]) => [id, [...list]]));
  const waiting = new Map<string, { resolve: (json: Json) => void; reject: (error: unknown) => void }[]>();
  const activeDeadlines = new Map<string, number[]>();
  const flush = options.flush ?? defaultFlush;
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
    clock: { now: new Date(entry.env.clock).toISOString().slice(0, 19), utcOffsetMinutes: 0, timeZone: 'UTC'},
  };
  let session = createFlowSession(entry.subject.formflow, environment, host);
  const snapshots: FlowSnapshot[] = [];
  try {
    for (const event of entry.expected.events) {
      if ('set' in event) session.set(event.set.key, event.set.value);
      else if ('press' in event) void session.press(event.press);
      else if ('detect' in event) void session.detect(event.detect);
      else if ('capture' in event) void session.capture(event.capture);
      else if ('clear' in event) session.clear(event.clear);
      else if ('tick' in event) {
        // A superseded call keeps its FIFO deadline until that call settles.
        const nearest = Math.min(...[...activeDeadlines.values()].flat());
        if (nearest !== Infinity && now + event.tick >= nearest) {
          const states = session.snapshot().ops;
          if ([...activeDeadlines].some(([id, deadlines]) => states[id] === 'running'
            && deadlines.some(deadline => now + event.tick >= deadline)))
            throw new Error(`${entry.name}: tick reaches an active operation timeout`);
        }
        now += event.tick;
        await options.advanceTick?.(event.tick);
      } else if ('reopen' in event) {
        session.close();
        session = createFlowSession(entry.subject.formflow, environment, host);
      } else if ('settle' in event) {
        const response = responses.get(event.settle)?.shift();
        const call = waiting.get(event.settle)?.shift();
        const deadlines = activeDeadlines.get(event.settle);
        deadlines?.shift();
        if (deadlines?.length === 0) activeDeadlines.delete(event.settle);
        if (!response || !call)
          throw new Error(`${entry.name}: no scripted response or call for ${event.settle}; waiting=${[...waiting].map(([id, list]) => `${id}:${list.length}`).join(',')}; last=${JSON.stringify(snapshots.at(-1))}`);
        if ('error' in response) call.reject(new FlowCallError(response.error));
        else call.resolve(response.json);
      } else {
        const decision = session.exit(event.confirmed ? { confirmed: true } : undefined);
        if (event.decision && JSON.stringify(decision) !== JSON.stringify(event.decision))
          throw new Error(`${entry.name}: expected exit ${JSON.stringify(event.decision)}, got ${JSON.stringify(decision)}`);
      }
      await flush();
      snapshots.push(session.snapshot());
    }
    return snapshots;
  } finally {
    session.close();
    await flush();
  }
}
