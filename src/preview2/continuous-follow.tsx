import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { aggregateFollowDisplay, beginFollowSession, stepFollowSession, type FollowDisplay, type FollowLaneDispatch, type FollowPolicy, type FollowRange, type FollowSession, type FollowTargetSnapshot } from '../shared/composition/continuous-follow';
import { STEP_QUIET_MS } from '../shared/composition/continuous-commit';

export interface FollowLaneHandle {
  range: FollowRange; displayed(): number | undefined; isHolding(): boolean; participates(): boolean; isDragging(): boolean;
  feed(input: FollowLaneDispatch['input'], now: number): void; setFollowPreview(value: number | null): void;
}
interface Registered { token: symbol; handle: FollowLaneHandle; shown?: number; holding: boolean; participates: boolean }
interface Parent { policy: FollowPolicy; range: FollowRange }
export class ContinuousFollowRegistry {
  readonly lanes = new Map<string, Registered>();
  readonly parents = new Map<string, Parent>();
  readonly sessions = new Map<string, FollowSession>();
  readonly previews = new Map<string, number>();
  readonly listeners = new Map<string, Set<() => void>>();
  readonly revisions = new Map<string, number>();
  readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  activeDragId?: string;
  revision = 0;
  subscribe(id: string, listener: () => void) {
    const set = this.listeners.get(id) ?? new Set(); set.add(listener); this.listeners.set(id, set);
    return () => { set.delete(listener); if (!set.size) this.listeners.delete(id); };
  }
  getRevision(id?: string) { return id ? this.revisions.get(id) ?? 0 : this.revision; }
  private changed(id: string) {
    this.revision++;
    const ids = new Set([id]);
    for (const [parent, config] of this.parents) if (config.policy.targets.includes(id)) ids.add(parent);
    for (const key of ids) {
      this.revisions.set(key, (this.revisions.get(key) ?? 0) + 1);
      this.listeners.get(key)?.forEach(listener => listener());
    }
  }
  configure(id: string, policy?: FollowPolicy, range?: FollowRange) {
    if (!policy || !range) {
      this.cancelSession(id);
      if (this.parents.delete(id)) this.changed(id);
      return;
    }
    const old = this.parents.get(id);
    if (old && old.policy.mode === policy.mode && old.policy.display === policy.display && old.range.min === range.min && old.range.max === range.max && old.range.step === range.step && JSON.stringify(old.policy.targets) === JSON.stringify(policy.targets)) return;
    this.parents.set(id, { policy, range }); this.changed(id);
  }
  private cancelSession(id: string, now = Date.now()) {
    const timer = this.timers.get(id);
    if (timer) clearTimeout(timer);
    this.timers.delete(id);
    const session = this.sessions.get(id);
    if (session) {
      this.emit(stepFollowSession(session, { type: 'cancel' }), now);
      this.sessions.delete(id);
    }
  }
  register(id: string, token: symbol, handle: FollowLaneHandle) {
    const old = this.lanes.get(id);
    if (old?.token === token) return;
    if (old) this.unregister(id, old.token);
    this.lanes.set(id, { token, handle, shown: handle.displayed(), holding: handle.isHolding(), participates: handle.participates() });
    this.changed(id);
  }
  sync(id: string, token: symbol, handle: FollowLaneHandle) {
    const lane = this.lanes.get(id);
    if (!lane || lane.token !== token) return;
    lane.handle = handle;
    const shown = handle.displayed(), holding = handle.isHolding(), participates = handle.participates();
    if (lane.shown !== shown || lane.holding !== holding || lane.participates !== participates) {
      lane.shown = shown; lane.holding = holding; lane.participates = participates;
      if (!participates) this.detach(id);
      this.changed(id);
    }
  }
  unregister(id: string, token: symbol, now = Date.now()) {
    if (this.lanes.get(id)?.token !== token) return;
    this.detach(id, now);
    this.cancelSession(id, now);
    this.lanes.delete(id); this.previews.delete(id);
    this.parents.delete(id);
    if (this.activeDragId === id) this.activeDragId = undefined;
    this.changed(id);
  }
  getShown(id: string) { return this.lanes.get(id)?.handle.displayed(); }
  getPreview(id: string) { return this.previews.get(id); }
  isHolding(id: string) { return this.lanes.get(id)?.handle.isHolding() ?? false; }
  participates(id: string) { return this.lanes.get(id)?.handle.participates() ?? false; }
  hasActiveHold(id: string) {
    const parent = this.parents.get(id);
    if (!parent || parent.policy.mode === 'none') return false;
    return parent.policy.targets.some(target => this.participates(target) && this.isHolding(target));
  }
  aggregate(id: string, own: number | undefined) {
    const parent = this.parents.get(id);
    if (!parent) return own;
    return aggregateFollowDisplay(parent.policy.display, parent.range, own, parent.policy.targets.map(target => ({
      range: this.lanes.get(target)?.handle.range ?? parent.range, value: this.getShown(target), participates: this.participates(target),
    })));
  }
  private snapshots(parent: Parent): FollowTargetSnapshot[] {
    return parent.policy.targets.flatMap(id => {
      const lane = this.lanes.get(id);
      if (!lane) return [];
      return [{ id, range: lane.handle.range, value: lane.handle.displayed() ?? null, participates: lane.handle.participates(), dragging: lane.handle.isDragging() }];
    });
  }
  private emit(dispatches: FollowLaneDispatch[], now: number) {
    for (const dispatch of dispatches) {
      const lane = this.lanes.get(dispatch.target);
      if (!lane) continue;
      lane.handle.feed(dispatch.input, now);
      const preview = dispatch.preview;
      let changed = false;
      if (preview === null) changed = this.previews.delete(dispatch.target);
      else if (this.previews.get(dispatch.target) !== preview) { this.previews.set(dispatch.target, preview); changed = true; }
      lane.handle.setFollowPreview(preview);
      const shown = lane.handle.displayed(), holding = lane.handle.isHolding(), participates = lane.handle.participates();
      if (lane.shown !== shown || lane.holding !== holding || lane.participates !== participates) {
        lane.shown = shown; lane.holding = holding; lane.participates = participates; changed = true;
      }
      if (changed) this.changed(dispatch.target);
    }
  }
  detach(id: string, now = Date.now()) {
    for (const session of this.sessions.values()) this.emit(stepFollowSession(session, { type: 'detach', id }), now);
  }
  canBegin(id: string): boolean { return !this.activeDragId || this.activeDragId === id; }
  beginDrag(id: string): boolean {
    if (!this.canBegin(id)) return false;
    this.activeDragId = id; return true;
  }
  endDrag(id: string) { if (this.activeDragId === id) this.activeDragId = undefined; }
  canDrive(id: string): boolean {
    const parent = this.parents.get(id);
    return Boolean(parent && parent.policy.mode !== 'none' && this.snapshots(parent).some(target => target.participates && !target.dragging && target.value !== null && Number.isFinite(target.value)));
  }
  private clearStepTimer(id: string) {
    const previous = this.timers.get(id);
    if (previous) clearTimeout(previous);
    this.timers.delete(id);
  }
  beginFollow(id: string, value: number, now = Date.now()): boolean {
    if (!this.beginDrag(id)) return false;
    this.clearStepTimer(id);
    const parent = this.parents.get(id);
    if (!parent || parent.policy.mode === 'none' || !this.canDrive(id)) {
      this.sessions.delete(id);
      return false;
    }
    const result = beginFollowSession(parent.policy, parent.range, value, this.snapshots(parent));
    this.sessions.set(id, result.session); this.emit(result.dispatches, now);
    return true;
  }
  moveFollow(id: string, value: number, now = Date.now()): boolean {
    const session = this.sessions.get(id);
    if (!session) return false;
    for (const lane of [...session.lanes]) if (!this.participates(lane.id)) this.detach(lane.id, now);
    this.emit(stepFollowSession(session, { type: 'move', value }), now); return true;
  }
  releaseFollow(id: string, value: number, now = Date.now()): boolean {
    this.clearStepTimer(id);
    const session = this.sessions.get(id);
    this.endDrag(id);
    if (!session) return false;
    for (const lane of [...session.lanes]) if (!this.participates(lane.id)) this.detach(lane.id, now);
    this.emit(stepFollowSession(session, { type: 'release', value }), now); this.sessions.delete(id); return true;
  }
  cancelFollow(id: string, now = Date.now()): boolean {
    this.clearStepTimer(id);
    const session = this.sessions.get(id); this.endDrag(id);
    if (!session) return false;
    this.emit(stepFollowSession(session, { type: 'cancel' }), now); this.sessions.delete(id); return true;
  }
  driveStep(id: string, value: number, now = Date.now()): boolean {
    const parent = this.parents.get(id);
    if (!parent || parent.policy.mode === 'none' || this.activeDragId && this.activeDragId !== id) return false;
    let session = this.sessions.get(id);
    if (!session) {
      if (!this.canDrive(id)) return false;
      const origin = this.getShown(id) ?? value;
      session = beginFollowSession(parent.policy, parent.range, origin, this.snapshots(parent)).session;
      this.sessions.set(id, session);
    }
    for (const lane of [...session.lanes]) if (!this.participates(lane.id)) this.detach(lane.id, now);
    if (!session.lanes.length) {
      this.clearStepTimer(id); this.sessions.delete(id);
      return false;
    }
    this.emit(stepFollowSession(session, { type: 'step', value }), now);
    this.clearStepTimer(id);
    const stepSession = session;
    this.timers.set(id, setTimeout(() => {
      if (this.sessions.get(id) === stepSession && this.activeDragId !== id) this.sessions.delete(id);
      this.timers.delete(id);
    }, STEP_QUIET_MS));
    return true;
  }
}
const Context = createContext<ContinuousFollowRegistry | undefined>(undefined);
export function ContinuousFollowProvider({ children, surfaceId }: { children: ReactNode; surfaceId: string }) {
  const ref = useRef<{ id: string; registry: ContinuousFollowRegistry } | undefined>(undefined);
  if (!ref.current || ref.current.id !== surfaceId) ref.current = { id: surfaceId, registry: new ContinuousFollowRegistry() };
  return <Context.Provider value={ref.current.registry}>{children}</Context.Provider>;
}
export function useContinuousFollow(id?: string): ContinuousFollowRegistry | undefined {
  const registry = useContext(Context);
  useSyncExternalStore(listener => id && registry ? registry.subscribe(id, listener) : () => {}, () => registry?.getRevision(id) ?? 0, () => registry?.getRevision(id) ?? 0);
  return registry;
}
export function useFollowLane(id: string, handle: FollowLaneHandle, policy?: FollowPolicy, enabled = true) {
  const registry = useContinuousFollow(id);
  const token = useRef(Symbol(id));
  useLayoutEffect(() => {
    if (!registry || !enabled) return;
    registry.register(id, token.current, handle); registry.configure(id, policy, handle.range);
    return () => registry.unregister(id, token.current);
  }, [registry, id, enabled]);
  useLayoutEffect(() => {
    if (!registry || !enabled) return;
    registry.sync(id, token.current, handle); registry.configure(id, policy, handle.range);
  });
  return registry;
}
