import type { CommitPolicy } from '../shared/composition/continuous-commit';

export type CommitTarget = 'light' | 'group' | 'fan' | 'climate' | 'dial' | 'cover' | 'volume' | 'custom';
export interface CommitFacts { deviceClass?: string; percentageStep?: number; entityIds?: readonly string[]; group?: boolean }
export function commitTarget(domain?: string, service?: string, facts: CommitFacts = {}): CommitTarget {
  if (domain === 'light') return facts.group || (facts.entityIds?.length ?? 0) > 1 ? 'group' : 'light';
  if (domain === 'fan') return 'fan';
  if (domain === 'climate') return 'climate';
  if (domain === 'cover') return 'cover';
  if (domain === 'media_player' && service === 'volume_set') return 'volume';
  return 'custom';
}
export function commitPreset(target: CommitTarget, site: 'swipe' | 'dial' | 'slider' = 'swipe'): CommitPolicy {
  if (target === 'volume') return { mode: 'live', intervalMs: 200 };
  return 'release';
}
export function recommendedCommit(target: CommitTarget, site: 'swipe' | 'dial' | 'slider' = 'swipe'): CommitPolicy | undefined {
  switch (target) {
    case 'light': return { mode: 'live', intervalMs: 300, minDelta: 5 };
    case 'group': return { mode: 'live', intervalMs: 1000, minDelta: 10 };
    case 'fan': return { mode: 'live', intervalMs: 600, every: 'step' };
    case 'climate': return undefined;
    case 'dial': return { mode: 'live', intervalMs: 250 };
    case 'cover': return { mode: 'settle', quietMs: 800 };
    case 'volume': return { mode: 'live', intervalMs: 200 };
    default: return { mode: 'live', intervalMs: 300 };
  }
}
export function commitSummary(policy: CommitPolicy | undefined, zero = false): string {
  const ending = zero ? ' Letting go at 0% turns it off.' : '';
  if (!policy || policy === 'release') return `Sends once when you let go.${ending}`;
  if (policy.mode === 'settle') return `Sends after a ${policy.quietMs / 1000}s pause, then once more when you let go.${ending}`;
  return `Sends at most every ${policy.intervalMs / 1000}s while you drag, then once more when you let go.${ending}`;
}
