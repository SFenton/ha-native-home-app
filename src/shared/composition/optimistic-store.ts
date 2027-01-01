import type { Json } from '../types';
import type { LocalValue } from './shell';

export type OptimisticTarget = { type: 'entity'; id: string; path: string[] } | { type: 'pipeline'; sourceId: string; field: string; key: string | number } | { type: 'local'; id: string };
export interface OptimisticOwner { visualSite: string; controlKey: string; generation: number }
export interface OptimisticLayer { target: OptimisticTarget; owner: OptimisticOwner; value: Json; op?: 'patch' | 'insert' | 'remove'; at?: 'start' | 'end'; clearOn?: 'confirmation' | 'liveChange'; failsOnTimeout?: boolean; revertMs?: number; holdMs?: number }
export interface StoreHost { now(): number; later(ms: number, fn: () => void): () => void; changed?(): void; local?(id: string): LocalValue | undefined; setLocal?(id: string, value: LocalValue): void }
const equal = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, index) => equal(item, b[index]));
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const left = Object.entries(a), right = Object.entries(b);
    return left.length === right.length && left.every(([key, value]) => Object.hasOwn(b, key) && equal(value, (b as Record<string, unknown>)[key]));
  }
  return a === b;
};
const key = (target: OptimisticTarget): string => JSON.stringify(target.type === 'entity' ? [target.type, target.id, target.path] : target.type === 'pipeline' ? [target.type, target.sourceId, target.field, target.key] : [target.type, target.id]);
const ownerKey = (owner: OptimisticOwner) => `${owner.visualSite}\0${owner.controlKey}\0${owner.generation}`;
const record = (value: Json | undefined): value is Record<string, Json> => value !== null && typeof value === 'object' && !Array.isArray(value);
export class GenericOptimisticStore {
  private layers = new Map<string, (OptimisticLayer & { baseline?: Json; startedAt?: number; acceptedAt?: number; cancel?: () => void })[]>();
  private failed = new Map<string, { at: number; cancel?: () => void }>();
  private generations = new Map<string, number>();
  private snapshots = new Map<string, { stateId: string; before?: LocalValue; after: LocalValue }[]>();
  constructor(private host: StoreHost) {}
  private notify() { this.host.changed?.(); }
  private same(a: OptimisticOwner, b: OptimisticOwner) { return ownerKey(a) === ownerKey(b); }
  supersede(owner: OptimisticOwner) { this.generations.set(owner.controlKey, owner.generation); }
  private failure(site: string) {
    const old = this.failed.get(site); old?.cancel?.();
    const item: { at: number; cancel?: () => void } = { at: this.host.now() };
    item.cancel = this.host.later(4000, () => { if (this.failed.get(site) === item) { this.failed.delete(site); this.notify(); } });
    this.failed.set(site, item);
  }
  isFailed(site: string) { const value = this.failed.get(site); return !!value && this.host.now() - value.at < 4000; }
  isPending(site: string, stateOnly = false) { return [...this.layers.values()].some(layers => layers.some(layer => (layer.owner.visualSite === site || layer.owner.visualSite.startsWith(`${site}#`)) && (!stateOnly || layer.target.type === 'entity' && layer.target.path.length === 1 && layer.target.path[0] === 'state'))); }
  read(target: OptimisticTarget): Json | undefined { return this.layers.get(key(target))?.at(-1)?.value; }
  state(site: string): { pending: boolean; failed: boolean } { return { pending: this.isPending(site), failed: this.isFailed(site) }; }
  entity(id: string, path: string[]): Json | undefined { return this.read({ type: 'entity', id, path }); }
  entityLayers(id: string): readonly OptimisticLayer[] { return [...this.layers.values()].flat().filter(layer => layer.target.type === 'entity' && layer.target.id === id); }
  commit(layer: OptimisticLayer, live: Json | undefined) {
    this.generations.set(layer.owner.controlKey, layer.owner.generation);
    if (layer.target.type !== 'pipeline' && equal(layer.value, live)) return;
    const target = key(layer.target), layers = this.layers.get(target) ?? [];
    const entry = { ...layer, baseline: live, startedAt: this.host.now(), cancel: undefined as (() => void) | undefined };
    if (layer.revertMs !== undefined) entry.cancel = this.host.later(layer.revertMs, () => {
      if (this.generations.get(layer.owner.controlKey) !== layer.owner.generation) return;
      if (!this.layers.get(target)?.includes(entry)) return;
      this.remove(layer.owner, target);
      if (layer.failsOnTimeout) this.failure(layer.owner.visualSite);
      this.notify();
    });
    layers.push(entry); this.layers.set(target, layers); this.notify();
  }
  private remove(owner: OptimisticOwner, only?: string, held = false) {
    for (const [target, layers] of this.layers) {
      if (only && target !== only) continue;
      const next = layers.filter(layer => { if (!this.same(layer.owner, owner) || held && layer.acceptedAt !== undefined) return true; layer.cancel?.(); return false; });
      if (next.length) this.layers.set(target, next); else this.layers.delete(target);
    }
  }
  reject(owner: OptimisticOwner) {
    const stale = this.generations.get(owner.controlKey) !== undefined && this.generations.get(owner.controlKey) !== owner.generation;
    const had = [...this.layers.values()].some(layers => layers.some(layer => this.same(layer.owner, owner)));
    this.remove(owner, undefined, true);
    if (had && !stale) this.failure(owner.visualSite);
    this.notify();
  }
  snapshot(owner: OptimisticOwner, stateId: string, before: LocalValue, after: LocalValue) {
    const key = ownerKey(owner), items = this.snapshots.get(key) ?? [];
    items.push({ stateId, before, after }); this.snapshots.set(key, items);
  }
  accepted(owner: OptimisticOwner) {
    const snapshot: { stateId: string; before?: LocalValue; after: LocalValue }[] = [];
    for (const layers of this.layers.values()) for (const layer of layers) {
      if (!this.same(layer.owner, owner)) continue;
      if (layer.target.type === 'entity' && layer.target.path.length === 1 && layer.target.path[0] === 'state' && layer.holdMs) { layer.acceptedAt = this.host.now(); continue; }
      if (layer.target.type === 'pipeline') { layer.acceptedAt = this.host.now(); continue; }
      if (layer.target.type !== 'local') continue;
      const val = layer.value;
      if (typeof val !== 'string' && typeof val !== 'number' && typeof val !== 'boolean') continue;
      const next = { type: typeof val, value: val } as LocalValue;
      snapshot.push({ stateId: layer.target.id, before: this.host['local']?.(layer.target.id), after: next });
      this.host.setLocal?.(layer.target.id, next);
    }
    if (snapshot.length) this.snapshots.set(ownerKey(owner), snapshot);
    for (const [target, layers] of this.layers) {
      const next = layers.filter(layer => { if (!this.same(layer.owner, owner) || layer.target.type !== 'local') return true; layer.cancel?.(); return false; });
      if (next.length) this.layers.set(target, next); else this.layers.delete(target);
    }
    this.notify();
  }
  rollback(owner: OptimisticOwner) {
    for (const [key, items] of this.snapshots) for (const item of items) if (key.startsWith(`${owner.visualSite}\0`) && key.endsWith(`\0${owner.generation}`) && equal(this.host['local']?.(item.stateId), item.after) && item.before) { this.host.setLocal?.(item.stateId, item.before); this.snapshots.delete(key); }
    for (const layers of this.layers.values()) for (const layer of layers) if (layer.owner.visualSite === owner.visualSite && layer.owner.generation === owner.generation) this.remove(layer.owner);
    this.notify();
  }
  live(target: OptimisticTarget, value: Json) {
    const layers = this.layers.get(key(target));
    if (!layers) return;
    const next = layers.filter(layer => {
      if (layer.target.type === 'local') return true;
      const clearOn = layer.clearOn ?? 'liveChange';
      if (clearOn === 'confirmation' ? equal(layer.value, value) : clearOn === 'liveChange' && !equal(layer.baseline, value)) {
        if (layer.holdMs && layer.startedAt !== undefined && this.host.now() - layer.startedAt < layer.holdMs) {
          this.host.later(layer.holdMs - (this.host.now() - layer.startedAt), () => { if (this.layers.get(key(target))?.includes(layer)) { const remaining = this.layers.get(key(target))!.filter(item => item !== layer); if (remaining.length) this.layers.set(key(target), remaining); else this.layers.delete(key(target)); layer.cancel?.(); this.notify(); } });
          return true;
        }
        layer.cancel?.(); return false;
      }
      return true;
    });
    if (next.length !== layers.length) { if (next.length) this.layers.set(key(target), next); else this.layers.delete(key(target)); this.notify(); }
  }
  sourcePublished(sourceId: string, rows: readonly Json[]) {
    for (const [target, layers] of this.layers) {
      const next = layers.filter(layer => {
        if (layer.target.type !== 'pipeline' || layer.target.sourceId !== sourceId) return true;
        const target = layer.target;
        const row = rows.find(row => record(row) && row[target.field] === target.key);
        const matches = (patch: Json): boolean => record(row) && record(patch) && Object.entries(patch).every(([field, value]) => field in row && row[field] !== undefined && equal(row[field], value));
        const confirmed = layer.op === 'remove' ? row === undefined : layer.op === 'insert' ? matches(layer.value) : matches(layer.value);
        const clearOn = layer.clearOn ?? 'liveChange';
        if (clearOn === 'liveChange' && layer.acceptedAt !== undefined || (clearOn === 'confirmation' && confirmed)) { layer.cancel?.(); return false; }
        return true;
      });
      if (next.length !== layers.length) { if (next.length) this.layers.set(target, next); else this.layers.delete(target); this.notify(); }
    }
  }
  project(sourceId: string, rows: readonly Json[]): Json[] {
    const output = [...rows];
    for (const layers of this.layers.values()) for (const layer of layers) {
      const target = layer.target;
      if (target.type !== 'pipeline' || target.sourceId !== sourceId) continue;
      const index = output.findIndex(row => record(row) && row[target.field] === target.key);
      if (layer.op === 'remove') { if (index >= 0) output.splice(index, 1); }
      if (layer.op === 'patch' && index >= 0 && record(output[index]) && record(layer.value)) output[index] = { ...output[index], ...layer.value };
      if (layer.op === 'insert' && index < 0) { if (layer.at === 'start') output.unshift(layer.value); else output.push(layer.value); }
    }
    return output;
  }
  clear() { for (const layers of this.layers.values()) for (const layer of layers) layer.cancel?.(); for (const failed of this.failed.values()) failed.cancel?.(); this.layers.clear(); this.failed.clear(); this.generations.clear(); this.snapshots.clear(); }
}
