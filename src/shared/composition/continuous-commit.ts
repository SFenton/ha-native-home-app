import { z } from 'zod/v4';
import { identifierSchema as id } from '../validation';
import { callServiceSchema, predicateSchema } from './expression';
import { localValueSchema } from './shell';
import type { CallService } from './schema';
import { revertMs } from './action-schema';

export const CONTINUOUS_COMMIT_CAPABILITY = 'sh.continuous-commit@1';
export const COMMIT_INTERVAL = { min: 100, max: 2000 } as const;
export const COMMIT_QUIET = { min: 150, max: 3000 } as const;
export const STEP_QUIET_MS = 400;
export const HOLD_MS = 4000;

export type CommitPolicy = 'release' | { mode: 'live'; intervalMs: number; every?: 'step' | 'detent'; minDelta?: number } | { mode: 'settle'; quietMs: number };
const object = z.strictObject;
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const commitValue = z.unknown().superRefine((value, ctx) => {
  const issue = (path: string[], code: string) => ctx.addIssue({ code: 'custom', path, message: code, params: { shCode: code } });
  if (value === undefined) { issue([], 'missing_required'); return; }
  if (typeof value === 'string') { if (value !== 'release') issue([], 'unknown_variant'); return; }
  if (!record(value)) { issue([], 'invalid_value'); return; }
  if (!Object.hasOwn(value, 'mode')) { issue(['mode'], 'missing_required'); return; }
  if (typeof value.mode !== 'string') { issue(['mode'], 'invalid_value'); return; }
  if (value.mode !== 'live' && value.mode !== 'settle') { issue(['mode'], 'unknown_variant'); return; }
  const live = value.mode === 'live', keys = live ? ['mode', 'intervalMs', 'every', 'minDelta'] : ['mode', 'quietMs'];
  for (const key of Object.keys(value)) if (!keys.includes(key)) issue([key], 'unknown_field');
  const key = live ? 'intervalMs' : 'quietMs', limits = live ? COMMIT_INTERVAL : COMMIT_QUIET;
  if (!Object.hasOwn(value, key)) issue([key], 'missing_required');
  else {
    const number = value[key];
    if (typeof number !== 'number' || !Number.isFinite(number)) issue([key], 'invalid_value');
    else {
      if (!Number.isInteger(number)) issue([key], 'invalid_value');
      if (number < limits.min || number > limits.max) issue([key], 'limit_exceeded');
    }
  }
  if (live && value.every !== undefined && value.every !== 'step' && value.every !== 'detent') issue(['every'], 'unknown_variant');
  if (live && value.minDelta !== undefined) {
    const delta = value.minDelta;
    if (typeof delta !== 'number' || !Number.isFinite(delta) || delta <= 0) issue(['minDelta'], 'invalid_value');
    else if (delta > 1_000_000) issue(['minDelta'], 'limit_exceeded');
  }
});
export const commitPolicySchema = commitValue.nonoptional() as z.ZodType<CommitPolicy>;

export const controlLocalValueSchema = z.discriminatedUnion('type', [...localValueSchema.options, object({ type: z.literal('control'), stopper: id.optional() })]);
export const continuousSetLocalSchema = object({ type: z.literal('set-local'), stateId: id, value: controlLocalValueSchema });
export const continuousLeafActionSchema = z.union([callServiceSchema, continuousSetLocalSchema]);
export const conditionalContinuousActionSchema = object({
  type: z.literal('conditional'), cases: z.array(object({ when: predicateSchema, then: continuousLeafActionSchema })).min(1).max(16),
  otherwise: z.union([continuousLeafActionSchema, object({ type: z.literal('none') })]),
});
export const continuousActionSlotSchema = z.union([continuousLeafActionSchema, conditionalContinuousActionSchema]);
export type ContinuousActionSlot = z.infer<typeof continuousActionSlotSchema>;
export type ContinuousLeafAction = z.infer<typeof continuousLeafActionSchema>;

