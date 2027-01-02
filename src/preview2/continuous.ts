import { useEffect, useRef, useState } from 'react';
import { evaluatePredicate } from '../shared/composition/evaluator';
import type { CallService, CompositionActionSlot } from '../shared/composition/schema';
import type { ContinuousActionSlot, ContinuousLeafAction, Config, Input, State } from '../shared/composition/continuous-commit';
import { displayedValue, initialState, isHolding, step, wakeAt as deadline } from '../shared/composition/continuous-commit';
import type { Json } from '../shared/types';
import { useRender } from './render-context';

type Slot = ContinuousActionSlot | undefined;
export function continuousLeaf(slot: Slot, predicate: (value: Extract<ContinuousActionSlot, { type: 'conditional' }>['cases'][number]['when']) => boolean): ContinuousLeafAction | undefined {
  if (!slot) return undefined;
  if (slot.type !== 'conditional') return slot;
  for (const entry of slot.cases) if (predicate(entry.when)) return entry.then;
  return slot.otherwise.type === 'none' ? undefined : slot.otherwise;
}
export function hasContinuousCall(slot: Slot): boolean {
  return slot?.type === 'call-service' || (slot?.type === 'conditional' && (slot.cases.some(item => item.then.type === 'call-service') || slot.otherwise.type === 'call-service')) || false;
}
export function useContinuousCommit({ site, config, live, slots, execute, values, suppressed }: {
  site: string; config: Config; live: number | undefined; slots?: { onDragChange?: Slot; onRelease?: Slot };
  execute?: (value: number, use: 'action' | 'zero', values?: Record<string, Json>, onComplete?: (ok: boolean) => void, tag?: string) => void;
  values?: (tag?: string, value?: number) => Record<string, Json>;
  suppressed?: () => boolean;
}) {
  const render = useRender();
  const state = useRef<State>(initialState(live));
  const [, redraw] = useState(0);
  const latest = useRef({ config, live, slots, execute, render, values, suppressed });
  latest.current = { config, live, slots, execute, render, values, suppressed };
  const dispatch = (leaf: ContinuousLeafAction | undefined, value: number, values?: Record<string, Json>, complete?: (ok: boolean) => void) => {
    if (!leaf) { complete?.(true); return; }
    if (leaf.type === 'set-local') {
      if (leaf.value.type === 'control') latest.current.render.run({ type: 'set-local', stateId: leaf.stateId, value: { type: 'number', value: leaf.value.stopper ? Number(values?.[leaf.value.stopper] ?? value) : value } });
      else latest.current.render.run({ type: 'set-local', stateId: leaf.stateId, value: leaf.value });
      complete?.(true); return;
    }
    const context = latest.current.render;
    if (context.dispatch) context.dispatch(leaf, value, context.scope, values, complete, site);
    else { context.run(leaf, value, context.scope, values); complete?.(true); }
  };
  const selected = (slot: Slot) => continuousLeaf(slot, predicate => evaluatePredicate(predicate, latest.current.render.env) === 'yes');
  const send = (input: Input) => {
    const current = latest.current, config = current.suppressed?.() ? { ...current.config, hasAction: false, hasZeroAction: false, hasDragCall: false } : current.config;
    const result = step(state.current, input, config);
    state.current = result.state;
    for (const effect of result.effects) {
      if (latest.current.suppressed?.()) continue;
      if (effect.type === 'emitLocalDrag') {
        const leaf = selected(current.slots?.onDragChange);
        if (leaf?.type === 'set-local') dispatch(leaf, effect.value, current.values?.(effect.tag, effect.value));
      } else if (effect.type === 'startCall') {
        const done = (ok: boolean) => send({ type: 'finished', attempt: effect.attempt, ok, now: Date.now() });
        const leaf = effect.includeDragCall ? selected(current.slots?.onDragChange) : undefined;
        const hasPrimary = (effect.use === 'zero' ? current.config.hasZeroAction : current.config.hasAction) && Boolean(current.execute);
        const hasDrag = leaf?.type === 'call-service';
        if (!hasPrimary && !hasDrag) done(true);
        else {
          let pending = (hasPrimary ? 1 : 0) + (hasDrag ? 1 : 0), allOk = true;
          const finish = (ok: boolean) => { allOk = allOk && ok; pending -= 1; if (pending === 0) done(allOk); };
          const payload = current.values?.(effect.tag, effect.value);
          if (hasPrimary) current.execute!(effect.value, effect.use, payload, finish, effect.tag);
          if (hasDrag) dispatch(leaf, effect.value, payload, finish);
        }
      } else {
        const leaf = selected(current.slots?.onRelease);
        if (leaf) dispatch(leaf, effect.value, current.values?.(effect.tag, effect.value));
      }
    }
    redraw(n => n + 1);
  };
  const syncLive = (live: number | undefined) => {
    if (live !== undefined && live !== state.current.lastLive) send({ type: 'liveUpdated', value: live, now: Date.now() });
  };
  const current = state.current;
  const wake = deadline(current, config.policy);
  useEffect(() => {
    if (wake === null) return;
    const timer = setTimeout(() => send({ type: 'wake', now: Date.now() }), Math.max(0, wake - Date.now()));
    return () => clearTimeout(timer);
  }, [wake]);
  useEffect(() => { if (live !== undefined) send({ type: 'liveUpdated', value: live, now: Date.now() }); }, [live]);
  return { state: current, shown: live === undefined ? undefined : displayedValue(current, live, Date.now()),
    displayedNow: () => latest.current.live === undefined ? undefined : displayedValue(state.current, latest.current.live, Date.now()),
    isHoldingNow: () => isHolding(state.current, Date.now()),
    isDraggingNow: () => state.current.phase === 'drag' || state.current.phase === 'burst',
    begin: (value: number, tag?: string) => send({ type: 'begin', value, now: Date.now(), ...(tag !== undefined ? { tag } : {}) }), move: (value: number) => send({ type: 'move', value, now: Date.now() }),
    release: (value: number, live?: number) => { syncLive(live ?? latest.current.live); send({ type: 'release', value, now: Date.now() }); },
    cancel: (live?: number) => { syncLive(live ?? latest.current.live); send({ type: 'cancel', now: Date.now() }); },
    step: (value: number, tag?: string, from?: number) => send({ type: 'step', value, now: Date.now(), ...(tag !== undefined ? { tag } : {}), ...(from !== undefined ? { from } : {}) }),
    site };
}
export type ContinuousCall = CallService;
export type ContinuousSlot = CompositionActionSlot;
