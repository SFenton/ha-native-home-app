import type { CommitPolicy } from '../shared/composition/continuous-commit';
import type { CompositionNode } from '../shared/composition/schema';
import type { FollowPolicy } from '../shared/composition/continuous-follow';
import { transitionField } from '../shared/composition/commit-fade';
import { commitTarget, LINKED_CALLS_PER_SECOND, recommendedFade, type CommitFacts, type CommitTarget } from './commit-presets';

export interface CommitCheck { id: string; tone: 'warning' | 'error'; text: string }
export interface CommitCallLike { domain?: string; service?: string; target?: { entity_id?: { type?: string; value?: unknown }; area_id?: unknown }; data?: unknown }
export interface CommitHouseLike { states?: ReadonlyMap<string, { deviceClass?: string; percentageStep?: number; attributes?: Record<string, unknown> }> }
export interface CommitCheckInput { policy?: CommitPolicy; domain?: string; service?: string; range?: { min: number; max: number; step: number }; facts?: CommitFacts; target?: CommitTarget }
export interface FollowLane { id: string; policy?: CommitPolicy; action?: CommitCallLike; calls?: readonly CommitCallLike[] }

export function collectActionCalls(slot: unknown): CommitCallLike[] {
  if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return [];
  const node = slot as { type?: string; domain?: string; service?: string; target?: CommitCallLike['target']; data?: unknown; cases?: { then?: unknown }[]; otherwise?: unknown; steps?: unknown[]; onSuccess?: unknown[]; onError?: { steps?: unknown[] }; options?: { steps?: unknown[] }[]; undo?: { action?: { steps?: unknown[] } } };
  if (node.type === 'call-service' || (node.domain && node.service)) return [{ domain: node.domain, service: node.service, target: node.target, data: node.data }, ...(node.onSuccess ?? []).flatMap(collectActionCalls), ...(node.onError?.steps ?? []).flatMap(collectActionCalls)];
  if (node.type === 'choose-sheet') return (node.options ?? []).flatMap(option => (option.steps ?? []).flatMap(collectActionCalls));
  if (node.type === 'sequence') return [...(node.steps ?? []), ...(node.undo?.action?.steps ?? [])].flatMap(collectActionCalls);
  if (node.type === 'conditional') {
    const out: CommitCallLike[] = [];
    for (const entry of node.cases ?? []) out.push(...collectActionCalls(entry?.then));
    if (node.otherwise) out.push(...collectActionCalls(node.otherwise));
    return out;
  }
  return [];
}

export function followLanes(follow: FollowPolicy | undefined, entries: readonly { node: CompositionNode }[]): FollowLane[] {
  if (!follow) return [];
  const byId = new Map(entries.map(entry => [entry.node.id, entry.node]));
  return follow.targets.map((id): FollowLane | undefined => {
    const node = byId.get(id);
    if (!node) return undefined;
    if (node.type === 'state-tile') {
      const calls = [...collectActionCalls(node.props.swipe?.action), ...collectActionCalls(node.props.swipe?.onDragChange)];
      return { id: node.id, policy: node.props.swipe?.commit, action: node.props.swipe?.action, calls };
    }
    if (node.type === 'bound-control' && 'kind' in node.props && node.props.kind === 'slider') {
      const action = 'action' in node ? node.action : undefined;
      const onDragChange = 'onDragChange' in node ? node.onDragChange : undefined;
      const calls = [...collectActionCalls(action), ...collectActionCalls(onDragChange)];
      return { id: node.id, policy: node.props.commit, action: action?.type === 'call-service' ? action : undefined, calls };
    }
    return { id: node.id };
  }).filter((lane): lane is FollowLane => lane !== undefined);
}

const lightCall = (call: CommitCallLike) => call.domain === 'light' && call.service === 'turn_on';
const laneCalls = (lane: FollowLane) => lane.calls ?? (lane.action ? [lane.action] : []);
const missingFade = (call: CommitCallLike, interval: number): boolean => {
  const transition = transitionField(call);
  return !transition.present || (transition.literal !== undefined && (transition.literal <= 0 || transition.literal * 1000 < interval));
};

