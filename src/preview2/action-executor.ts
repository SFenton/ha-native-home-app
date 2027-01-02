import type { Json } from '../shared/types';
import { ActionEngine, ActionError, type ActionHost } from '../shared/composition/action-engine';
import { GenericOptimisticStore } from '../shared/composition/optimistic-store';
import type { LocalValue } from '../shared/composition/shell';
import type { ResolvedCall } from './projections';
import { localSample } from '../shared/http-preview';

export const SEND_USE_CALLS_TO_HOME_ASSISTANT = false as boolean;
export type ActionOutcomeMode = 'auto' | 'reject' | 'timeout' | 'silent';
export function deliverCall(_call: ResolvedCall): 'simulated' {
  if (SEND_USE_CALLS_TO_HOME_ASSISTANT) throw new Error('Sending Use-mode calls to Home Assistant is not built; this flag must stay off.');
  return 'simulated';
}
export function createPreviewActionEngine(options: { mode?: ActionOutcomeMode | (() => ActionOutcomeMode); delayMs?: number; onChange?(): void; local?(id: string): Json | undefined; setLocal?(id: string, value: Json): void; field?: ActionHost['field']; environment?: ActionHost['environment']; liveEnvironment?: ActionHost['liveEnvironment']; target?(id: string): string | undefined; navigate?: ActionHost['navigate']; confirm?: ActionHost['confirm']; choose?: ActionHost['choose']; failure?: ActionHost['failure']; refresh?: ActionHost['refresh']; pipelineKey?: ActionHost['pipelineKey']; rows?: (sourceId: string) => readonly Json[]; player?: ActionHost['player']; onCall?(call: ResolvedCall, id: string): void }) {
  if (SEND_USE_CALLS_TO_HOME_ASSISTANT) throw new Error('Sending Use-mode calls to Home Assistant is not built; this flag must stay off.');
  const store = new GenericOptimisticStore({ now: () => Date.now(), later: (ms, fn) => { const timer = setTimeout(fn, ms); return () => clearTimeout(timer); }, changed: options.onChange, local: id => { const val = options['local']?.(id); return typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' ? { type: typeof val, value: val } as LocalValue : undefined; }, setLocal: (id, value) => options.setLocal?.(id, value.value), rows: options.rows });
  const known = new Set(['turn_on', 'turn_off', 'toggle', 'lock', 'unlock', 'open_cover', 'close_cover', 'stop_cover', 'set_cover_position', 'select_option', 'set_percentage', 'volume_set', 'set_temperature', 'set_hvac_mode', 'set_fan_mode', 'alarm_arm_home', 'alarm_arm_away', 'alarm_arm_night', 'alarm_disarm']);
  const engine = new ActionEngine({
    environment: options.environment, liveEnvironment: options.liveEnvironment, target: options.target, navigate: options.navigate, confirm: options.confirm, choose: options.choose, failure: options.failure, refresh: options.refresh, pipelineKey: options.pipelineKey, player: options.player,
    local: options['local'], setLocal: options.setLocal, field: options.field, notify: options.onChange,
    async http(call) {
      const mode = typeof options.mode === 'function' ? options.mode() : options.mode ?? 'auto';
      if (mode === 'reject') throw new ActionError('rejected');
      if (mode === 'timeout' || mode === 'silent') return new Promise(() => {});
      if (options.delayMs) await new Promise(resolve => setTimeout(resolve, options.delayMs));
      return localSample(call.requestId) ?? {};
    },
    async call(call) {
      const mode = typeof options.mode === 'function' ? options.mode() : options.mode ?? 'auto';
      if (mode === 'reject') throw new ActionError('rejected');
      if (mode === 'timeout') return new Promise(() => {});
      if (mode === 'silent' || mode === 'auto' && !known.has(call.service.split('.')[1])) return new Promise(() => {});
      if (options.delayMs) await new Promise(resolve => setTimeout(resolve, options.delayMs));
      const [domain, service] = call.service.split('.'), target = call.target && typeof call.target === 'object' && !Array.isArray(call.target) ? call.target.entity_id : undefined;
      const ids = (Array.isArray(target) ? target : [target]).filter((id): id is string => typeof id === 'string');
      const data = call.data && typeof call.data === 'object' && !Array.isArray(call.data) ? call.data : {};
      options.onCall?.({ domain, service, entityIds: ids, data }, call.id);
      return {};
    },
  }, store);
  return { engine, store };
}
