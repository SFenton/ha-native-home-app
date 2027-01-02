import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Operand } from '../shared/composition/expression';
import { resolveScenePreset, sceneGradient, type ScenePreset } from '../shared/composition/scene';
import { evaluateOperand } from './evaluate';
import { useRender } from './render-context';
import { SceneClock } from './scene-clock';
import { SceneGL } from './scene-gl';

const media = (query: string) => typeof matchMedia === 'function' ? matchMedia(query) : undefined;
export function SceneGround({ preset, top }: { preset: Operand; top: boolean }) {
  const { env } = useRender();
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), clock = useRef(new SceneClock());
  const [shown, setShown] = useState<ScenePreset>('neutral'), [ready, setReady] = useState(false);
  const value = evaluateOperand(preset, env);
  const target = value.status === 'loading' ? shown : resolveScenePreset(value.status === 'value' ? value.value : null, shown);
  const latest = useRef(target); latest.current = target;
  const redraw = useRef<() => void>(() => {});
  useEffect(() => { if (target !== shown) setShown(target); }, [target, shown]);
  useEffect(() => {
    const element = host.current, surface = canvas.current; if (!element || !surface) return;
    let gl: SceneGL | undefined; try { if (typeof HTMLCanvasElement !== 'undefined' && !navigator.userAgent.includes('jsdom')) gl = new SceneGL(surface); } catch { /* The CSS gradient remains available. */ }
    const state = clock.current;
    const motion = media('(prefers-reduced-motion: reduce)'), contrast = media('(prefers-contrast: more)'), transparency = media('(prefers-reduced-transparency: reduce)'), forced = media('(forced-colors: active)');
    let visible = true, scrolling = false, frame = 0, last = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const flat = () => Boolean(contrast?.matches || transparency?.matches || forced?.matches);
    const draw = () => { const debug = new URLSearchParams(window.location.search).get('sceneTime'); const time = debug !== null && Number.isFinite(Number(debug)) ? Number(debug) : motion?.matches ? 4 : state.time; if (gl?.draw(time, state.target, state.from, state.mix, contrast?.matches)) setReady(true); };
    redraw.current = draw;
    const step = (now: number) => {
      if (last) state.tick((now - last) / 1000); last = now; draw();
      if (!state.pauses.size && !flat() && !motion?.matches) frame = requestAnimationFrame(step); else frame = 0;
    };
    const sync = () => {
      state.pause('hidden', document.hidden); state.pause('covered', !top); state.pause('offscreen', !visible); state.pause('scrolling', scrolling);
      state.pause('reduceMotion', Boolean(motion?.matches)); state.pause('flat', flat());
      state.show(latest.current);
      if (frame) cancelAnimationFrame(frame); frame = 0; last = 0;
      if (!document.hidden && top && visible && !scrolling) {
        if (flat() || motion?.matches) draw(); else frame = requestAnimationFrame(step);
      }
    };
    const scroll = () => { scrolling = true; sync(); if (timer) clearTimeout(timer); timer = setTimeout(() => { scrolling = false; sync(); }, 160); };
    const scroller = element.parentElement?.querySelector('.sh-scroll');
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? true; sync(); }) : undefined;
    observer?.observe(element); scroller?.addEventListener('scroll', scroll, { passive: true }); document.addEventListener('visibilitychange', sync);
    motion?.addEventListener('change', sync); contrast?.addEventListener('change', sync); transparency?.addEventListener('change', sync); forced?.addEventListener('change', sync);
    const resized = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw()) : undefined; resized?.observe(element);
    sync();
    return () => { if (frame) cancelAnimationFrame(frame); if (timer) clearTimeout(timer); observer?.disconnect(); resized?.disconnect(); scroller?.removeEventListener('scroll', scroll); document.removeEventListener('visibilitychange', sync); motion?.removeEventListener('change', sync); contrast?.removeEventListener('change', sync); transparency?.removeEventListener('change', sync); forced?.removeEventListener('change', sync); gl?.dispose(); };
  }, [top]);
  useEffect(() => { clock.current.show(target); redraw.current(); }, [target]);
  return <div ref={host} className="sh-scene-ground" aria-hidden="true" data-ready={ready ? '' : undefined} style={{ background: sceneGradient(target) } as CSSProperties}><canvas ref={canvas} aria-hidden="true"/></div>;
}
