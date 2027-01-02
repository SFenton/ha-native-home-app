import { Ellipsis } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { isEnabled, ruleHolds } from '../../shared/composition/evaluator';
import { type SurfaceButton, type SurfaceControls } from '../../shared/composition/surface-controls';
import { CONTROL_INSET, CONTROL_SIZE, fitSurfaceControls } from '../../shared/composition/surface-controls-fit';
import { requestMapControl, useMapControlFocus } from '../map-control-focus';
import { useRender } from '../render-context';
import { PullDownMenu } from './PullDownMenu';
import { Glyph, useOperand, useSymbol } from './shared';

export const MORE_LABEL = 'More Surface Controls';
export type SurfaceCommand = 'reset-view' | 'zoom-in' | 'zoom-out' | 'toggle-draw' | 'clear-zones';
export function SurfaceControls({ nodeId, groups = [], enabled, armed, command }: { nodeId: string; groups?: SurfaceControls; enabled(command: SurfaceCommand): boolean; armed: boolean; command(command: SurfaceCommand): void }) {
  const ref = useRef<HTMLDivElement>(null), [size, setSize] = useState({ width: 0, height: 0 });
  const { env, mode, run } = useRender(), focus = useMapControlFocus();
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const read = () => setSize(old => old.width === el.clientWidth && old.height === el.clientHeight ? old : { width: el.clientWidth, height: el.clientHeight }); read(); if (typeof ResizeObserver === 'undefined') return; const observer = new ResizeObserver(read); observer.observe(el); return () => observer.disconnect(); }, []);
  const visible = groups.map(group => ({ ...group, buttons: group.buttons.filter(button => mode === 'edit' || ruleHolds(button, env)) })).filter(group => group.buttons.length);
  const fit = size.width ? fitSurfaceControls(size, visible.map(group => ({ corner: group.corner, axis: group.axis, count: group.buttons.length }))) : visible.map(group => ({ corner: group.corner, shown: group.buttons.length, more: false, hidden: 0 }));
  const act = (button: SurfaceButton) => {
    if (mode === 'edit') { requestMapControl({ nodeId, buttonId: button.id }); return; }
    if (!isEnabled(button.enabledWhen, env)) return;
    if (button.action.type === 'surface') { if (enabled(button.action.command)) command(button.action.command); } else run(button.action);
  };
  return <div ref={ref} className="sh-dv-ctl-layer" data-testid="map-controls">{visible.map((group, index) => {
    const result = fit[index], shown = group.buttons.slice(0, result.shown), rest = group.buttons.slice(result.shown), slots = shown.length + (result.more ? 1 : 0);
    return <div key={group.corner} className="sh-dv-ctl" role="group" aria-label={`${group.corner.replace('-', ' ')} surface controls`} data-corner={group.corner} data-axis={slots === 1 ? 'column' : group.axis} data-shown={shown.length} data-more={result.more ? rest.length : undefined} style={{ '--ctl-n': slots, '--ctl-size': `${CONTROL_SIZE}px`, '--ctl-inset': `${CONTROL_INSET}px` } as CSSProperties}>
      {shown.map(button => <ControlButton key={button.id} button={button} nodeId={nodeId} ringed={focus?.nodeId === nodeId && focus.buttonId === button.id} enabled={enabled} armed={armed} act={() => act(button)}/>)}
      {result.more && <PullDownMenu title={MORE_LABEL} className="sh-dv-ctl-button" options={rest.map(button => ({ value: button.id, label: typeof button.label === 'string' ? button.label : button.id }))} disabled={false} onSelect={id => { const button = rest.find(item => item.id === id); if (button) act(button); }}><Ellipsis size={18} aria-label={MORE_LABEL}/></PullDownMenu>}
    </div>;
  })}</div>;
}
function ControlButton({ button, nodeId, ringed, enabled, armed, act }: { button: SurfaceButton; nodeId: string; ringed: boolean; enabled(command: SurfaceCommand): boolean; armed: boolean; act(): void }) {
  const { env } = useRender(), symbol = useSymbol(button.icon, `${nodeId}/control/${button.id}/icon`);
  const words = useOperand(typeof button.label === 'string' ? { type: 'literal', value: button.label } : button.label, '', `${nodeId}/control/${button.id}/label`).text;
  const selected = button.action.type === 'surface' && button.action.command === 'toggle-draw' && armed;
  const off = !isEnabled(button.enabledWhen, env) || button.action.type === 'surface' && !enabled(button.action.command);
  return <button type="button" className="sh-dv-ctl-button" data-control={button.id} data-control-node={nodeId} data-ringed={ringed ? '' : undefined} data-dimmed={off ? '' : undefined} aria-label={words} aria-description={button.hint} title={button.hint} aria-disabled={off ? true : undefined} aria-pressed={selected || undefined} onClick={event => { event.stopPropagation(); if (!off) act(); }}><Glyph symbol={symbol} size={18}/></button>;
}
