import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { displayedValue, initialState, isHolding, step, type Config, type Effect, type Input, type State } from '../src/shared/composition/continuous-commit';
import { commitPolicySchema } from '../src/shared/composition/continuous-commit';

const corpus = JSON.parse(readFileSync(new URL('../contract/corpus/continuous-commit-vectors.json', import.meta.url), 'utf8')) as {
  vectors: { id: string; config: Partial<Config>; inputs: Input[]; calls?: Partial<Extract<Effect, { type: 'startCall' }>>[]; releases?: number[]; releaseTags?: string[]; locals?: number[]; hold?: null; holdValue?: number; holdFailed?: boolean; holding?: boolean; queued?: null; lastSent?: null; wake?: number | null; display?: number }[];
};
const base: Config = { policy: 'release', min: 0, max: 100, step: 1, hasZeroAction: false, hasAction: true, hasDragCall: false };
describe('continuous commit shared parity', () => {
  it('has comprehensive deterministic vectors', () => expect(corpus.vectors.length).toBeGreaterThanOrEqual(30));
  it('reports both invalid-value and limit-exceeded for an out-of-range decimal', () => {
    const issues = commitPolicySchema.safeParse({ mode: 'live', intervalMs: 50.5 }).error?.issues ?? [];
    expect(issues.map(issue => ({ code: 'params' in issue ? (issue.params as { shCode: string }).shCode : undefined, path: issue.path }))).toEqual([
      { code: 'invalid_value', path: ['intervalMs'] }, { code: 'limit_exceeded', path: ['intervalMs'] },
    ]);
  });
  it('upgrades the same in-flight value to final on release', () => {
    const config = { ...base, policy: { mode: 'live', intervalMs: 300 } } as Config;
    let state = step(initialState(40), { type: 'begin', value: 40, now: 0 }, config).state;
    state = step(state, { type: 'move', value: 50, now: 1 }, config).state;
    const released = step(state, { type: 'release', value: 50, now: 2 }, config);
    expect(released.effects.filter(effect => effect.type === 'startCall')).toHaveLength(0);
    expect(released.state.inFlight?.isFinal).toBe(true);
    expect(released.effects.filter(effect => effect.type === 'emitRelease')).toEqual([{ type: 'emitRelease', value: 50 }]);
  });
  for (const vector of corpus.vectors) it(vector.id, () => {
    let state: State = initialState(40), effects: Effect[] = [], wakes: (number | null)[] = [], live = 40;
    const config = { ...base, ...vector.config };
    for (const input of vector.inputs) {
      const result = step(state, input, config); state = result.state; effects.push(...result.effects); wakes.push(result.wakeAt);
      if (input.type === 'liveUpdated') live = input.value;
    }
    const calls = effects.filter(effect => effect.type === 'startCall');
    if (vector.calls) {
      expect(calls).toHaveLength(vector.calls.length);
      vector.calls.forEach((call, index) => expect(calls[index]).toMatchObject(call));
    }
    if (vector.releases) expect(effects.filter(effect => effect.type === 'emitRelease').map(effect => effect.value)).toEqual(vector.releases);
    if (vector.releaseTags) expect(effects.filter(effect => effect.type === 'emitRelease').map(effect => effect.tag)).toEqual(vector.releaseTags);
    if (vector.locals) expect(effects.filter(effect => effect.type === 'emitLocalDrag').map(effect => effect.value)).toEqual(vector.locals);
    if (vector.hold === null) expect(state.hold).toBeNull();
    if (vector.holdValue !== undefined) expect(state.hold?.value).toBe(vector.holdValue);
    if (vector.holdFailed !== undefined) expect(state.hold?.failed).toBe(vector.holdFailed);
    if (vector.holding !== undefined) expect(isHolding(state, vector.inputs.at(-1)?.now ?? 0)).toBe(vector.holding);
    if (vector.queued === null) expect(state.queued).toBeNull();
    if (vector.lastSent === null) expect(state.lastSent).toBeNull();
    if (vector.wake !== undefined) expect(wakes).toContain(vector.wake);
    if (vector.display !== undefined) expect(displayedValue(state, live, vector.inputs.at(-1)?.now ?? 0)).toBe(vector.display);
  });
});
