import { useEffect, useRef, useState } from 'react';
import type { Json } from '../../shared/types';
import type { LegacyBoundControlNode } from '../../shared/composition/schema';
import { useHoldRepeat } from './useHoldRepeat';
import { useSettledCommit } from './useSettledCommit';
import './controls.css';

export function HoldButton({ label, config, disabled, fire }: { label: string; config: { initialDelayMs: number; repeatIntervalMs: number } | undefined; disabled: boolean; fire(): void | boolean | Promise<unknown> }) {
  const hold = useHoldRepeat(config, fire, disabled);
  return <button type="button" disabled={disabled} onPointerDown={hold.start} onPointerUp={hold.release} onPointerCancel={hold.stop} onPointerLeave={hold.stop} onBlur={hold.stop} onClick={event => { if (event.detail === 0) fire(); }}>{label}</button>;
}
export function TextSubmit({ config, value, disabled, send }: { config: NonNullable<LegacyBoundControlNode['props']['input']>; value?: Json; disabled: boolean; send(value: string): void | boolean | Promise<unknown> }) {
  const [draft, setDraft] = useState(typeof value === 'string' ? value : '');
  const [editing, setEditing] = useState(false), [composing, setComposing] = useState(false);
  const focused = useRef(false), dirty = useRef(false);
  useEffect(() => { if (!focused.current && !dirty.current && typeof value === 'string') setDraft(value); }, [value]);
  const submit = async () => { const next = config.trim === false ? draft : draft.trim(); if (!next || composing) return; try { const result = await send(next); if (result !== false) { dirty.current = false; if (config.clearOnSubmit !== false) setDraft(''); setEditing(false); } } catch { /* Keep the draft for retry. */ } };
  return <div><input aria-label={config.placeholder ?? 'Text'} placeholder={config.placeholder} maxLength={config.maxLength} autoCorrect={config.autocorrect ? 'on' : 'off'} disabled={disabled} value={draft} onFocus={() => { focused.current = true; if (!dirty.current && typeof value === 'string') setDraft(value); setEditing(true); }} onBlur={() => { focused.current = false; if (!dirty.current && typeof value === 'string') setDraft(value); }} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={event => { dirty.current = true; setEditing(true); setDraft(event.target.value); }} onKeyDown={event => { if (event.key === 'Enter' && !composing && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }}/><button type="button" disabled={disabled || !(config.trim === false ? draft : draft.trim())} onClick={() => void submit()}>{config.submitLabel}</button></div>;
}
export function ClockInput({ kind, value, disabled, send, min, max, quietMs = 600 }: { kind: 'time' | 'date'; value?: Json; disabled: boolean; send(value: string): unknown; min?: string; max?: string; quietMs?: number }) {
  const pending = useRef(false), [draft, setDraft] = useState<string>();
  const commit = useSettledCommit((next: string) => { pending.current = false; return send(next); }, quietMs);
  const reversed = min !== undefined && max !== undefined && min > max;
  return <input type={kind} aria-label={kind === 'time' ? 'Time' : 'Date'} disabled={disabled || reversed} min={min} max={max} value={draft ?? (typeof value === 'string' ? value : '')} onChange={event => { const next = event.target.value; if (!next || min && next < min || max && next > max) return; setDraft(next); pending.current = true; commit(next); }} onBlur={() => { if (pending.current && draft !== undefined) { pending.current = false; commit(draft, true); } }}/>;
}
const hsPosition = (hue: number, saturation: number) => ({ x: Math.cos(hue * Math.PI / 180) * saturation / 100, y: Math.sin(hue * Math.PI / 180) * saturation / 100 });
const rgbToHs = (rgb: number[]) => {
  const [r, g, b] = rgb.map(value => value / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  const hue = !delta ? 0 : max === r ? 60 * ((g - b) / delta % 6) : max === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
  return [(hue + 360) % 360, max ? delta / max * 100 : 0];
};
const hsToRgb = (hue: number, saturation: number) => {
  const chroma = saturation / 100, section = ((hue % 360) + 360) % 360 / 60, x = chroma * (1 - Math.abs(section % 2 - 1));
  const [r, g, b] = section < 1 ? [chroma, x, 0] : section < 2 ? [x, chroma, 0] : section < 3 ? [0, chroma, x] : section < 4 ? [0, x, chroma] : section < 5 ? [x, 0, chroma] : [chroma, 0, x];
  return [r, g, b].map(value => Math.round((value + 1 - chroma) * 255));
};
export function ColorPicker({ config, disabled, send, quietMs = 250, activeMode, values = {} }: { config: NonNullable<LegacyBoundControlNode['props']['color']>; disabled: boolean; send(mode: string, value: Json): void; quietMs?: number; activeMode?: string; values?: Record<string, Json> }) {
  const [open, setOpen] = useState(false), [mode, setMode] = useState(config.channels.find(channel => channel.mode === activeMode)?.mode ?? config.channels[0].mode);
  const [rgb, setRgb] = useState(Array.isArray(values.rgb) ? values.rgb.filter((item): item is number => typeof item === 'number') : [255, 170, 60]), [hs, setHs] = useState(Array.isArray(values.hs) ? values.hs.filter((item): item is number => typeof item === 'number') : [35, 75]), [kelvin, setKelvin] = useState(typeof values.kelvin === 'number' ? values.kelvin : 4000);
  useEffect(() => { if (config.channels.some(channel => channel.mode === activeMode)) setMode(activeMode as typeof mode); }, [activeMode, config.channels]);
  const wheel = useRef<HTMLDivElement>(null), drag = useRef(false), tap = useRef<{ x: number; y: number } | undefined>(undefined), last = useRef(0), pending = useRef<{ mode: string; value: Json } | undefined>(undefined), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const channel = config.channels.find(channel => channel.mode === mode);
  const flush = () => { if (timer.current) clearTimeout(timer.current); timer.current = undefined; if (pending.current) { const next = pending.current; pending.current = undefined; send(next.mode, next.value); } };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const emit = (mode: string, value: Json, final = false) => {
    pending.current = { mode, value };
    if (final) { flush(); return; }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, quietMs);
  };
  const position = hsPosition(hs[0], hs[1]);
  const fromPoint = (x: number, y: number) => {
    const rect = wheel.current?.getBoundingClientRect(); if (!rect?.width || !rect.height) return;
    const nx = (x - rect.left - rect.width / 2) / (rect.width / 2), ny = (y - rect.top - rect.height / 2) / (rect.height / 2);
    const saturation = Math.min(100, Math.round(Math.hypot(nx, ny) * 100)), hue = (Math.round(Math.atan2(ny, nx) * 180 / Math.PI) + 360) % 360;
    return [hue, saturation];
  };
  const hsChange = (next: number[], final = false) => { setHs(next); const rgb = hsToRgb(next[0], next[1]); setRgb(rgb); if (config.channels.some(channel => channel.mode === 'hs')) emit('hs', next, final); else emit('rgb', rgb, final); };
  const rgbChange = (next: number[]) => { setRgb(next); setHs(rgbToHs(next)); emit('rgb', next); };
  const kelvinChannel = config.channels.find(channel => channel.mode === 'kelvin');
  const temperature = (value: number) => { if (kelvinChannel?.mode !== 'kelvin') return; const next = Math.min(kelvinChannel.range.max, Math.max(kelvinChannel.range.min, kelvinChannel.range.min + Math.round((value - kelvinChannel.range.min) / kelvinChannel.range.step) * kelvinChannel.range.step)); setKelvin(next); emit('kelvin', next); };
  return <div className="sh-bound-color"><div className="sh-color-rest"><div className="sh-color-swatches">{config.presets?.map(preset => <button type="button" key={preset.id} aria-label={preset.label} disabled={disabled} onClick={() => { if (preset.mode === 'rgb' && Array.isArray(preset.value)) { const next = preset.value.filter((item): item is number => typeof item === 'number'); setRgb(next); setHs(rgbToHs(next)); } if (preset.mode === 'hs' && Array.isArray(preset.value)) setHs(preset.value.filter((item): item is number => typeof item === 'number')); if (preset.mode === 'kelvin' && typeof preset.value === 'number') setKelvin(preset.value); emit(preset.mode, preset.value, true); }} style={{ background: preset.mode === 'rgb' && Array.isArray(preset.value) ? `rgb(${preset.value.join(',')})` : preset.mode === 'hs' && Array.isArray(preset.value) ? `hsl(${preset.value[0]} ${preset.value[1]}% 50%)` : preset.mode === 'kelvin' ? 'linear-gradient(to right, #ff9e46, #80bfff)' : undefined }}>{preset.label}</button>)}</div>
    {kelvinChannel?.mode === 'kelvin' && <input type="range" aria-label="Kelvin gradient" min={kelvinChannel.range.min} max={kelvinChannel.range.max} step={kelvinChannel.range.step} value={kelvin} disabled={disabled} onChange={event => temperature(Number(event.target.value))}/>}
    <button type="button" className="sh-color-well" aria-label="Color" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)} style={{ background: `rgb(${rgb.join(',')})` }}><span>Color</span></button></div>
    {open && <div className="sh-color-popover" role="dialog" aria-label="Color picker"><button type="button" onClick={() => setOpen(false)}>Close</button><select aria-label="Color mode" value={mode} onChange={event => setMode(event.target.value as typeof mode)}>{config.channels.map(channel => <option key={channel.mode}>{channel.mode}</option>)}</select>
      {(mode === 'rgb' || mode === 'hs') && rgb.map((value, index) => <input key={index} type="number" min={0} max={255} aria-label={['Red', 'Green', 'Blue'][index]} value={value} onChange={event => { const next = [...rgb]; next[index] = Math.max(0, Math.min(255, Number(event.target.value))); rgbChange(next); if (mode === 'hs') emit('hs', rgbToHs(next)); }}/>)}
      {(mode === 'hs' || mode === 'rgb') && <div ref={wheel} role="slider" tabIndex={0} aria-label="Hue and saturation" aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(hs[0])} data-testid="color-wheel-overlay" style={{ width: 200, height: 200, margin: '8px auto', borderRadius: '50%', position: 'relative', touchAction: 'none', background: 'radial-gradient(circle, white 0%, transparent 70%), conic-gradient(from 90deg, red, yellow, lime, cyan, blue, magenta, red)' }}
        onPointerDown={event => { const rect = event.currentTarget.getBoundingClientRect(), point = hsPosition(hs[0], hs[1]); const x = rect.left + rect.width / 2 + point.x * rect.width / 2, y = rect.top + rect.height / 2 + point.y * rect.height / 2; drag.current = Math.hypot(event.clientX - x, event.clientY - y) <= 28; tap.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture?.(event.pointerId); if (drag.current) { const next = fromPoint(event.clientX, event.clientY); if (next) hsChange(next); } }}
        onPointerMove={event => { if (!drag.current) return; const next = fromPoint(event.clientX, event.clientY); if (next && Date.now() - last.current >= 90) { last.current = Date.now(); hsChange(next); } }}
        onPointerUp={event => { const next = fromPoint(event.clientX, event.clientY); if (next && (drag.current || tap.current && Math.hypot(event.clientX - tap.current.x, event.clientY - tap.current.y) <= 10)) hsChange(next, true); drag.current = false; tap.current = undefined; }}
        onPointerCancel={() => { drag.current = false; tap.current = undefined; }}
        onKeyDown={event => { const step = event.shiftKey ? 15 : 5; let next: number[] | undefined; if (event.key === 'ArrowLeft') next = [(hs[0] - step + 360) % 360, hs[1]]; if (event.key === 'ArrowRight') next = [(hs[0] + step) % 360, hs[1]]; if (event.key === 'ArrowDown') next = [hs[0], Math.max(0, hs[1] - step)]; if (event.key === 'ArrowUp') next = [hs[0], Math.min(100, hs[1] + step)]; if (next) { event.preventDefault(); hsChange(next, true); } }}>
        <span data-testid="color-wheel-marker" aria-hidden style={{ position: 'absolute', width: 14, height: 14, border: '2px solid white', borderRadius: '50%', boxShadow: '0 0 0 1px black', left: `${(position.x + 1) * 50}%`, top: `${(position.y + 1) * 50}%`, transform: 'translate(-50%, -50%)' }}/></div>}
      {mode === 'kelvin' && channel?.mode === 'kelvin' && <><div role="slider" tabIndex={0} aria-label="Kelvin track" aria-valuemin={channel.range.min} aria-valuemax={channel.range.max} aria-valuenow={kelvin} style={{ height: 28, margin: '8px 0', borderRadius: 16, background: 'linear-gradient(to right, #ff9e46, white, #80bfff)', position: 'relative' }} onPointerDown={({ currentTarget, clientX }) => { const rect = currentTarget.getBoundingClientRect(); temperature(channel.range.min + (clientX - rect.left) / rect.width * (channel.range.max - channel.range.min)); }} onKeyDown={event => { const { key, shiftKey, preventDefault } = event, step = channel.range.step * (shiftKey ? 5 : 1); if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'Home', 'End'].includes(key)) { preventDefault.call(event); temperature(key === 'Home' ? channel.range.min : key === 'End' ? channel.range.max : kelvin + (['ArrowLeft', 'ArrowDown'].includes(key) ? -step : step)); } }}><span style={{ position: 'absolute', left: `${(kelvin - channel.range.min) / (channel.range.max - channel.range.min) * 100}%`, top: 3, width: 22, height: 22, borderRadius: '50%', border: '2px solid white' }}/></div><input type="number" aria-label="Kelvin" min={channel.range.min} max={channel.range.max} step={channel.range.step} value={kelvin} onChange={({ target }) => temperature(Number(target.value))}/></>}
    </div>}
  </div>;
}
