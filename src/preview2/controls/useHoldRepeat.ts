import { useEffect, useRef } from 'react';
export function useHoldRepeat(config: { initialDelayMs: number; repeatIntervalMs: number } | undefined, fire: () => void | boolean | Promise<unknown>, disabled: boolean) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), active = useRef(false), busy = useRef(false), count = useRef(0), canceled = useRef(false);
  const stop = () => { canceled.current = true; active.current = false; if (timer.current !== undefined) clearTimeout(timer.current); timer.current = undefined; };
  useEffect(() => () => stop(), []);
  useEffect(() => { if (disabled) stop(); }, [disabled]);
  useEffect(() => {
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', visibility); window.addEventListener('pagehide', stop);
    return () => { document.removeEventListener('visibilitychange', visibility); window.removeEventListener('pagehide', stop); };
  }, []);
  const tick = () => {
    if (!active.current || busy.current || count.current >= 200) return;
    busy.current = true; count.current++;
    Promise.resolve().then(fire).then(result => { if (result === false) stop(); }).catch(stop).finally(() => { busy.current = false; if (active.current && count.current < 200 && config) timer.current = setTimeout(tick, config.repeatIntervalMs); });
  };
  return { start() { if (!config || disabled || active.current) return; canceled.current = false; active.current = true; count.current = 0; timer.current = setTimeout(tick, config.initialDelayMs); }, stop,
    release() { const tap = !canceled.current && count.current === 0; stop(); if (tap && !disabled) void Promise.resolve().then(fire).catch(() => {}); } };
}
