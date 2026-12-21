import type { CommitPolicy } from '../shared/composition/continuous-commit';
import { commitTarget, type CommitFacts, type CommitTarget } from './commit-presets';

export interface CommitCheck { id: string; tone: 'warning' | 'error'; text: string }
export interface CommitCallLike { domain?: string; service?: string; target?: { entity_id?: { value?: unknown }; area_id?: unknown } }
export interface CommitHouseLike { states?: ReadonlyMap<string, { deviceClass?: string; percentageStep?: number; attributes?: Record<string, unknown> }> }
export interface CommitCheckInput { policy?: CommitPolicy; domain?: string; service?: string; range?: { min: number; max: number; step: number }; facts?: CommitFacts; target?: CommitTarget }

export function collectActionCalls(slot: unknown): CommitCallLike[] {
  if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return [];
  const node = slot as { type?: string; domain?: string; service?: string; target?: CommitCallLike['target']; cases?: { then?: unknown }[]; otherwise?: unknown };
  if (node.type === 'call-service' || (node.domain && node.service)) return [{ domain: node.domain, service: node.service, target: node.target }];
  if (node.type === 'conditional') {
    const out: CommitCallLike[] = [];
    for (const entry of node.cases ?? []) out.push(...collectActionCalls(entry?.then));
    if (node.otherwise) out.push(...collectActionCalls(node.otherwise));
    return out;
  }
  return [];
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
  if (target === 'group') checks.push({ id: 'group', tone: 'warning', text: 'A group fans out to each light; hubs usually handle about one call per second.' });
  if (target === 'fan' && facts.percentageStep && range && range.step < facts.percentageStep) checks.push({ id: 'fan', tone: 'warning', text: `This fan advances by ${facts.percentageStep}. Set Step to at least that value.` });
  if (target === 'climate') checks.push({ id: 'climate', tone: 'warning', text: 'Climate calls can be costly. Prefer When Released.' });
  return checks;
}
