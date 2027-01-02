import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { evaluateOperand, evaluatePredicate, resolveFill, scalarText } from '../../shared/composition/evaluator';
import { inkColor } from '../../shared/composition/ink-css';
import { commitRect, corners, defaultOrientation, handleHit, inRegion, insideRect, liveZones, moveRect, nudge, project, resizeRect, surfaceRecords, unproject, zoomAt, type Point, type Rect, type Transform } from '../../shared/composition/picture-surface-geometry';
import type { PictureSurface } from '../../shared/composition/picture-surface';
import { useRender } from '../render-context';
import { useEntityPictureResult, useHttpImage } from './live-image';
import { useOperand, type NodeOf } from './shared';
import { SurfaceControls, type SurfaceCommand } from './SurfaceControls';
import type { Json } from '../../shared/types';
import type { ActionStep } from '../../shared/composition/action-schema';
import './picture-surface.css';

const literal = (value: Json) => ({ type: 'literal' as const, value });
const rect = (value: unknown): Rect | undefined => Array.isArray(value) && value.length === 4 && value.every(Number.isFinite) ? value as Rect : undefined;
const pair = (value: unknown): Point | undefined => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) ? value as Point : undefined;
const color = (value: unknown, env: ReturnType<typeof useRender>['env']): string | undefined => value && typeof value === 'object' && 'type' in value && value.type === 'conditional' ? inkColor((resolveFill(value as never, env, undefined) as { look?: unknown }).look) : inkColor(value);
const path = (rings: Point[][], t: Transform): string => rings.map(ring => ring.map((point, i) => { const p = project(point, t); return `${i ? 'L' : 'M'}${p[0]},${p[1]}`; }).join(' ') + ' Z').join(' ');
const zoneRect = (r: Rect, t: Transform) => { const a = project([r[0], r[1]], t), b = project([r[2], r[3]], t); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]; };
const memoRecords = new WeakMap<object, Record<string, unknown>[]>();
function records(value: unknown, kind: 'regions' | 'paths' | 'pins') { if (!Array.isArray(value)) return []; const key = value as object; const cached = memoRecords.get(key); if (cached) return cached; const result = surfaceRecords(value, kind); memoRecords.set(key, result); return result; }
function picturePath(layer: Extract<PictureSurface['layers'][number], { kind: 'regions' | 'paths' }>, data: Record<string, unknown>[], t: Transform): string[] {
  return data.map(item => layer.kind === 'regions' ? path(item.polygons as Point[][], t) : (item.points as Point[]).map((point, i) => { const p = project(point, t); return `${i ? 'L' : 'M'}${p[0]},${p[1]}`; }).join(' '));
}
const LayerDrawing = memo(function LayerDrawing({ layer, data, t, env, selected }: { layer: PictureSurface['layers'][number]; data: Record<string, unknown>[]; t: Transform; env: ReturnType<typeof useRender>['env']; selected: string[] }) {
  const paths = useMemo(() => layer.kind === 'regions' || layer.kind === 'paths' ? picturePath(layer, data, t) : [], [data, t.width, t.height, t.aspect, t.orientation?.rotationDegrees, t.orientation?.flipHorizontal, t.orientation?.flipVertical, t.scale, t.pan[0], t.pan[1]]);
  return <g data-layer={layer.id}>{data.map((item, index) => {
    if (layer.kind === 'regions') {
      const chosen = typeof item.id === 'string' && selected.includes(item.id), style = { ...layer.style, ...(chosen ? layer.selectedStyle : {}) };
      return <path key={String(item.id)} d={paths[index]} fill={color(style.fill, env) ?? 'none'} stroke={color(style.stroke, env)} strokeWidth={style.strokeWidth ?? 1} strokeDasharray={style.dash?.join(' ')} fillRule="evenodd"/>;
    }
    if (layer.kind === 'paths') return <path key={String(item.id ?? index)} d={paths[index]} fill="none" stroke={color(layer.style.stroke, env)} strokeWidth={layer.style.strokeWidth} strokeDasharray={layer.style.dash?.join(' ')} opacity={layer.style.opacity ?? 1}/>;
    const p = project(item.at as Point, t);
    return <circle key={String(item.id)} cx={p[0]} cy={p[1]} r={layer.style.size / 2} fill={color(layer.style.tint, env)} stroke={color(layer.style.halo, env)}/>;
  })}</g>;
});
export function PictureSurfaceNode({ node }: { node: NodeOf<'picture-surface'> }) {
  const props = node.props, ctx = useRender(), env = ctx.env;
  const ref = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), live = useRef<SVGRectElement>(null), handles = useRef<SVGGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 }), [ratio, setRatio] = useState<number>(), [view, setView] = useState({ scale: props.panZoom?.minScale ?? 1, pan: [0, 0] as Point }), [armed, setArmed] = useState(false);
  const [drag, setDrag] = useState<{ kind: 'draw' | 'move' | 'resize' | 'pan'; anchor: Point; rect?: Rect; corner?: number; index?: number; pan?: Point; frame?: string }>();
  const dragRef = useRef<typeof drag>(undefined), frame = useRef(0), latest = useRef<{ rect?: Rect; pan?: Point }>({});
  const evaluate = (operand: PictureSurface['contentAspect']) => operand ? evaluateOperand(operand, env) : undefined;
  const val = (result: ReturnType<typeof evaluate>) => result?.status === 'value' ? result.value : undefined;
  const aspectResult = evaluate(props.contentAspect), aspect = aspectResult?.status === 'value' && typeof aspectResult.value === 'number' ? aspectResult.value : ratio ?? 1;
  const image = props.image?.type === 'entity-picture' ? props.image : undefined, http = props.image?.type === 'http-request' ? props.image : undefined;
  const entity = image?.sourceId ? env.read(image.sourceId, ['entityId']) : evaluate(image?.entity);
  const entityId = entity?.status === 'value' && typeof entity.value === 'string' ? entity.value : undefined;
  const revision = evaluate(image?.revision);
  const entityPicture = useEntityPictureResult(entityId, image?.refreshSeconds, revision?.status === 'value' ? scalarText(revision.value) : undefined), url = entityPicture.url, httpUrl = useHttpImage(http, http?.refreshSeconds);
  const picture = image ? url : httpUrl;
  const selected = ctx.local(props.selection?.stateId ?? '')?.value, zones = liveZones(selected, props.selection?.frameId ? scalarText(val(evaluate(props.selection.frameId))) : undefined);
  const frameValue = props.selection?.frameId ? scalarText(val(evaluate(props.selection.frameId))) : undefined;
  const editing = props.selection && props.selection.mode !== 'none' && (!props.selection.frameId || Boolean(frameValue));
  const editable = rect(val(evaluate(props.selection?.editable))) ?? [0, 0, 1, 1] as Rect, minimum = pair(val(evaluate(props.selection?.minimumSize))) ?? [.02, .02] as Point;
  const t: Transform = { width: size.width, height: size.height, aspect, orientation: props.orientation ?? defaultOrientation, scale: view.scale, pan: view.pan };
  const unavailable = props.unavailableWhen && evaluatePredicate(props.unavailableWhen, env) === 'yes';
  const dimmed = props.dimmedWhen && evaluatePredicate(props.dimmedWhen, env) === 'yes';
  const label = useOperand(props.label, '', `${node.id}/label`).text;
  useEffect(() => { const el = ref.current; if (!el) return; const read = () => setSize(old => old.width === el.clientWidth && old.height === el.clientHeight ? old : { width: el.clientWidth, height: el.clientHeight }); read(); if (typeof ResizeObserver === 'undefined') return; const observer = new ResizeObserver(read); observer.observe(el); return () => observer.disconnect(); }, []);
  useEffect(() => { if (dragRef.current && dragRef.current.frame !== frameValue) { dragRef.current = undefined; setDrag(undefined); latest.current = {}; } }, [frameValue]);
  const layers = useMemo(() => props.layers.map(layer => ({ layer, data: records(val(evaluateOperand(layer.items, env)), layer.kind) })), [props.layers, env]);
  const write = (next: Json[], change: string, index: number, r: Rect | [], count: number) => {
    if (!props.selection) return;
    const steps: ActionStep[] = [{ type: 'set-local', stateId: props.selection.stateId, value: literal(next) }];
    const scope = { index: 0, item: { change, index, rect: r, frameId: frameValue ?? '', count } };
    if (props.selection.onZonesChange) ctx.dispatch?.({ type: 'sequence', steps } as never, undefined, scope, undefined, ok => { if (ok && props.selection?.onZonesChange) ctx.run(props.selection.onZonesChange, undefined, scope); });
    else ctx.run({ type: 'sequence', steps } as never, undefined, scope);
  };
  const paint = (r: Rect | undefined) => {
    if (live.current) { if (!r) live.current.style.display = 'none'; else { const [x, y, w, h] = zoneRect(r, t); live.current.style.display = ''; live.current.setAttribute('x', String(x)); live.current.setAttribute('y', String(y)); live.current.setAttribute('width', String(w)); live.current.setAttribute('height', String(h)); } }
    if (handles.current) { if (!r) handles.current.style.display = 'none'; else { handles.current.style.display = ''; corners(r).forEach((point, i) => { const p = project(point, t), el = handles.current?.children[i]; el?.setAttribute('cx', String(p[0])); el?.setAttribute('cy', String(p[1])); }); } }
  };
  const pointOf = (event: PointerEvent): Point => { const box = ref.current!.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  const down = (event: PointerEvent) => {
    if ((event.target as HTMLElement).closest?.('button')) return;
    if (ctx.mode !== 'use' || unavailable) return;
    const point = pointOf(event), n = unproject(point, t);
    for (const { layer, data } of [...layers].reverse()) if (layer.kind === 'regions' && layer.onRegionTap) {
      const hit = [...data].reverse().find(item => inRegion(n, item.polygons as Point[][]));
      if (hit) { if (layer.tapEnabledWhen && evaluatePredicate(layer.tapEnabledWhen, { ...env, item: hit as Json }) !== 'yes') continue; ctx.run(layer.onRegionTap, undefined, { index: 0, item: { id: String(hit.id), label: String(hit.label ?? '') } }); return; }
    }
    if (armed && editing) { const field = props.selection && ctx.field(props.selection.stateId); if (props.selection?.mode === 'multi' && field?.type === 'list' && zones.length >= field.maxItems) return; dragRef.current = { kind: 'draw', anchor: n, frame: frameValue }; }
    else if (editing) {
      for (let index = zones.length - 1; index >= 0; index--) { const corner = handleHit(point, zones[index].rect, t); if (corner >= 0) { dragRef.current = { kind: 'resize', anchor: n, rect: zones[index].rect, corner, index, frame: frameValue }; break; } if (insideRect(n, zones[index].rect)) { dragRef.current = { kind: 'move', anchor: n, rect: zones[index].rect, index, frame: frameValue }; break; } }
    }
    if (!dragRef.current && props.panZoom && view.scale > 1) dragRef.current = { kind: 'pan', anchor: point, pan: view.pan, frame: frameValue };
    if (dragRef.current) { event.currentTarget.setPointerCapture?.(event.pointerId); setDrag(dragRef.current); }
  };
  const move = (event: PointerEvent) => {
    const d = dragRef.current; if (!d || d.frame !== frameValue) return; event.preventDefault();
    const p = pointOf(event), n = unproject(p, t);
    if (d.kind === 'pan') { latest.current.pan = [d.pan![0] + p[0] - d.anchor[0], d.pan![1] + p[1] - d.anchor[1]]; }
    else if (d.kind === 'draw') latest.current.rect = commitRect([d.anchor[0], d.anchor[1], n[0], n[1]], editable, minimum);
    else if (d.kind === 'move') latest.current.rect = moveRect(d.rect!, [n[0] - d.anchor[0], n[1] - d.anchor[1]], editable);
    else latest.current.rect = resizeRect(d.rect!, d.corner!, n, editable, minimum);
    if (frame.current) return; frame.current = requestAnimationFrame(() => { frame.current = 0; if (latest.current.pan) { if (svg.current) svg.current.style.transform = `translate(${latest.current.pan[0] - view.pan[0]}px,${latest.current.pan[1] - view.pan[1]}px)`; } else paint(latest.current.rect); });
  };
  const up = () => {
    const d = dragRef.current; if (!d) return; dragRef.current = undefined; setDrag(undefined);
    if (frame.current) { cancelAnimationFrame(frame.current); frame.current = 0; }
    if (svg.current) svg.current.style.transform = '';
    if (d.frame !== frameValue) { latest.current = {}; paint(undefined); return; }
    if (d.kind === 'pan' && latest.current.pan) setView(old => ({ ...old, pan: latest.current.pan! }));
    if (d.kind !== 'pan' && latest.current.rect) {
      const r = commitRect(latest.current.rect, editable, minimum), next = [...zones]; if (d.kind === 'draw' && props.selection?.mode === 'single') next.splice(0, next.length, { rect: r, frameId: frameValue ?? '' }); else if (d.kind === 'draw') next.push({ rect: r, frameId: frameValue ?? '' }); else next[d.index!] = { rect: r, frameId: frameValue ?? '' };
      write(next as unknown as Json[], d.kind === 'draw' ? 'draw' : 'edit', d.index ?? next.length - 1, r, next.length); if (props.selection?.mode === 'single') setArmed(false);
    }
    latest.current = {}; paint(undefined);
  };
  const command = (command: SurfaceCommand) => {
    if (command === 'reset-view') setView({ scale: props.panZoom?.minScale ?? 1, pan: [0, 0] });
    if (command === 'zoom-in' || command === 'zoom-out') { const scale = view.scale * (command === 'zoom-in' ? 1.5 : 1 / 1.5), next = zoomAt(t, scale, [size.width / 2, size.height / 2], props.panZoom?.minScale ?? 1, props.panZoom?.maxScale ?? 1); setView({ scale: next.scale, pan: next.pan }); }
    if (command === 'toggle-draw') setArmed(value => !value);
    if (command === 'clear-zones') write([], 'clear', -1, [], 0);
  };
  const enabled = (command: SurfaceCommand) => {
    if (unavailable || props.image && !picture) return false;
    if (command === 'reset-view') return view.scale !== (props.panZoom?.minScale ?? 1) || view.pan[0] !== 0 || view.pan[1] !== 0;
    if (command === 'zoom-in') return Boolean(props.panZoom && view.scale < props.panZoom.maxScale);
    if (command === 'zoom-out') return Boolean(props.panZoom && view.scale > props.panZoom.minScale);
    if (command === 'toggle-draw') return Boolean(editing);
    return Boolean(editing && zones.length);
  };
  useEffect(() => { if (editing && !zones.length) setArmed(true); }, [editing, zones.length]);
  return <div ref={ref} className="sh-surface" data-testid="picture-surface" data-dimmed={dimmed || undefined} data-drag={drag?.kind} data-armed={armed || undefined} role="group" aria-label={label} style={{ '--surface-height': props.size.type === 'height' ? `${props.size.points}px` : undefined, aspectRatio: props.size.type === 'ratio' ? props.size.value : undefined, background: color(props.background, env) } as CSSProperties} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { dragRef.current = undefined; setDrag(undefined); latest.current = {}; paint(undefined); }} onDoubleClick={() => props.panZoom && command('reset-view')} onWheel={event => { if (!props.panZoom || ctx.mode !== 'use') return; event.preventDefault(); const next = zoomAt(t, view.scale * (event.deltaY < 0 ? 1.1 : 1 / 1.1), pointOf(event as unknown as PointerEvent), props.panZoom.minScale, props.panZoom.maxScale); setView({ scale: next.scale, pan: next.pan }); }}>
    <div className="sh-surface-stage" style={{ opacity: dimmed ? .72 : undefined }}>
      {picture && <img src={picture} alt="" draggable={false} onLoad={event => { const el = event.currentTarget; if (el.naturalWidth && el.naturalHeight) setRatio(el.naturalWidth / el.naturalHeight); }} style={{ position: 'absolute', left: '50%', top: '50%', width: aspect * Math.min(size.width / (t.orientation?.rotationDegrees === 90 || t.orientation?.rotationDegrees === 270 ? 1 : aspect), size.height / (t.orientation?.rotationDegrees === 90 || t.orientation?.rotationDegrees === 270 ? aspect : 1)) * view.scale, height: Math.min(size.width / (t.orientation?.rotationDegrees === 90 || t.orientation?.rotationDegrees === 270 ? 1 : aspect), size.height / (t.orientation?.rotationDegrees === 90 || t.orientation?.rotationDegrees === 270 ? aspect : 1)) * view.scale, transform: `translate(-50%,-50%) translate(${view.pan[0]}px,${view.pan[1]}px) rotate(${t.orientation?.rotationDegrees ?? 0}deg) scale(${t.orientation?.flipHorizontal ? -1 : 1},${t.orientation?.flipVertical ? -1 : 1})` }}/>}
      <svg ref={svg} className="sh-surface-svg" width="100%" height="100%" aria-hidden="true">{!unavailable && layers.map(({ layer, data }) => <LayerDrawing key={layer.id} layer={layer} data={data} t={t} env={env} selected={layer.kind === 'regions' && layer.selected ? val(evaluateOperand(layer.selected, env)) as string[] ?? [] : []}/>)}</svg>
      {zones.map((zone, i) => { const [x, y, w, h] = zoneRect(zone.rect, t); return <svg key={i} className="sh-surface-svg" width="100%" height="100%" aria-hidden><rect x={x} y={y} width={w} height={h} fill={color(props.selection?.style?.fill, env) ?? 'rgba(80,180,255,.24)'} stroke={color(props.selection?.style?.stroke, env) ?? '#8FD6FF'} strokeWidth={props.selection?.style?.strokeWidth ?? 2.5} strokeDasharray={props.selection?.mode === 'none' ? '7 5' : undefined}/></svg>; })}
      <svg className="sh-surface-svg" width="100%" height="100%" aria-hidden><rect ref={live} style={{ display: 'none' }} fill="rgba(80,180,255,.24)" stroke="#8FD6FF" strokeWidth="2.5"/><g ref={handles} style={{ display: 'none' }}>{[0, 1, 2, 3].map(i => <circle key={i} r="5" fill="#8FD6FF"/>)}</g></svg>
    </div>
    {dimmed && <div className="sh-surface-scrim"/>}
    {(!picture && props.image || unavailable) && <span className="sh-surface-note">{unavailable || entityPicture.failed ? props.unavailableText : props.loadingText}</span>}
    <SurfaceControls nodeId={node.id} groups={props.controls} enabled={enabled} armed={armed} command={command}/>
  </div>;
}