export interface Config { policy: CommitPolicy; min: number; max: number; step: number; detent?: number; holdMs?: number; hasZeroAction: boolean; hasAction: boolean; hasDragCall: boolean }
export interface Unit { attempt: number; value: number; use: 'action' | 'zero'; isFinal: boolean; includeDragCall: boolean; tag?: string }
interface Hold { value: number; until: number; failed: boolean }
export interface State {
  phase: 'idle' | 'drag' | 'burst'; start: number; shown: number; lastLive: number; activeTag?: string; anySent: boolean; sent: number[]; priorHold: { hold: Hold; sent: number[]; start: number | null } | null; lastSent: number | null; lastSentAt: number | null;
  lastSubmitted: number | null; due: number | null; quietAt: number | null; burstEndAt: number | null;
  inFlight: Unit | null; queued: Unit | null; hold: Hold | null; attempt: number; step: number;
  /** The zero window's dwell: when the finger entered the window (null = outside it) and whether the dwell's zero already fired. */
  zeroSince: number | null; zeroFired: boolean;
}
export type Input = { type: 'begin'; value: number; now: number; tag?: string } | { type: 'step'; value: number; now: number; tag?: string; from?: number } | { type: 'move' | 'release' | 'liveUpdated'; value: number; now: number } |
  { type: 'cancel' | 'wake'; now: number } | { type: 'finished'; attempt: number; ok: boolean; now: number };
export type Effect = { type: 'emitLocalDrag' | 'emitRelease'; value: number; tag?: string } | ({ type: 'startCall' } & Unit);
export interface Result { state: State; effects: Effect[]; wakeAt: number | null }
export const initialState = (value = 0): State => ({ phase: 'idle', start: value, shown: value, lastLive: value, anySent: false, sent: [], priorHold: null, lastSent: null, lastSentAt: null,
  lastSubmitted: null, due: null, quietAt: null, burstEndAt: null, inFlight: null, queued: null, hold: null, attempt: 0, step: 1, zeroSince: null, zeroFired: false });
const same = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && a === b;
const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;
const atBound = (v: number, bound: number, step: number) => Math.abs(v - bound) < Math.min(1e-6, step / 2);
/**
 * The bottom of a drag is a target zone, not a point. The value under a finger is the tile's full width mapped across
 * the range and snapped to the step, so the mapped minimum is a sub-pixel target, the band's visual edge sits a few
 * points in from it, and a finger "at the bottom" lands one to a few steps short of it. A release within this window
 * of the minimum reads as the minimum — the zero action — so the drag's bottom is where the zero action fires,
 * whatever point of the bottom the finger landed on. The window never falls below one step: the smallest nonzero
 * value is the least a release near the minimum can give up to the zone.
 */
export const zeroWindow = (config: Config): number => Math.max(config.step, 0.05 * (config.max - config.min));
const atZero = (v: number, config: Config) => v <= config.min + zeroWindow(config) + 1e-9;
const hasCall = (c: Config) => c.hasAction || c.hasDragCall;
const clampMidDrag = (v: number, c: Config) => c.hasZeroAction && atBound(v, c.min, c.step) ? Math.min(c.max, c.min + c.step) : v;
const onDetent = (v: number, c: Config) => c.detent == null || atBound(v, c.min, c.step) || atBound(v, c.max, c.step) || near((v - c.min) / c.detent, Math.round((v - c.min) / c.detent), 1e-6);
/**
 * The zero window's dwell: a hold inside it must last one mid-drag cadence — the live interval, or the settle's quiet —
 * before the zero action fires while the finger is still down. A release-only policy has no mid-drag cadence: there the
 * zero fires on release alone, and no dwell exists.
 */
