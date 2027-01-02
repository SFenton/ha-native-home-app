import type { ScenePreset } from '../shared/composition/scene';

export const SCENE_LOOP = 244;
export type PauseReason = 'inactive' | 'detached' | 'hidden' | 'offscreen' | 'covered' | 'scrolling' | 'reduceMotion' | 'flat' | 'debug';
export class SceneClock {
  time = 0;
  current: ScenePreset = 'neutral';
  from: ScenePreset = 'neutral';
  target: ScenePreset = 'neutral';
  queued: ScenePreset | null = null;
  fade = 1;
  readonly pauses = new Set<PauseReason>();
  constructor(private readonly duration = .8) {}
  show(preset: ScenePreset) {
    if (preset === this.target) { this.queued = null; return; }
    if (this.pauses.size) { this.current = this.from = this.target = preset; this.fade = 1; this.queued = null; return; }
    if (this.fade >= 1) { this.queued = null; this.start(preset); return; }
    this.queued = preset;
  }
  pause(reason: PauseReason, on: boolean) {
    if (on) this.pauses.add(reason); else this.pauses.delete(reason);
    if (on && (reason === 'reduceMotion' || reason === 'flat')) { this.current = this.from = this.target = this.queued ?? this.target; this.fade = 1; this.queued = null; }
  }
  tick(delta: number): void {
    if (this.pauses.size || !Number.isFinite(delta)) return;
    this.time = (this.time + Math.min(.1, Math.max(0, delta))) % SCENE_LOOP;
    if (this.fade >= 1) return;
    this.fade = Math.min(1, this.fade + Math.min(.1, Math.max(0, delta)) / this.duration);
    if (this.fade >= 1) { this.current = this.target; if (this.queued && this.queued !== this.current) { const next = this.queued; this.queued = null; this.start(next); } }
  }
  set(preset: ScenePreset) {
    this.show(preset);
  }
  start(preset: ScenePreset) { if (preset === this.current) return; this.from = this.current; this.target = preset; this.fade = 0; }
  get mix() { const t = this.fade; return t * t * (3 - 2 * t); }
}
