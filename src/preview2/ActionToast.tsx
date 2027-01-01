import { useEffect, useRef } from 'react';
import type { ActionToastOffer } from '../shared/composition/action-engine';
import './action-toast.css';

export function ActionToast({ offer, onDismiss, failure }: { offer?: ActionToastOffer; onDismiss(): void; failure?: string }) {
  const remaining = useRef(offer?.durationMs ?? 4000), deadline = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), running = useRef(false);
  const sender = useRef<HTMLElement | null>(null), touch = useRef<{ x: number; y: number } | undefined>(undefined);
  const dismiss = () => { onDismiss(); sender.current?.focus(); };
  const pause = () => { if (timer.current) { clearTimeout(timer.current); timer.current = undefined; remaining.current = Math.max(1500, deadline.current - Date.now()); } };
  const resume = () => { if (timer.current || (!offer && !failure)) return; deadline.current = Date.now() + remaining.current; timer.current = setTimeout(dismiss, remaining.current); };
  useEffect(() => { if (offer || failure) sender.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; running.current = false; remaining.current = offer?.durationMs ?? 4000; resume(); return () => { if (timer.current) clearTimeout(timer.current); timer.current = undefined; }; }, [offer, failure]);
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); }; const visibility = () => document.hidden ? pause() : resume(); document.addEventListener('keydown', key); document.addEventListener('visibilitychange', visibility); return () => { document.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', visibility); }; }, [offer, failure]);
  if (!offer && !failure) return null;
  return <div className="sh-action-toast" data-testid="preview-action-toast" role={failure ? 'alert' : 'status'} aria-live={failure ? 'assertive' : 'polite'} onMouseEnter={pause} onMouseLeave={resume} onFocus={pause} onBlur={resume} onPointerDown={event => { touch.current = { x: event.clientX, y: event.clientY }; pause(); }} onPointerUp={event => { if (touch.current && event.clientY - touch.current.y > 32 && Math.abs(event.clientX - touch.current.x) < 60) dismiss(); else resume(); touch.current = undefined; }} onPointerCancel={resume}>
    {failure && <span aria-hidden="true">!</span>}<span>{failure ?? offer?.message}</span>
    {offer && !failure && <button type="button" data-testid="preview-action-toast-undo" onClick={() => { if (running.current) return; running.current = true; void offer.run().finally(() => { running.current = false; onDismiss(); }); }}>{offer.label}</button>}
    {!failure && <button type="button" className="sh-action-toast-dismiss" aria-label="Dismiss" data-testid="preview-action-toast-dismiss" onClick={dismiss}>×</button>}
  </div>;
}