const dwellMs = (p: CommitPolicy): number | null => (typeof p === 'string' ? null : p.mode === 'live' ? p.intervalMs : p.quietMs);
export function holdMsFor(call?: CallService): number {
  return call?.optimistic?.map(revertMs).find(value => value !== undefined) ?? HOLD_MS;
}
export function confirms(s: State, live: number, hold: number, step: number): boolean {
  const exact = step / 2;
  if (Math.abs(live - hold) <= exact) return true;
  return step <= 1 && Math.abs(live - hold) <= step * (1 + 1e-9) &&
    [s.start, ...s.sent].filter(value => Math.abs(value - hold) > exact).every(value => Math.abs(live - value) > exact);
}
export function isHolding(s: State, now: number): boolean {
  return s.inFlight !== null || s.queued !== null || Boolean(s.hold && !s.hold.failed && now < s.hold.until);
}
export function displayedValue(s: State, live: number, now: number): number {
  if (s.phase !== 'idle') return s.shown;
  if (s.inFlight || s.queued) return s.hold?.value ?? s.queued?.value ?? s.inFlight!.value;
  return s.hold && !s.hold.failed && now < s.hold.until && !confirms(s, live, s.hold.value, s.step) ? s.hold.value : live;
}
export function wakeAt(s: State, p: CommitPolicy): number | null {
  const dwell = dwellMs(p);
  const values = [
    (s.phase === 'drag' || s.phase === 'burst') && typeof p !== 'string' && p.mode === 'live' && s.due !== null && s.lastSentAt !== null ? s.lastSentAt + p.intervalMs : null,
    s.phase === 'drag' && typeof p !== 'string' && p.mode === 'settle' ? s.quietAt : null,
    s.phase === 'burst' ? s.burstEndAt : null,
    s.phase === 'idle' && s.hold && !s.hold.failed ? s.hold.until : null,
    (s.phase === 'drag' || s.phase === 'burst') && s.zeroSince !== null && !s.zeroFired && dwell !== null ? s.zeroSince + dwell : null,
  ].filter((value): value is number => value !== null);
  return values.length ? Math.min(...values) : null;
}
export function step(previous: State, input: Input, config: Config): Result {
  const s = { ...previous, step: config.step, sent: [...previous.sent], priorHold: previous.priorHold ? { ...previous.priorHold, sent: [...previous.priorHold.sent] } : null, hold: previous.hold ? { ...previous.hold } : null, inFlight: previous.inFlight ? { ...previous.inFlight } : null, queued: previous.queued ? { ...previous.queued } : null };
  const effects: Effect[] = [], p = config.policy, holdMs = config.holdMs ?? HOLD_MS;
  const emit = (unit: Unit) => { s.inFlight = unit; s.priorHold = null; s.sent.push(unit.value); effects.push({ type: 'startCall', ...unit }); };
  const submit = (value: number, use: Unit['use'], isFinal: boolean, includeDragCall: boolean) => {
    if (use === 'zero' ? !config.hasZeroAction : !hasCall(config)) return;
    s.lastSent = value;
    const unit: Unit = { attempt: s.attempt + 1, value, use, isFinal, includeDragCall, ...(s.activeTag !== undefined ? { tag: s.activeTag } : {}) };
    if (s.inFlight) {
      if (same(s.inFlight.value, value) && s.inFlight.use === use && s.inFlight.tag === s.activeTag) {
        if (isFinal) s.inFlight.isFinal = true;
        if (includeDragCall) s.inFlight.includeDragCall = true;
        if (s.queued && (!s.queued.isFinal || isFinal)) s.queued = null;
        return;
      }
      if (s.queued && same(s.queued.value, value) && s.queued.use === use && s.queued.tag === s.activeTag) {
        if (isFinal) s.queued.isFinal = true;
        if (includeDragCall) s.queued.includeDragCall = true;
        return;
      }
      if (isFinal || !s.queued?.isFinal) { s.queued = unit; s.attempt = unit.attempt; }
      return;
    }
    s.attempt = unit.attempt; emit(unit);
  };
  const setShown = (v: number) => { if (same(v, s.shown)) return; s.shown = v; effects.push({ type: 'emitLocalDrag', value: v, ...(s.activeTag !== undefined ? { tag: s.activeTag } : {}) }); };
  const reset = () => { s.due = null; s.quietAt = null; s.burstEndAt = null; };
  const restore = () => {
    const prior = s.priorHold;
    if (prior && input.now < prior.hold.until && !confirms({ ...s, start: prior.start ?? s.start, sent: prior.sent }, s.lastLive, prior.hold.value, s.step)) {
      s.hold = prior.hold; s.sent = [...prior.sent]; s.start = prior.start ?? s.start; s.shown = prior.hold.value; s.phase = 'idle'; s.priorHold = null;
    } else s.priorHold = null;
  };
  const flush = (value: number) => {
    if (same(value, s.lastSent)) return;
    submit(value, 'action', false, config.hasDragCall); s.lastSent = value; s.lastSentAt = input.now; s.anySent = true;
  };
  const release = (v: number) => {
    if (same(v, s.start) && !s.anySent) { if (!s.inFlight) restore(); reset(); s.phase = 'idle'; return; }
    const zero = config.hasZeroAction && atZero(v, config);
    // A release within the zero window reads as the minimum: the call, the emitted release and the hold all carry the
    // true zero, so the optimistic face says the zero word at once and the house's confirmation of the minimum clears it.
    const value = zero ? config.min : v;
    setShown(value);
    const sends = zero || hasCall(config);
    if (sends) {
      // A dwell-fired zero is already the light's commanded state: with nothing pending, the release confirms the zero
      // locally (the emitted release and the hold carry it) instead of firing a redundant second zero call. A zero
      // still in flight or queued takes the final through submit's dedup below.
      const zeroDone = zero && s.zeroFired && same(s.lastSent, config.min) && !s.inFlight && !s.queued;
      if (!zeroDone && (zero || !same(value, s.lastSent))) submit(value, zero ? 'zero' : 'action', true, !zero && !config.hasAction && config.hasDragCall);
      else if (s.queued) { s.queued.isFinal = true; if (!config.hasAction && config.hasDragCall) s.queued.includeDragCall = true; }
      else if (s.inFlight) { s.inFlight.isFinal = true; if (!config.hasAction && config.hasDragCall) s.inFlight.includeDragCall = true; }
    }
    if (!same(value, s.start)) effects.push({ type: 'emitRelease', value, ...(s.activeTag !== undefined ? { tag: s.activeTag } : {}) });
    s.hold = sends ? { value, until: input.now + holdMs, failed: false } : null;
    reset(); s.phase = 'idle';
  };
  const move = (v: number) => {
    if (same(v, s.shown)) return;
    setShown(v);
    // The zero window's dwell clock: entering the window starts it, leaving it resets it (and re-arms the zero for the
    // next hold). A transient dip in and out of the window never dwells — the light never blinks off for it.
    if (config.hasZeroAction) {
      if (atZero(v, config)) { if (s.zeroSince === null) s.zeroSince = input.now; }
      else { s.zeroSince = null; s.zeroFired = false; }
    }
    if (!hasCall(config)) return;
    if (same(v, s.start) && !s.anySent) { s.due = null; return; }
    if (typeof p !== 'string' && p.mode === 'live') {
      const value = clampMidDrag(v, config);
      const minDeltaTol = p.minDelta !== undefined ? Math.min(1e-9, p.minDelta * 1e-6) : 0;
      if ((p.every === 'detent' && !onDetent(value, config)) || (p.minDelta !== undefined && Math.abs(value - (s.lastSent ?? s.start)) < p.minDelta - minDeltaTol) || same(value, s.lastSent)) { s.due = null; return; }
      if (s.lastSentAt === null || input.now - s.lastSentAt >= p.intervalMs) { flush(value); s.due = null; }
      else s.due = value;
    } else if (typeof p !== 'string' && p.mode === 'settle') s.quietAt = input.now + p.quietMs;
  };
  switch (input.type) {
    case 'begin':
      if (s.phase === 'burst') release(s.shown);
      const tag = input.tag ?? s.activeTag;
      const prior = s.hold && !s.hold.failed && input.now < s.hold.until && s.activeTag === tag ? { hold: s.hold, sent: [...s.sent], start: s.start } : null;
      Object.assign(s, { phase: 'drag', start: input.value, shown: input.value, activeTag: tag, anySent: false, sent: [], priorHold: prior, lastSent: null, lastSubmitted: null, due: null, quietAt: null, burstEndAt: null, hold: null,
        zeroSince: config.hasZeroAction && atZero(input.value, config) ? input.now : null, zeroFired: false });
      break;
    case 'move': if (s.phase === 'drag' || s.phase === 'burst') move(input.value); break;
    case 'release': release(input.value); break;
    case 'cancel':
      reset(); if (s.queued && !s.queued.isFinal) s.queued = null;
      if (!s.anySent && !s.inFlight) restore();
      const transmitted = s.inFlight?.value ?? s.lastSubmitted;
      if (hasCall(config) && transmitted != null) { s.hold = { value: transmitted, until: input.now + holdMs, failed: false }; s.shown = transmitted; }
      else if (!s.hold) s.shown = s.start;
      s.phase = 'idle'; break;
    case 'step':
      if (s.phase === 'burst' && input.tag !== undefined && s.activeTag !== input.tag) release(s.shown);
      if (s.phase === 'idle') {
        const start = input.from ?? s.shown;
        Object.assign(s, { phase: 'burst', start, shown: start, activeTag: input.tag ?? s.activeTag, anySent: false, sent: [], lastSent: null, lastSubmitted: null, hold: null,
          zeroSince: config.hasZeroAction && atZero(start, config) ? input.now : null, zeroFired: false });
      }
      move(input.value); s.burstEndAt = input.now + (typeof p !== 'string' && p.mode === 'settle' ? p.quietMs : STEP_QUIET_MS); break;
    case 'wake':
      if ((s.phase === 'drag' || s.phase === 'burst') && config.hasZeroAction && !s.zeroFired && s.zeroSince !== null) {
        const dwell = dwellMs(p);
        if (dwell !== null && input.now >= s.zeroSince + dwell) {
          // A sustained hold at the bottom is the drag's zero target: after one mid-drag cadence inside the window the
          // zero action fires while the finger is still down — the house no longer waits for the release to turn off.
          // The stale due/quiet goes with it: the zero is the last thing the drag commanded, so the next wake must not
          // flush a brighter value behind it. The face snaps to the true zero — the zero word — and the release still
          // decides the final: a pending zero takes it, one already fired and delivered is not sent again.
          s.zeroFired = true;
          s.due = null; s.quietAt = null;
          submit(config.min, 'zero', false, false);
          s.lastSentAt = input.now; s.anySent = true; // submit carries lastSent = the minimum
          setShown(config.min);
        }
      }
      if (s.phase === 'drag' && typeof p !== 'string' && p.mode === 'live' && s.due !== null && (s.lastSentAt === null || input.now >= s.lastSentAt + p.intervalMs)) { flush(s.due); s.due = null; }
      if (s.phase === 'drag' && typeof p !== 'string' && p.mode === 'settle' && s.quietAt !== null && input.now >= s.quietAt) {
        const value = clampMidDrag(s.shown, config);
        if (!same(value, s.lastSent) && (!same(s.shown, s.start) || s.anySent)) flush(value);
        s.quietAt = null;
      }
      if (s.phase === 'burst') {
        if (typeof p !== 'string' && p.mode === 'live' && s.due !== null && (s.lastSentAt === null || input.now >= s.lastSentAt + p.intervalMs)) { flush(s.due); s.due = null; }
        if (s.burstEndAt !== null && input.now >= s.burstEndAt) release(s.shown);
      }
      if (s.phase === 'idle' && s.hold && input.now >= s.hold.until) { s.hold = null; s.sent = []; s.shown = s.lastLive; }
      break;
    case 'liveUpdated':
      s.lastLive = input.value;
      if (s.priorHold && (input.now >= s.priorHold.hold.until || confirms({ ...s, start: s.priorHold.start ?? s.start, sent: s.priorHold.sent }, input.value, s.priorHold.hold.value, s.step))) s.priorHold = null;
      if (s.phase === 'idle' && s.hold && !s.hold.failed && confirms(s, input.value, s.hold.value, s.step)) { s.hold = null; s.sent = []; }
      if (s.phase === 'idle' && !s.inFlight && !s.queued && (!s.hold || s.hold.failed || input.now >= s.hold.until)) s.shown = input.value;
      break;
    case 'finished': {
      if (s.inFlight?.attempt !== input.attempt) break;
      const done = s.inFlight;
      s.inFlight = null;
      if (input.ok) { s.lastSubmitted = done.value; if (s.queued) { const queued = s.queued; s.queued = null; emit(queued); } }
      else if (s.queued?.isFinal) { const queued = s.queued; s.queued = null; emit(queued); }
      else {
        s.queued = null;
        if (s.phase === 'drag' || s.phase === 'burst') s.lastSent = null;
        else if (!done.isFinal && s.lastSubmitted !== null && !same(s.lastSubmitted, done.value)) {
          if (confirms(s, s.lastLive, s.lastSubmitted, s.step)) { s.hold = null; s.sent = []; s.shown = s.lastLive; }
          else { s.hold = { value: s.lastSubmitted, until: input.now + holdMs, failed: false }; s.shown = s.lastSubmitted; }
        } else if (s.hold) { s.hold.failed = true; s.shown = s.lastLive; }
      }
      break;
    }
  }
  return { state: s, effects, wakeAt: wakeAt(s, p) };
}
