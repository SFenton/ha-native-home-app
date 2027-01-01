import { useRef, useState, type ReactNode } from 'react';
import type { RepeatProps } from '../../../shared/composition/schema';
import { useRender } from '../../render-context';
import { evaluatePredicate } from '../../../shared/composition/evaluator';
import type { Json } from '../../../shared/types';

export function CollectionSwipe({ props, row, index, sender, children }: { props: RepeatProps; row: Json; index: number; sender: string; children: ReactNode }) {
  const { env, run, presentationId, frameIndex } = useRender(), [open, setOpen] = useState<'leading' | 'trailing'>(), start = useRef<{ x: number; y: number } | undefined>(undefined), [offset, setOffset] = useState(0);
  if (!props.swipeActions) return <>{children}</>;
  const actions = (side: 'leading' | 'trailing') => props.swipeActions?.[side]?.actions.filter(action => !action.when || evaluatePredicate(action.when, { ...env, item: row, index }) === 'yes') ?? [];
  const act = (side: 'leading' | 'trailing', at = 0) => { const action = actions(side)[at]; if (action) run(action.action, undefined, { item: row, index, presentationId, frameIndex }, undefined, `${sender}/swipe/${action.id}`); setOpen(undefined); setOffset(0); };
  return <div className="sh-repeat-swipe" data-repeat-swipe="" data-open={open} onKeyDown={event => { if (event.key === 'Escape') { setOpen(undefined); setOffset(0); } }} onPointerDown={event => { if (event.button === 0) start.current = { x: event.clientX, y: event.clientY }; }} onPointerMove={event => { const from = start.current; if (from && Math.abs(event.clientX - from.x) > 6 && Math.abs(event.clientX - from.x) > Math.abs(event.clientY - from.y)) { setOffset(Math.max(-180, Math.min(180, event.clientX - from.x))); event.currentTarget.setPointerCapture(event.pointerId); } }} onPointerUp={event => { const from = start.current; if (from) { const delta = event.clientX - from.x, side = delta > 0 ? 'leading' : 'trailing'; if (Math.abs(delta) > 6) { if (props.swipeActions?.[side]?.fullSwipe && Math.abs(delta) > event.currentTarget.clientWidth / 2) act(side); else setOpen(actions(side).length ? side : undefined); } } start.current = undefined; setOffset(0); }}>
    {(['leading', 'trailing'] as const).map(side => <div key={side} className="sh-repeat-drawer" data-side={side}>{actions(side).map((action, at) => <button type="button" key={action.id} data-tone={action.tone} onClick={() => act(side, at)}>{action.label}</button>)}</div>)}
    <div className="sh-repeat-swipe-content" style={{ transform: `translateX(${offset || (open === 'leading' ? 70 : open === 'trailing' ? -70 : 0)}px)` }}>{children}</div>
    <button type="button" className="sh-repeat-actions" aria-label="Actions" onFocus={() => setOpen('trailing')}>Actions</button>
  </div>;
}