export function followChecks({ follow, lanes, house: _house }: { follow?: FollowPolicy; lanes: readonly FollowLane[]; house?: CommitHouseLike }): CommitCheck[] {
  if (!follow || follow.mode === 'none' || !lanes.length) return [];
  const live = lanes.filter((lane): lane is FollowLane & { policy: Extract<CommitPolicy, { mode: 'live' }> } => Boolean(lane.policy && lane.policy !== 'release' && lane.policy.mode === 'live'));
  if (live.length < 2) return [];
  const total = live.reduce((sum, lane) => sum + 1000 / Math.max(1, lane.policy.intervalMs), 0);
  const missing = live.filter(lane => laneCalls(lane).some(call => lightCall(call) && missingFade(call, lane.policy.intervalMs))).length;
  const checks: CommitCheck[] = [];
  if (total > LINKED_CALLS_PER_SECOND) checks.push({ id: 'fan-out', tone: 'warning', text: `Dragging sends about ${Math.round(total)} calls a second across ${live.length} linked controls. Most hubs keep up with about ${LINKED_CALLS_PER_SECOND} calls a second across all lights. Slow the linked controls' Pace, or link fewer.` });
  if (missing) checks.push({ id: 'follow-fade', tone: 'warning', text: `${missing} linked ${missing === 1 ? 'light sends' : 'lights send'} live updates without a matching fade, which can cause uneven stepping.` });
  return checks;
}

export function commitChecksForCalls({ policy, calls, range, house, target }: { policy?: CommitPolicy; calls: readonly CommitCallLike[]; range?: { min: number; max: number; step: number }; house?: CommitHouseLike; target?: CommitTarget }): CommitCheck[] {
  if (!policy || policy === 'release') return [];
  const byId = new Map<string, CommitCheck>();
  for (const action of calls) {
    const entity = action.target?.entity_id?.value;
    const ids = Array.isArray(entity) ? entity.filter((id): id is string => typeof id === 'string') : typeof entity === 'string' ? [entity] : [];
    const states = ids.map(id => house?.states?.get(id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    const deviceClass = states.find(item => item.deviceClass === 'garage' || item.deviceClass === 'gate' || item.deviceClass === 'door')?.deviceClass ?? states[0]?.deviceClass;
    const percentageStep = states.map(item => item.percentageStep).filter((step): step is number => typeof step === 'number').reduce<number | undefined>((max, step) => max === undefined ? step : Math.max(max, step), undefined);
    const facts: CommitFacts = { deviceClass, percentageStep, entityIds: ids, group: ids.length > 1 || states.some(item => Array.isArray(item.attributes?.entity_id)) || action.target?.area_id !== undefined };
    const resolved = target && action.domain !== 'cover' && action.domain !== 'climate' ? target : commitTarget(action.domain, action.service, facts);
    for (const check of commitChecks({ policy, domain: action.domain, service: action.service, range, facts, target: resolved })) {
      const prev = byId.get(check.id);
      if (!prev || (prev.tone !== 'error' && check.tone === 'error')) byId.set(check.id, check);
    }
    if (policy.mode === 'live' && lightCall(action) && (resolved === 'light' || resolved === 'group') && missingFade(action, policy.intervalMs)) {
      const transition = transitionField(action), suggested = recommendedFade(resolved, policy);
      if (transition.present && transition.literal !== undefined && transition.literal > 0) {
        if (!byId.has('fade')) byId.set('fade', { id: 'fade', tone: 'warning', text: `The fade (${transition.literal}s) ends before the next update (${policy.intervalMs}ms), so the light steps. Use about ${suggested}s.` });
      } else if (!byId.has('fade')) byId.set('fade', { id: 'fade', tone: 'warning', text: `Each update jumps. Add a Fade of about ${suggested}s so the light glides between updates.` });
    }
  }
  return [...byId.values()];
}

export function commitChecks({ policy, domain, service, range, facts = {}, target = commitTarget(domain, service, facts) }: CommitCheckInput): CommitCheck[] {
  if (!policy || policy === 'release') return [];
  const checks: CommitCheck[] = [];
  if (target === 'cover') {
    if (['door', 'garage', 'gate'].includes(facts.deviceClass ?? '')) checks.push({ id: 'door', tone: 'error', text: 'This door can open while you drag. Use When Released.' });
    else checks.push({ id: 'cover', tone: 'warning', text: 'Covers can move while you drag. Prefer When Paused or When Released.' });
  }
  if (policy.mode !== 'live') return checks;
  if (target === 'light' && (policy.intervalMs < 250 || (policy.minDelta !== undefined && policy.minDelta < 5))) checks.push({ id: 'light', tone: 'warning', text: 'A light can be overwhelmed. Use at least 250ms and a minimum change of 5.' });
  if (target === 'group') checks.push({ id: 'group', tone: 'warning', text: 'A group expands to every light inside it. Keep a group to about 1 call per second.' });
  if (target === 'fan' && facts.percentageStep && range && range.step < facts.percentageStep) checks.push({ id: 'fan', tone: 'warning', text: `This fan advances by ${facts.percentageStep}. Set Step to at least that value.` });
  if (target === 'climate') checks.push({ id: 'climate', tone: 'warning', text: 'Climate calls can be costly. Prefer When Released.' });
  return checks;
}
