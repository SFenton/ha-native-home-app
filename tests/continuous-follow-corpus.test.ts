import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';
import { aggregateDisplay, beginFollowSession, decimalPlaces, followPolicySchema, mapFollowValue, quantize, resolveFollowPolicy, stepFollowSession, type FollowChildSnapshot, type FollowDisplay, type FollowMode, type FollowRange } from '../src/shared/composition/continuous-follow';
import { initialState, step, type Config, type Effect } from '../src/shared/composition/continuous-commit';

type Child = FollowChildSnapshot & { range?: FollowRange };
type Event = { type: 'begin' | 'move' | 'release' | 'cancel' | 'detach' | 'step'; value?: number; childId?: string };
interface Vector { id: string; kind: 'aggregate' | 'session' | 'resolve'; operation?: 'map' | 'engine'; parent: FollowRange; mode: FollowMode; display: FollowDisplay; own: number; raw: Record<string, any>; children: Child[]; events: Event[]; expected: { aggregate?: number; map?: number; resolved?: unknown; frames?: Record<string, number>[]; finals?: Record<string, number>; cancelled?: string[]; detached?: string[]; steps?: Record<string, number>; engine?: Record<string, number[]> } }
const corpus = JSON.parse(readFileSync(new URL('../contract/corpus/continuous-follow-vectors.json', import.meta.url), 'utf8')) as { format: number; vectors: Vector[] };
const member = (child: Child) => ({ range: child.range ?? child, value: child.shown ?? child.start, participates: child.enabled !== false && child.unavailable !== true });
describe('continuous follow shared vectors', () => {
  it('contains at least 45 unique deterministic vectors', () => {
    expect(corpus.format).toBe(1);
    expect(corpus.vectors.length).toBeGreaterThanOrEqual(45);
    expect(new Set(corpus.vectors.map(vector => vector.id)).size).toBe(corpus.vectors.length);
  });
  it('uses strict keys, required values, identifier targets and exact limits', () => {
    expect(followPolicySchema.safeParse({ targets: ['a'], mode: 'none', display: 'own' }).success).toBe(true);
    expect(followPolicySchema.safeParse({ targets: [], mode: 'none', display: 'own' }).error?.issues[0]).toMatchObject({ params: { shCode: 'invalid_value' }, path: ['targets'] });
    expect(followPolicySchema.safeParse({ targets: Array.from({ length: 33 }, (_, i) => `c${i}`), mode: 'snap', display: 'max' }).error?.issues[0]).toMatchObject({ code: 'too_big', path: ['targets'] });
    expect(followPolicySchema.safeParse({ targets: ['a'], mode: 'scale', display: 'mean', extra: true }).error?.issues[0]).toMatchObject({ code: 'unrecognized_keys' });
    expect(followPolicySchema.safeParse({ targets: ['a'], mode: 'scale' }).success).toBe(false);
    expect(z.toJSONSchema(followPolicySchema, { target: 'draft-7' })).toMatchObject({ properties: { targets: { type: 'array' }, mode: { type: 'string' }, display: { type: 'string' } } });
  });
  it('quantizes scientific notation and half steps identically', () => {
    expect(decimalPlaces(1e-5)).toBe(5); expect(decimalPlaces(2.5e-4)).toBe(5);
    expect(quantize(.000025, { min: 0, max: 1, step: .00001 })).toBe(.00003);
    expect(quantize(12.5, { min: 0, max: 100, step: 5 })).toBe(15);
  });
  for (const vector of corpus.vectors) it(vector.id, () => {
    const { expected } = vector;
    if (vector.kind === 'resolve') { expect(resolveFollowPolicy(vector.raw)).toEqual(expected.resolved); return; }
    if (vector.kind === 'aggregate') {
      if (vector.operation === 'map') expect(mapFollowValue(vector.mode, vector.parent, vector.raw.from, vector.raw.value, vector.children[0].range ?? vector.children[0], vector.children[0].start)).toBe(expected.map);
      else expect(aggregateDisplay(vector.display, vector.parent, vector.own, vector.children.map(member))).toBe(expected.aggregate);
      return;
    }
    const frames: Record<string, number>[] = [], finals: Record<string, number> = {}, steps: Record<string, number> = {}, cancelled: string[] = [], detached: string[] = [];
    const states = new Map<string, ReturnType<typeof initialState>>(), calls = new Map<string, number[]>(), lanes = new Map<string, FollowRange>();
    for (const child of vector.children) { states.set(child.id, initialState(child.start)); calls.set(child.id, []); lanes.set(child.id, child.range ?? child); }
    let session: ReturnType<typeof beginFollowSession>['session'] | undefined;
    const consume = (dispatches: ReturnType<typeof stepFollowSession>) => {
      const frame: Record<string, number> = {};
      for (const dispatch of dispatches) {
        if (dispatch.preview !== null) frame[dispatch.target] = dispatch.preview;
        if (dispatch.input.type === 'release') finals[dispatch.target] = dispatch.input.value;
        if (dispatch.input.type === 'step') steps[dispatch.target] = dispatch.input.value;
        if (dispatch.input.type === 'cancel') (vector.events.find(event => event.type === 'detach' && event.childId === dispatch.target) ? detached : cancelled).push(dispatch.target);
        if (vector.operation === 'engine') {
          const config: Config = { policy: vector.raw.policy, ...lanes.get(dispatch.target)!, hasAction: true, hasZeroAction: true, hasDragCall: false };
          const input = { ...dispatch.input, now: 0 };
          let result = step(states.get(dispatch.target)!, input, config); states.set(dispatch.target, result.state);
          for (const effect of result.effects as Effect[]) if (effect.type === 'startCall') calls.get(dispatch.target)!.push(effect.value);
          while (result.state.inFlight) {
            const attempt = result.state.inFlight.attempt;
            result = step(result.state, { type: 'finished', attempt, ok: true, now: 0 }, config);
            states.set(dispatch.target, result.state);
            for (const effect of result.effects as Effect[]) if (effect.type === 'startCall') calls.get(dispatch.target)!.push(effect.value);
          }
        }
      }
      if (Object.keys(frame).length) frames.push(frame);
    };
    for (const event of vector.events) {
      if (event.type === 'begin') { const begun = beginFollowSession({ mode: vector.mode }, vector.parent, event.value!, vector.children); session = begun.session; consume(begun.dispatches); }
      else if (session) {
        if (event.type === 'cancel') consume(stepFollowSession(session, { type: 'cancel' }));
        else if (event.type === 'detach') consume(stepFollowSession(session, { type: 'detach', id: event.childId! }));
        else consume(stepFollowSession(session, { type: event.type, value: event.value! }));
      }
    }
    if (vector.operation === 'engine') {
      const emitted = Object.fromEntries([...calls].filter(([id, values]) => values.length || Object.hasOwn(expected.engine ?? {}, id)));
      expect(emitted).toEqual(expected.engine);
      expect(calls.has('parent')).toBe(false);
      return;
    }
    expect(frames).toEqual(expected.frames);
    expect(finals).toEqual(expected.finals);
    expect(cancelled).toEqual(expected.cancelled);
    expect(detached).toEqual(expected.detached);
    if (expected.steps) expect(steps).toEqual(expected.steps);
  });
});
