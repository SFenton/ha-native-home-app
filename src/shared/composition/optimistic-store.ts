import type { Json } from '../types';
import type { LocalValue } from './shell';
import { rowKey } from './pipeline/paging';

export type OptimisticTarget = { type: 'entity'; id: string; path: string[] } | { type: 'pipeline'; sourceId: string; field: string; key: string | number } | { type: 'local'; id: string };
export interface OptimisticOwner { visualSite: string; controlKey: string; generation: number }
export interface OptimisticLayer { target: OptimisticTarget; owner: OptimisticOwner; value: Json; op?: 'patch' | 'insert' | 'remove'; at?: 'start' | 'end'; clearOn?: 'confirmation' | 'liveChange'; failsOnTimeout?: boolean; revertMs?: number; holdMs?: number }
export interface StoreHost { now(): number; later(ms: number, fn: () => void): () => void; changed?(): void; local?(id: string): LocalValue | undefined; setLocal?(id: string, value: LocalValue): void; rows?(sourceId: string): readonly Json[] }
const equal = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, index) => equal(item, b[index]));
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const left = Object.entries(a), right = Object.entries(b);
    return left.length === right.length && left.every(([key, value]) => Object.hasOwn(b, key) && equal(value, (b as Record<string, unknown>)[key]));
  }
  return a === b;
};
const key = (target: OptimisticTarget): string => JSON.stringify(target.type === 'entity' ? [target.type, target.id, target.path] : target.type === 'pipeline' ? [target.type, target.sourceId, target.field, rowKey(target.key)] : [target.type, target.id]);
const ownerKey = (owner: OptimisticOwner) => `${owner.visualSite}\0${owner.controlKey}\0${owner.generation}`;
const controlKey = (owner: OptimisticOwner) => JSON.stringify([owner.visualSite, owner.controlKey]);
const record = (value: Json | undefined): value is Record<string, Json> => value !== null && typeof value === 'object' && !Array.isArray(value);
interface PipelineState { serial?: number; phase?: 'active' | 'settled' | 'reversing'; retained?: boolean; before?: Json; beforeIndex?: number; preceding?: string[]; prior?: 'active' | 'settled'; accepted?: boolean }
type Entry = OptimisticLayer & PipelineState & { baseline?: Json; startedAt?: number; acceptedAt?: number; cancel?: () => void };
export class GenericOptimisticStore {
  private layers = new Map<string, Entry[]>();
  private serial = 0;
  private retainedOwners = new Set<string>();
  private failed = new Map<string, { at: number; cancel?: () => void }>();
  private generations = new Map<string, number>();
  private snapshots = new Map<string, { stateId: string; before?: LocalValue; after: LocalValue }[]>();
  constructor(private host: StoreHost) {}
  private notify() { this.host.changed?.(); }
  private same(a: OptimisticOwner, b: OptimisticOwner) { return ownerKey(a) === ownerKey(b); }
  supersede(owner: OptimisticOwner) { this.generations.set(controlKey(owner), owner.generation); }
  private failure(site: string) {
    const old = this.failed.get(site); old?.cancel?.();
    const item: { at: number; cancel?: () => void } = { at: this.host.now() };
    item.cancel = this.host.later(4000, () => { if (this.failed.get(site) === item) { this.failed.delete(site); this.notify(); } });
    this.failed.set(site, item);
  }
  isFailed(site: string) { const value = this.failed.get(site); return !!value && this.host.now() - value.at < 4000; }
  isPending(site: string, stateOnly = false) { return [...this.layers.values()].some(layers => layers.some(layer => layer.phase !== 'settled' && (layer.owner.visualSite === site || layer.owner.visualSite.startsWith(`${site}#`)) && (!stateOnly || layer.target.type === 'entity' && layer.target.path.length === 1 && layer.target.path[0] === 'state'))); }
  read(target: OptimisticTarget): Json | undefined { return this.layers.get(key(target))?.at(-1)?.value; }
  state(site: string): { pending: boolean; failed: boolean } { return { pending: this.isPending(site), failed: this.isFailed(site) }; }
  entity(id: string, path: string[]): Json | undefined { return this.read({ type: 'entity', id, path }); }
  entityLayers(id: string): readonly OptimisticLayer[] { return [...this.layers.values()].flat().filter(layer => layer.target.type === 'entity' && layer.target.id === id); }
  commit(layer: OptimisticLayer, live: Json | undefined) {
    this.supersede(layer.owner);
    if (layer.target.type !== 'pipeline' && equal(layer.value, live)) return;
    const target = key(layer.target), layers = (this.layers.get(target) ?? []).filter(old => { if (layer.target.type === 'pipeline' && controlKey(old.owner) === controlKey(layer.owner)) { old.cancel?.(); return false; } return true; });
    const entry: Entry = { ...layer, baseline: live, startedAt: this.host.now(), cancel: undefined };
    if (layer.target.type === 'pipeline') {
      const rows = this.host.rows?.(layer.target.sourceId) ?? [];
      const at = rows.findIndex(row => record(row) && rowKey(row[layer.target.type === 'pipeline' ? layer.target.field : '']) === rowKey(layer.target.type === 'pipeline' ? layer.target.key : undefined));
      entry.serial = ++this.serial; entry.phase = 'active'; entry.retained = this.retainedOwners.has(ownerKey(layer.owner)); entry.before = at >= 0 ? rows[at] : undefined; entry.beforeIndex = at >= 0 ? at : undefined;
      entry.preceding = at >= 0 ? rows.slice(0, at).flatMap(row => { const id = record(row) && layer.target.type === 'pipeline' ? rowKey(row[layer.target.field]) : undefined; return id === undefined ? [] : [id]; }).reverse() : [];
    }
    if (layer.revertMs !== undefined) entry.cancel = this.host.later(layer.revertMs, () => {
      if (this.generations.get(controlKey(layer.owner)) !== layer.owner.generation) return;
      if (!this.layers.get(target)?.includes(entry)) return;
      if (entry.phase === 'settled') return;
      if (entry.phase === 'reversing') { this.remove(layer.owner, target); this.notify(); return; }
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
    const stale = this.generations.get(controlKey(owner)) !== undefined && this.generations.get(controlKey(owner)) !== owner.generation;
    const had = [...this.layers.values()].some(layers => layers.some(layer => this.same(layer.owner, owner)));
    this.remove(owner, undefined, true);
    if (had && !stale) this.failure(owner.visualSite);
    this.notify();
  }
  retain(owners: readonly OptimisticOwner[]) { for (const owner of owners) this.retainedOwners.add(ownerKey(owner)); for (const layers of this.layers.values()) for (const layer of layers) if (layer.target.type === 'pipeline' && owners.some(owner => this.same(layer.owner, owner))) layer.retained = true; }
  releaseGroup(owners: readonly OptimisticOwner[]) {
    for (const owner of owners) this.retainedOwners.delete(ownerKey(owner));
    for (const [target, layers] of this.layers) {
      const next = layers.filter(layer => { if (!owners.some(owner => this.same(layer.owner, owner)) || layer.target.type !== 'pipeline') return true; if (layer.phase === 'settled') { layer.cancel?.(); return false; } if (layer.phase === 'active') layer.retained = false; return true; });
      if (next.length) this.layers.set(target, next); else this.layers.delete(target);
    }
    this.notify();
  }
  beginUndo(owners: readonly OptimisticOwner[]) { for (const layers of this.layers.values()) for (const layer of layers) if (layer.target.type === 'pipeline' && (layer.phase === 'active' || layer.phase === 'settled') && owners.some(owner => this.same(layer.owner, owner))) { layer.prior = layer.phase; layer.phase = 'reversing'; } this.notify(); }
  endUndo(owners: readonly OptimisticOwner[], succeeded: boolean) {
    for (const [target, layers] of this.layers) {
      const next = layers.filter(layer => {
        if (layer.phase !== 'reversing' || !owners.some(owner => this.same(layer.owner, owner))) return true;
        if (!succeeded) { if (layer.prior === 'settled') { layer.cancel?.(); return false; } layer.phase = 'active'; return true; }
        layer.accepted = true; layer.cancel?.();
        if (layer.revertMs !== undefined) layer.cancel = this.host.later(layer.revertMs, () => { if (this.layers.get(target)?.includes(layer) && layer.phase === 'reversing') { this.remove(layer.owner, target); this.notify(); } });
        return true;
      });
      if (next.length) this.layers.set(target, next); else this.layers.delete(target);
    }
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
    if (snapshot.length) this.snapshots.set(ownerKey(owner), [...(this.snapshots.get(ownerKey(owner)) ?? []), ...snapshot]);
    for (const [target, layers] of this.layers) {
      const next = layers.filter(layer => { if (!this.same(layer.owner, owner) || layer.target.type !== 'local') return true; layer.cancel?.(); return false; });
      if (next.length) this.layers.set(target, next); else this.layers.delete(target);
    }
    this.notify();
  }
  rollback(owner: OptimisticOwner) {
    const key = ownerKey(owner), items = this.snapshots.get(key);
    if (items) {
      for (const item of [...items].reverse()) if (equal(this.host['local']?.(item.stateId), item.after) && item.before) this.host.setLocal?.(item.stateId, item.before);
      this.snapshots.delete(key);
    }
    this.remove(owner);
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
  sourcePublished(sourceId: string, rows: readonly Json[], change: 'replace' | 'append' = 'replace', complete = true) {
    for (const [target, layers] of this.layers) {
      const next = layers.filter(layer => {
        if (layer.target.type !== 'pipeline' || layer.target.sourceId !== sourceId) return true;
        const target = layer.target;
        const row = rows.find(row => record(row) && rowKey(row[target.field]) === rowKey(target.key));
        const matches = (patch: Json): boolean => record(row) && record(patch) && Object.entries(patch).every(([field, value]) => field in row && row[field] !== undefined && equal(row[field], value));
        const changed = (patch: Json): boolean => record(row) && record(patch) && Object.entries(patch).some(([field, value]) => !equal(row[field], value));
        if (layer.phase === 'reversing') {
          if (!layer.accepted) return true;
          if (layer.op === 'remove' ? row !== undefined : layer.op === 'insert' ? row === undefined : changed(layer.value)) { layer.cancel?.(); return false; }
          return true;
        }
        if (layer.phase === 'settled') return true;
        const confirmed = layer.op === 'remove' ? row === undefined && (complete || layer.beforeIndex !== undefined && layer.beforeIndex < rows.length) : layer.op === 'insert' ? row !== undefined : matches(layer.value);
        const clearOn = layer.clearOn ?? 'liveChange';
        if (clearOn === 'confirmation' && confirmed || clearOn === 'liveChange' && change === 'replace' && layer.acceptedAt !== undefined) {
          if (layer.retained) { layer.phase = 'settled'; layer.cancel?.(); return true; }
          layer.cancel?.(); return false;
        }
        return true;
      });
      if (next.length !== layers.length) { if (next.length) this.layers.set(target, next); else this.layers.delete(target); this.notify(); }
    }
  }
  project(sourceId: string, rows: readonly Json[]): Json[] {
    const output = [...rows];
    const ordered = [...this.layers.values()].flat().filter(layer => layer.target.type === 'pipeline' && layer.target.sourceId === sourceId).sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0));
    for (const layer of ordered) {
      const target = layer.target;
      if (target.type !== 'pipeline' || target.sourceId !== sourceId) continue;
      if (layer.phase === 'settled') continue;
      const index = output.findIndex(row => record(row) && rowKey(row[target.field]) === rowKey(target.key));
      if (layer.phase === 'reversing') {
        if (layer.op === 'remove' && index < 0 && layer.before !== undefined) {
          const preceding = layer.preceding?.find(key => output.some(row => record(row) && rowKey(row[target.field]) === key));
          const position = preceding === undefined ? 0 : output.findIndex(row => record(row) && rowKey(row[target.field]) === preceding) + 1;
          output.splice(position, 0, layer.before);
        }
        if (layer.op === 'patch' && index >= 0 && record(output[index]) && record(layer.value) && record(layer.before)) {
          const row = { ...output[index] }; for (const field of Object.keys(layer.value)) if (Object.hasOwn(layer.before, field)) row[field] = layer.before[field]; else delete row[field]; output[index] = row;
        }
        if (layer.op === 'insert' && index >= 0) output.splice(index, 1);
        continue;
      }
      if (layer.op === 'remove') { if (index >= 0) output.splice(index, 1); }
      if (layer.op === 'patch' && index >= 0 && record(output[index]) && record(layer.value)) output[index] = { ...output[index], ...layer.value };
      if (layer.op === 'insert' && index < 0) { if (layer.at === 'start') output.unshift(layer.value); else output.push(layer.value); }
    }
    return output;
  }
  clear() { for (const layers of this.layers.values()) for (const layer of layers) layer.cancel?.(); for (const failed of this.failed.values()) failed.cancel?.(); this.layers.clear(); this.failed.clear(); this.generations.clear(); this.snapshots.clear(); }
}
