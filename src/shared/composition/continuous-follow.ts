import { z } from 'zod/v4';
import { identifierSchema } from '../validation';

export const CONTINUOUS_FOLLOW_CAPABILITY = 'sh.continuous-follow@1';
export const FOLLOW_MODES = ['none', 'snap', 'scale'] as const;
export const FOLLOW_DISPLAYS = ['own', 'mean', 'max'] as const;
export const FOLLOW_TARGETS_MAX = 32;
export const EPS = 1e-9;
export const followPolicySchema = z.strictObject({ targets: z.array(identifierSchema).max(FOLLOW_TARGETS_MAX), mode: z.enum(FOLLOW_MODES), display: z.enum(FOLLOW_DISPLAYS) }).superRefine((value, context) => {
  if (!value.targets.length) context.addIssue({ code: 'custom', path: ['targets'], message: 'invalid_value', params: { shCode: 'invalid_value' } });
});
export type FollowMode = typeof FOLLOW_MODES[number];
export type FollowDisplay = typeof FOLLOW_DISPLAYS[number];
export type FollowPolicy = { targets: string[]; mode: FollowMode; display: FollowDisplay };
export interface ResolvedFollowPolicy { mode: FollowMode; display: FollowDisplay; targets: string[] }
export interface FollowRange { min: number; max: number; step: number }
export interface FollowChildSnapshot { id: string; min: number; max: number; step: number; start: number; shown?: number | null; enabled?: boolean; unavailable?: boolean; dragging?: boolean; range?: FollowRange; value?: number | null; participates?: boolean }
export interface FollowTargetSnapshot { id: string; range: FollowRange; value: number | null; participates: boolean; dragging: boolean }
export interface FollowSession { mode: FollowMode; parentRange: FollowRange; p0: number; lanes: { id: string; range: FollowRange; c0: number }[] }
export type FollowSessionEvent = { type: 'move' | 'release' | 'step'; value: number } | { type: 'cancel' } | { type: 'detach'; id: string };
export type FollowLaneInput = { type: 'begin'; value: number } | { type: 'move'; value: number } | { type: 'release'; value: number } | { type: 'step'; from?: number; value: number } | { type: 'cancel' };
export interface FollowLaneDispatch { target: string; input: FollowLaneInput; preview: number | null }
export const resolveFollowPolicy = (policy?: Partial<FollowPolicy> | null): ResolvedFollowPolicy => ({ mode: policy?.mode ?? 'none', display: policy?.display ?? 'own', targets: [...(policy?.targets ?? [])] });
export const isFollowConfigured = (policy?: Partial<FollowPolicy> | null): boolean => Boolean(policy && (policy.mode !== undefined || policy.display !== undefined || (policy.targets?.length ?? 0) > 0));
export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export function decimalPlaces(value: number): number {
  const [base, exponent = '0'] = String(value).toLowerCase().split('e');
  return Math.max(0, (base.split('.')[1]?.length ?? 0) - Number(exponent));
}
export function quantize(value: number, range: FollowRange): number {
  if (!(range.min < range.max) || !(range.step > 0)) return range.min;
  const clamped = Math.min(range.max, Math.max(range.min, value));
  const ratio = (clamped - range.min) / range.step;
  if (!Number.isFinite(ratio)) return clamped;
  const steps = Math.floor(ratio + .5 + EPS);
  const snapped = Math.min(range.max, Math.max(range.min, range.min + steps * range.step));
  const digits = Math.max(decimalPlaces(range.step), decimalPlaces(range.min), decimalPlaces(range.max));
  if (digits <= 100) return Math.min(range.max, Math.max(range.min, Number(snapped.toFixed(digits))));
  if (digits < 308) {
    const factor = 10 ** digits;
    const scaled = snapped * factor;
    if (Number.isFinite(scaled)) return Math.min(range.max, Math.max(range.min, Math.round(scaled) / factor));
  }
  return snapped;
}
export const snap = quantize;
export const unit = (value: number, range: FollowRange): number => range.max === range.min ? 0 : clamp01((value - range.min) / (range.max - range.min));
export const denorm = (value: number, range: FollowRange): number => range.min + (range.max - range.min) * clamp01(value);
export function mapFollowValue(mode: FollowMode, parent: FollowRange, p0: number, p: number, child: FollowRange, c0: number): number {
  if (mode === 'none') return c0;
  let value: number;
  if (mode === 'snap') value = child.min + (child.max - child.min) * unit(p, parent);
  else if (Math.abs(p - p0) <= EPS) value = c0;
  else if (p <= parent.min + EPS) value = child.min;
  else if (p >= parent.max - EPS) value = child.max;
  else if (p > p0 && parent.max - p0 > EPS) value = c0 + (child.max - c0) * ((p - p0) / (parent.max - p0));
  else if (p < p0 && p0 - parent.min > EPS) value = child.min + (c0 - child.min) * ((p - parent.min) / (p0 - parent.min));
  else value = c0;
  let result = quantize(value, child);
  if (result <= child.min + EPS && p > parent.min + EPS && (mode === 'snap' || c0 > child.min + EPS)) result = Math.min(child.max, quantize(child.min + child.step, child));
  return result;
}
export type FollowAggregateMember = { range?: FollowRange; value?: number | null; participates?: boolean; min?: number; max?: number; step?: number; shown?: number | null; start?: number; enabled?: boolean; unavailable?: boolean };
export function aggregateFollowDisplay(display: FollowDisplay, parent: FollowRange, own: number | undefined, members: readonly FollowAggregateMember[]): number | undefined {
  if (display === 'own') return own;
  const participating = members.map(member => ({ range: member.range ?? { min: member.min ?? 0, max: member.max ?? 100, step: member.step ?? 1 }, value: member.value !== undefined ? member.value : member.shown !== undefined ? member.shown : member.start, participates: member.participates ?? (member.enabled !== false && member.unavailable !== true) }))
    .filter(member => member.participates && member.value !== null && member.value !== undefined && Number.isFinite(member.value));
  if (!participating.length) return own;
  const normalized = participating.map(member => unit(member.value!, member.range));
  return quantize(denorm(display === 'mean' ? normalized.reduce((total, value) => total + value, 0) / normalized.length : Math.max(...normalized), parent), parent);
}
export function aggregateDisplay(display: FollowDisplay, parent: FollowRange, own: number | undefined, members: readonly FollowAggregateMember[]): number | undefined {
  return aggregateFollowDisplay(display, parent, own, members);
}
const target = (child: FollowChildSnapshot): FollowTargetSnapshot => ({ id: child.id, range: child.range ?? child, value: child.value !== undefined ? child.value : child.shown !== undefined ? child.shown : child.start, participates: child.participates ?? (child.enabled !== false && child.unavailable !== true), dragging: child.dragging ?? false });
export function beginFollowSession(follow: Pick<FollowPolicy, 'mode'>, parentRange: FollowRange, p0: number, targets: readonly (FollowTargetSnapshot | FollowChildSnapshot)[]): { session: FollowSession; dispatches: FollowLaneDispatch[] } {
  const session: FollowSession = { mode: follow.mode, parentRange, p0, lanes: [] };
  if (follow.mode === 'none') return { session, dispatches: [] };
  for (const entry of targets) {
    const child = 'range' in entry ? entry as FollowTargetSnapshot : target(entry);
    if (!child.participates || child.dragging || child.value === null || !Number.isFinite(child.value)) continue;
    session.lanes.push({ id: child.id, range: child.range, c0: child.value });
  }
  return { session, dispatches: session.lanes.map(lane => ({ target: lane.id, input: { type: 'begin', value: lane.c0 }, preview: lane.c0 })) };
}
export function stepFollowSession(session: FollowSession, event: FollowSessionEvent): FollowLaneDispatch[] {
  if (event.type === 'detach') {
    const index = session.lanes.findIndex(lane => lane.id === event.id);
    if (index < 0) return [];
    session.lanes.splice(index, 1);
    return [{ target: event.id, input: { type: 'cancel' }, preview: null }];
  }
  if (event.type === 'cancel') {
    const output = session.lanes.map(lane => ({ target: lane.id, input: { type: 'cancel' as const }, preview: null }));
    session.lanes = []; return output;
  }
  const output = session.lanes.map(lane => {
    const value = mapFollowValue(session.mode, session.parentRange, session.p0, event.value, lane.range, lane.c0);
    const input: FollowLaneInput = event.type === 'step' ? { type: 'step', from: lane.c0, value } : { type: event.type, value };
    return { target: lane.id, input, preview: event.type === 'move' ? value : null };
  });
  if (event.type === 'release') session.lanes = [];
  return output;
}
interface ContinuousFollowSessionAPI {
  begin(value: number, children: readonly FollowChildSnapshot[], now?: number): FollowLaneDispatch[];
  move(value: number, now?: number): FollowLaneDispatch[];
  detach(childId: string, now?: number): FollowLaneDispatch[];
  release(value: number, now?: number): FollowLaneDispatch[];
  cancel(now?: number): FollowLaneDispatch[];
}
export class ContinuousFollowSession implements ContinuousFollowSessionAPI {
  private session?: FollowSession;
  constructor(private readonly policy: Pick<FollowPolicy, 'mode'>, private readonly range: FollowRange) {}
  begin(value: number, children: readonly FollowChildSnapshot[], _now?: number) { const result = beginFollowSession(this.policy, this.range, value, children); this.session = result.session; return result.dispatches; }
  move(value: number, _now?: number) { return this.session ? stepFollowSession(this.session, { type: 'move', value }) : []; }
  detach(id: string, _now?: number) { return this.session ? stepFollowSession(this.session, { type: 'detach', id }) : []; }
  release(value: number, _now?: number) { const result = this.session ? stepFollowSession(this.session, { type: 'release', value }) : []; this.session = undefined; return result; }
  cancel(_now?: number) { const result = this.session ? stepFollowSession(this.session, { type: 'cancel' }) : []; this.session = undefined; return result; }
}
export const createContinuousFollowSession = (policy: Pick<FollowPolicy, 'mode'>, range: FollowRange): ContinuousFollowSession => new ContinuousFollowSession(policy, range);
