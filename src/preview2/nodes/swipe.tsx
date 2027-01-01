import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { defaultDetent, type TileSwipe } from '../../shared/composition/tile-swipe';
import { useRender } from '../render-context';
import {
  adjust, bubbleText, crossesDetent, fraction, releasePlans, SWIPE_THRESHOLD, valueAtX,
} from '../tile-swipe';
import './swipe.css';

/** What a swiped tile hands its frame: the setting, the value the tile shows now, and what a release does. */
export interface SwipeSpec {
  kind: 'state';
  swipe: TileSwipe;
  /** The number the tile shows now; undefined while it has none (no swipe then). */
  current: number | undefined;
  /** False while the tile is unavailable or its `enabledWhen` does not hold. */
  enabled: boolean;
  /** What is adjusted, for the accessible name: "brightness", "position". */
  label: string;
  /** One call with the snapped value. */
  commit(value: number): void;
  begin?(value: number): boolean | void;
  move?(value: number): void;
  cancel?(): void;
  step?(value: number): void;
}
/** The share of the range a tile's band shows now: its dragged or live value, or none when the band is off or there is no value. */
export const bandShare = (spec: SwipeSpec | undefined, shown: number | undefined): number | null =>
  !spec || spec.swipe.band === false || shown === undefined ? null : fraction(shown, spec.swipe.range);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const finite = (value: number | undefined, fallback = 0) => value !== undefined && Number.isFinite(value) ? value : fallback;

export interface SwipeTrackInsets { top: number; bottom: number; leading: number; trailing: number }
export interface SwipeTrack extends SwipeTrackInsets { readonly trackTop: number; readonly trackBottom: number; readonly trackLeading: number; readonly trackTrailing: number; readonly inlineDiscCount: number; readonly stripWidth: number; readonly chevronReserve: number }
export interface SwipeTrackInput { fit?: 'natural' | 'ticker' | 'below'; inlineDiscCount?: number; discs?: number | readonly unknown[]; showsChevron?: boolean; rtl?: boolean }
/** The insets are logical in both directions; the band and grabber share this exact track, not the tile's full width. */
export function swipeTrackMetrics({ fit, inlineDiscCount, discs = 0, showsChevron = false }: SwipeTrackInput): SwipeTrack {
  const count = Math.max(0, finite(inlineDiscCount ?? (typeof discs === 'number' ? discs : discs.length)));
  const inline = fit === 'below' ? 0 : count;
  const stripWidth = inline > 0 ? inline * 44 + (inline - 1) * 8 : 0;
  const chevronReserve = showsChevron ? 20 : 0;
  const trailing = stripWidth === 0 && chevronReserve === 0 ? 3 : 12 + chevronReserve + stripWidth + 8;
  const top = 3, bottom = fit === 'below' ? 52 : 3, leading = 3;
  return Object.defineProperties({ top, bottom, leading, trailing }, {
    trackTop: { get: () => top }, trackBottom: { get: () => bottom }, trackLeading: { get: () => leading }, trackTrailing: { get: () => trailing },
    inlineDiscCount: { get: () => inline }, stripWidth: { get: () => stripWidth }, chevronReserve: { get: () => chevronReserve },
  }) as SwipeTrack;
}
export const swipeTrackStyle = (track: SwipeTrackInsets): CSSProperties => ({
  '--sh-track-top': `${track.top}px`, '--sh-track-bottom': `${track.bottom}px`,
  '--sh-track-leading': `${track.leading}px`, '--sh-track-trailing': `${track.trailing}px`,
} as CSSProperties);

export interface GrabberPlacementInput {
  level: number; tileWidth: number; tileHeight: number; track: SwipeTrackInsets; dragging?: boolean; rtl?: boolean; available?: boolean;
}
export interface GrabberPlacement { x: number; y: number; width: number; height: number; trackWidth: number; trackHeight: number; visible: boolean }
/** Physical x in the tile; RTL mirrors only the pill, so measured ink and rectangular clips remain in physical coordinates. */
export function grabberPlacement({ level, tileWidth, tileHeight, track, dragging = false, rtl = false, available = true }: GrabberPlacementInput): GrabberPlacement {
  const width = dragging ? 13 : 11, trackWidth = Math.max(0, tileWidth - track.leading - track.trailing);
  const trackHeight = Math.max(0, tileHeight - track.top - track.bottom);
  const height = dragging ? Math.min(36, Math.max(18, Math.floor(trackHeight - 12))) : Math.min(30, Math.max(16, Math.floor(trackHeight - 16)));
  const visible = available && trackWidth >= width + 12 && trackHeight >= 16;
  const fillWidth = trackWidth * clamp(finite(level), 0, 1);
  const x = clamp(track.leading + fillWidth - width - 5, track.leading + 6, track.leading + trackWidth - width - 6);
  return { x: rtl ? tileWidth - x - width : x, y: track.top + (trackHeight - height) / 2, width, height, trackWidth, trackHeight, visible };
}
/** The pill centre's ground, in logical coordinates, at the exact inset band's edge. The old positional helper remains pure for callers/tests. */
export function grabberInBand(share: number, width: number, trailing = 3, rtl = false, leading = 3, dragging = false): boolean {
  if (!(share > 0)) return false;
  const track = { top: 3, bottom: 3, leading, trailing };
  const pill = grabberPlacement({ level: share, tileWidth: width, tileHeight: 72, track, dragging, rtl });
  const center = rtl ? width - pill.x - pill.width / 2 : pill.x + pill.width / 2;
  return center < leading + pill.trackWidth * clamp(share, 0, 1);
}

export interface GrabberInkZone { minX: number; maxX: number }
export type GrabberScissorRegime = 'clear' | 'inside' | 'leading' | 'trailing';
export interface GrabberScissorLayer { visible: boolean; clip: string }
export interface GrabberScissorSplit { regime: GrabberScissorRegime; sharp: GrabberScissorLayer; frosted: GrabberScissorLayer }
const clip = (left: number, right: number, width: number) => `inset(0 ${Math.max(0, width - right)}px 0 ${left}px)`;
const complementClip = (min: number, max: number) =>
  `polygon(0 0, ${min}px 0, ${min}px 100%, 0 100%, 0 0, ${max}px 0, 100% 0, 100% 100%, ${max}px 100%, ${max}px 0)`;
/** Rectangular scissor clips, including a strictly open-space sharp side when the pill straddles either edge of the ink (or glides across it). */
export function grabberScissorSplit({ pillX, pillWidth, zoneMinX, zoneMaxX, tileWidth, trackWidth = tileWidth, available = true, sweepMinX, sweepMaxX }: {
  pillX: number; pillWidth: number; zoneMinX?: number; zoneMaxX?: number; tileWidth: number; trackWidth?: number; rtl?: boolean; available?: boolean; sweepMinX?: number; sweepMaxX?: number;
}): GrabberScissorSplit {
  const hidden = { visible: false, clip: clip(0, 0, tileWidth) };
  if (!available || !(tileWidth > 0) || !(pillWidth > 0) || trackWidth < pillWidth + 12) return { regime: 'clear', sharp: hidden, frosted: hidden };
  const full = { visible: true, clip: 'inset(0)' };
  const min = clamp(finite(zoneMinX, 0), 0, tileWidth), max = clamp(finite(zoneMaxX, 0), min, tileWidth);
  const start = sweepMinX !== undefined ? Math.min(pillX, sweepMinX) : pillX;
  const end = sweepMaxX !== undefined ? Math.max(pillX + pillWidth, sweepMaxX) : pillX + pillWidth;
  if (zoneMinX === undefined || zoneMaxX === undefined || max <= min || end <= min || start >= max) return { regime: 'clear', sharp: full, frosted: hidden };
  const frosted = { visible: true, clip: clip(min, max, tileWidth) };
  if (start >= min && end <= max) return { regime: 'inside', sharp: hidden, frosted };
  const leading = start < min, trailing = end > max;
  if (leading && trailing) return { regime: pillX + pillWidth > max ? 'trailing' : 'leading', sharp: { visible: true, clip: complementClip(min, max) }, frosted };
  return { regime: leading ? 'leading' : 'trailing', sharp: { visible: true, clip: leading ? clip(0, min, tileWidth) : clip(max, tileWidth, tileWidth) }, frosted };
}

const SHARP_SPRITE_PAD = 4;
const FROSTED_SPRITE_SIGMA = 2.6;
const FROSTED_SPRITE_PAD = Math.ceil(3 * FROSTED_SPRITE_SIGMA) + 4;
const sharpSpriteCache = new Map<string, string>();
const frostedSpriteCache = new Map<string, string>();

/** Pre-baked sharp pill sprite cached by `(width, height, dragging, contrast)` so rendering uses zero live CSS box-shadows. */
export function grabberSharpSprite(width: number, height: number, _polarity: 'light' | 'dark', dragging: boolean, highContrast = false): string {
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
  const scale = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 3);
  const key = `${w}x${h}:${scale}:${dragging ? 1 : 0}:${highContrast ? 1 : 0}`;
  const cached = sharpSpriteCache.get(key);
  if (cached) return cached;
  const pad = SHARP_SPRITE_PAD, cw = w + pad * 2, ch = h + pad * 2;
  const stemW = 3, stemH = dragging ? Math.min(18, Math.max(8, h - 12)) : Math.min(14, Math.max(6, h - 12));
  const stemX = pad + (w - stemW) / 2, stemY = pad + (h - stemH) / 2;
  const stemColor = '#8E8E93';
  const rimColor = highContrast ? 'rgba(0,0,0,0.32)' : 'rgba(0,0,0,0.12)';
  const rimWidth = highContrast ? 1 : 0.5;
  const inset = rimWidth / 2;
  if (typeof document !== 'undefined' && typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(cw * scale);
      canvas.height = Math.ceil(ch * scale);
      const ctx = canvas.getContext('2d');
      if (ctx && typeof ctx.roundRect === 'function') {
        ctx.scale(scale, scale);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.22)';
        ctx.shadowBlur = 2.5 * scale;
        ctx.shadowOffsetY = 1 * scale;
        ctx.beginPath();
        ctx.roundRect(pad, pad, w, h, w / 2);
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.roundRect(pad + inset, pad + inset, w - rimWidth, h - rimWidth, (w - rimWidth) / 2);
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = rimWidth;
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(stemX, stemY, stemW, stemH, stemW / 2);
        ctx.fillStyle = stemColor;
        ctx.fill();
        const png = canvas.toDataURL('image/png');
        if (png.startsWith('data:image/png')) { sharpSpriteCache.set(key, png); return png; }
      }
    } catch { /* fall through to static SVG sprite in non-canvas environments */ }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}" viewBox="0 0 ${cw} ${ch}"><rect x="${pad - 0.5}" y="${pad + 1}" width="${w + 1}" height="${h + 0.5}" rx="${(w + 1) / 2}" fill="rgba(0,0,0,0.16)"/><rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${w / 2}" fill="rgba(255,255,255,0.96)"/><rect x="${pad + inset}" y="${pad + inset}" width="${w - rimWidth}" height="${h - rimWidth}" rx="${(w - rimWidth) / 2}" fill="none" stroke="${rimColor}" stroke-width="${rimWidth}"/><rect x="${stemX}" y="${stemY}" width="${stemW}" height="${stemH}" rx="${stemW / 2}" fill="${stemColor}"/></svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  sharpSpriteCache.set(key, uri);
  return uri;
}

/** Pre-baked frosted pill sprite cached by `(width, height, polarity, dragging)` so rendering uses zero per-frame CSS or SVG blur filters. */
export function grabberFrostedSprite(width: number, height: number, polarity: 'light' | 'dark', dragging: boolean): string {
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
  const scale = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 3);
  const key = `${w}x${h}:${scale}:${polarity}:${dragging ? 1 : 0}`;
  const cached = frostedSpriteCache.get(key);
  if (cached) return cached;
  const pad = FROSTED_SPRITE_PAD, cw = w + pad * 2, ch = h + pad * 2;
  const stemW = 3, stemH = dragging ? Math.min(18, Math.max(8, h - 12)) : Math.min(14, Math.max(6, h - 12));
  const stemX = pad + (w - stemW) / 2, stemY = pad + (h - stemH) / 2;
  const stemColor = polarity === 'dark' ? '#54545A' : '#8E8E93';
  const warmHalo = polarity === 'dark';
  if (typeof document !== 'undefined' && typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
    try {
      const canvas = document.createElement('canvas');
      const src = document.createElement('canvas');
      canvas.width = src.width = Math.ceil(cw * scale);
      canvas.height = src.height = Math.ceil(ch * scale);
      const ctx = canvas.getContext('2d');
      const sctx = src.getContext('2d');
      if (ctx && sctx && typeof sctx.roundRect === 'function') {
        sctx.scale(scale, scale);
        if (warmHalo) {
          sctx.beginPath();
          sctx.roundRect(pad - 1, pad - 1, w + 2, h + 2, (w + 2) / 2);
          sctx.fillStyle = 'rgba(110,80,30,0.22)';
          sctx.fill();
        }
        sctx.beginPath();
        sctx.roundRect(pad, pad, w, h, w / 2);
        sctx.fillStyle = 'rgba(255,255,255,0.96)';
        sctx.fill();
        sctx.beginPath();
        sctx.roundRect(stemX, stemY, stemW, stemH, stemW / 2);
        sctx.fillStyle = stemColor;
        sctx.fill();
        ctx.filter = `blur(${FROSTED_SPRITE_SIGMA * scale}px)`;
        ctx.drawImage(src, 0, 0);
        const png = canvas.toDataURL('image/png');
        if (png.startsWith('data:image/png')) { frostedSpriteCache.set(key, png); return png; }
      }
    } catch { /* fall through to static SVG sprite in non-canvas environments */ }
  }
  const haloSvg = warmHalo ? `<rect x="${pad - 1}" y="${pad - 1}" width="${w + 2}" height="${h + 2}" rx="${(w + 2) / 2}" fill="rgba(110,80,30,0.22)"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}" viewBox="0 0 ${cw} ${ch}"><rect x="${pad - 3}" y="${pad - 3}" width="${w + 6}" height="${h + 6}" rx="${(w + 6) / 2}" fill="rgba(255,255,255,0.22)"/><rect x="${pad - 1.5}" y="${pad - 1.5}" width="${w + 3}" height="${h + 3}" rx="${(w + 3) / 2}" fill="rgba(255,255,255,0.45)"/>${haloSvg}<rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${w / 2}" fill="rgba(255,255,255,0.88)"/><rect x="${stemX}" y="${stemY}" width="${stemW}" height="${stemH}" rx="${stemW / 2}" fill="${stemColor}" opacity="0.72"/></svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  frostedSpriteCache.set(key, uri);
  return uri;
}

/** Existing tile-ground ink tokens are `#1C1C1E`/`#FFFFFF`, or an appearance pair. The default follows the page/sheet. */
export function grabberInkPolarity(ink: string | undefined, darkAppearance: boolean, surface: 'page' | 'sheet'): 'light' | 'dark' {
  const token = ink?.match(/^light-dark\((.*), (.*)\)$/);
  const resolved = (token ? token[darkAppearance ? 2 : 1] : ink)?.trim().toLowerCase();
  if (resolved === 'dark' || resolved === '#1c1c1e' || resolved === '#000' || resolved === '#000000') return 'dark';
  if (resolved === 'light' || resolved === '#fff' || resolved === '#ffffff') return 'light';
  return surface === 'sheet' && !darkAppearance ? 'dark' : 'light';
}

const inkText = (value: string) => value.replace(/\s+/g, ' ').trim();
/** Tight horizontal ink in tile coordinates. Fallback is deterministic in jsdom; real browsers measure the inline text, clamped to its label box. */
export function measureGrabberInk(tile: HTMLElement, width: number, track: SwipeTrackInsets): GrabberInkZone | undefined {
  const body = tile.querySelector<HTMLElement>('.sh-tile-body') ?? tile;
  const tileBox = tile.getBoundingClientRect(), rtl = getComputedStyle(tile).direction === 'rtl';
  // Divide out any active CSS scale transform (e.g., the 1.03x swipe lift settling on release) so coordinates stay in layout space.
  const scaleX = width > 0 && tileBox.width > 0 ? tileBox.width / width : 1;
  const box = (element: HTMLElement) => element.getBoundingClientRect();
  const valid = (rect: DOMRect) => rect.width > 0 || rect.height > 0;
  const visible = (element: HTMLElement) => {
    const style = getComputedStyle(element);
    return !element.hidden && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  };
  const glyph = body.querySelector<HTMLElement>('.sh-tile-glyph');
  const arc = tile.querySelector<HTMLElement>('.sh-state-arc');
  const title = body.querySelector<HTMLElement>('.sh-tile-title');
  const line = body.querySelector<HTMLElement>('.sh-tile-line');
  const text = (element: HTMLElement | null) => element && visible(element) ? inkText(element.textContent ?? '') : '';
  let min = width, max = 0, measured = false;
  for (const emblem of [glyph, arc]) {
    if (!emblem || !visible(emblem)) continue;
    const rect = box(emblem);
    if (valid(rect)) { min = Math.min(min, (rect.left - tileBox.left) / scaleX); max = Math.max(max, (rect.right - tileBox.left) / scaleX); measured = true; }
  }
  for (const element of [title, line]) {
    if (!element || !text(element)) continue;
    const inner = element.querySelector<HTMLElement>('.sh-tile-text-ink') ?? element;
    const label = box(element), rect = box(inner);
    const ink = valid(rect) ? rect : label;
    if (valid(ink)) {
      let left = (ink.left - tileBox.left) / scaleX, right = (ink.right - tileBox.left) / scaleX;
      if (valid(label)) { left = Math.max(left, (label.left - tileBox.left) / scaleX); right = Math.min(right, (label.right - tileBox.left) / scaleX); }
      min = Math.min(min, left); max = Math.max(max, right); measured = true;
    }
  }
  if (!measured) {
    const hasGlyph = Boolean((glyph && visible(glyph)) || (arc && visible(arc))), titleText = text(title), lineText = text(line);
    if (!hasGlyph && !titleText && !lineText) return undefined;
    const start = hasGlyph ? 54 : 12;
    const end = Math.min(width - 12, start + Math.max(titleText.length * 7.5, lineText.length * 6.5));
    const available = Math.max(0, width - track.trailing - start);
    min = hasGlyph ? 12 : start;
    max = Math.min(end, start + available);
    if (hasGlyph) max = Math.max(max, 36);
    if (rtl) { const oldMin = min; min = width - max; max = width - oldMin; }
  }
  let minX = clamp(min - 5, 0, width), maxX = clamp(max + 6, 0, width);
  const trackMin = rtl ? track.trailing : track.leading;
  const trackMax = rtl ? width - track.leading : width - track.trailing;
  return {
    minX: !rtl && minX - trackMin < 14 ? trackMin : minX,
    maxX: rtl && trackMax - maxX < 14 ? trackMax : maxX,
  };
}

/** Layout and content changes are measured here, never from a pointer frame. A changing subtitle during a drag is measured on release. */
export function useGrabberLayout(tile: HTMLElement | null, track: SwipeTrackInsets | undefined, content: string, dragging: boolean) {
  const [layout, setLayout] = useState({ width: 180, height: 72, dark: false, rtl: false, solid: false, zone: undefined as GrabberInkZone | undefined });
  const trackRef = useRef(track);
  trackRef.current = track;
  useLayoutEffect(() => {
    if (!tile || !track || dragging) return;
    const measure = () => {
      const rect = tile.getBoundingClientRect();
      // Prefer unscaled layout box dimensions (`offsetWidth`/`clientWidth`) so releasing from the 1.03x swipe lift cannot cache scaled bounds.
      const width = tile.offsetWidth || tile.clientWidth || rect.width || 180;
      const height = tile.offsetHeight || tile.clientHeight || rect.height || 72;
      const sheet = tile.closest<HTMLElement>('.sh-sheet'), appearance = sheet?.getAttribute('data-appearance');
      const dark = !sheet || appearance === 'dark' || (appearance !== 'light' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches));
      const solid = Boolean(window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches || window.matchMedia?.('(prefers-contrast: more)').matches);
      const rtl = getComputedStyle(tile).direction === 'rtl';
      const zone = measureGrabberInk(tile, width, trackRef.current ?? track);
      setLayout(previous => previous.width === width && previous.height === height && previous.dark === dark && previous.rtl === rtl && previous.solid === solid &&
        previous.zone?.minX === zone?.minX && previous.zone?.maxX === zone?.maxX ? previous : { width, height, dark, rtl, solid, zone });
    };
    measure();
    const cleanups: (() => void)[] = [];
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => { if (!tile.closest('[data-swiping]')) measure(); });
      observer.observe(tile);
      const body = tile.querySelector('.sh-tile-body') ?? tile;
      for (const element of body.querySelectorAll('.sh-tile-glyph, .sh-tile-title, .sh-tile-line')) observer.observe(element);
      cleanups.push(() => observer.disconnect());
    }
    const sheet = tile.closest<HTMLElement>('.sh-sheet');
    if (sheet && typeof MutationObserver !== 'undefined') {
      const sheetObserver = new MutationObserver(() => { if (!tile.closest('[data-swiping]')) measure(); });
      sheetObserver.observe(sheet, { attributes: true, attributeFilter: ['data-appearance'] });
      cleanups.push(() => sheetObserver.disconnect());
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const onMedia = () => { if (!tile.closest('[data-swiping]')) measure(); };
      for (const query of ['(prefers-color-scheme: dark)', '(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)']) {
        const media = window.matchMedia(query);
        if (media && typeof media.addEventListener === 'function') {
          media.addEventListener('change', onMedia);
          cleanups.push(() => media.removeEventListener('change', onMedia));
        }
      }
    }
    return () => { for (const cleanup of cleanups) cleanup(); };
  }, [tile, Boolean(track), track?.top, track?.bottom, track?.leading, track?.trailing, content, dragging]);
  return layout;
}

/** Selector of the parts a swipe never starts on: a press that starts on a tile's round button (or its chevron) is that button's (C5). The tile's own tap is not one: a drag cancels it (C4). */
const OWN_TOUCH = '.sh-tile-disc, .sh-dv-disc, .sh-dv-chev';

/**
 * The frame of a swiped tile (`build/design/tile-swipe.md`, section 7). In Use a horizontal drag of 6 pixels draws the band under the
 * pointer and sends one call on release; a vertical drag scrolls the preview and plans nothing; Escape drops the drag. In Edit it draws nothing of its own.
 * The children get the value to draw: the dragged one while dragging — unless the zero window's dwell has fired and the engine's
 * shown has snapped to the minimum, which the face draws (native parity) — else the live one.
 */
export function SwipeFrame({ spec, externalFrame, track, children }: { spec: SwipeSpec | undefined; externalFrame?: { value: number; source: 'follow' | 'hold' }; /** The tile's drawn track — the band and grabber's track, inset by whatever the tile reserves. The finger maps across it; undefined (a tile that draws no inset track) maps across the tile's full width. */ track?: SwipeTrackInsets; children: (shown: number | undefined, dragging: boolean) => ReactNode }) {
  const { mode } = useRender();
  const frame = useRef<HTMLDivElement>(null);
  const latest = useRef(spec);
  latest.current = spec;
  const latestTrack = useRef(track);
  latestTrack.current = track;
  const [drag, setDrag] = useState<{ value: number }>();
  const [ticks, setTicks] = useState(0);
  const active = mode === 'use' && Boolean(spec?.enabled) && spec?.current !== undefined;

  useEffect(() => {
    const element = frame.current;
    // A tile in a row that scrolls sideways attaches no pan (C3): the row scrolls, and the keys and the slider role stay.
    if (!element || !active || element.closest('[data-type="paged-row"], [data-type="status-rail"], [data-repeat-swipe], [data-repeat-strip]')) return;
    let start: { id: number; x: number; y: number; box: DOMRect; width: number; scale: number; rtl: boolean; track: SwipeTrackInsets | undefined } | undefined, began = false, last: number | undefined;
    const stop = () => {
      start = undefined; began = false; last = undefined;
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true); window.removeEventListener('keydown', escape, true);
    };
    const range = () => latest.current!.swipe.range;
    const detent = () => latest.current!.swipe.detent ?? defaultDetent(range());
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || start || !(event.target instanceof Element) || event.target.closest(OWN_TOUCH)) return;
      // The tile's box is taken at the press, before its lift scales it, and the drawn track with it: no drag frame reads layout.
      const box = element.getBoundingClientRect(), width = element.clientWidth || element.offsetWidth;
      start = { id: event.pointerId, x: event.clientX, y: event.clientY, box, width, scale: width ? box.width / width : 1,
        rtl: getComputedStyle(element).direction === 'rtl', track: latestTrack.current };
      began = false; last = undefined;
      // Registered before the preview's own pan (which listens on the stage root), so a horizontal drag can keep it from scrolling the page.
      window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', cancel, true); window.addEventListener('keydown', escape, true);
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      if (!began) {
        if (Math.hypot(dx, dy) < SWIPE_THRESHOLD) return;
        // More vertical than horizontal: the scroll's (C1). Nothing is planned.
        if (Math.abs(dx) <= Math.abs(dy)) { stop(); return; }
        began = true;
        if (latest.current?.current !== undefined && latest.current.begin?.(latest.current.current) === false) { stop(); return; }
        try { element.setPointerCapture(event.pointerId); } catch { /* the pointer ended */ }
      }
      event.stopImmediatePropagation(); event.preventDefault();
      const { box, width, scale, rtl, track } = start;
      // The finger is the band's edge, and the map runs across the drawn track the press captured — the track the band and grabber
      // draw in — so the track's visual ends are the range's ends (a tile with no drawn track maps across its full width).
      const value = valueAtX((event.clientX - box.left) / (scale || 1), width, range(), rtl, track);
      if (latest.current!.swipe.haptic !== 'none' && crossesDetent(last, value, range(), detent())) setTicks(count => count + 1);
      last = value;
      latest.current?.move?.(value);
      setDrag({ value });
    };
    const finish = (commit: boolean) => {
      const value = last, was = began;
      stop(); setDrag(undefined);
      if (!was) return;
      // The drag cancels the tile's tap (C4): the click that follows the release is swallowed once.
      const swallow = (event: Event) => { event.stopPropagation(); event.preventDefault(); };
      element.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => element.removeEventListener('click', swallow, true), 60);
      const now = latest.current!;
      if (commit && value !== undefined) { if (now.begin || releasePlans(now.current, value)) now.commit(value); }
      if (!commit) now.cancel?.();
    };
    const up = (event: PointerEvent) => { if (start && event.pointerId === start.id) finish(true); };
    const cancel = (event: PointerEvent) => { if (start && event.pointerId === start.id) finish(false); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape' && began) { event.stopPropagation(); finish(false); } };
    element.setAttribute('data-no-pan-x', '');
    element.addEventListener('pointerdown', down);
    return () => { element.removeAttribute('data-no-pan-x'); element.removeEventListener('pointerdown', down); stop(); };
  }, [active]);

  // The engine owns the face while the finger is down: a transient drag draws the value under the finger, but the zero
  // window's dwell, once fired, snaps the engine's shown to the minimum — native's displayedValue says the zero word at
  // that instant — so the engine's value draws the moment it falls below the finger's.
  const shown = drag && spec?.current !== undefined && spec.current < drag.value ? spec.current : drag?.value ?? externalFrame?.value ?? spec?.current;
  if (!spec) return <>{children(undefined, false)}</>;
  const name = shown === undefined ? undefined : bubbleText('state', shown, spec.swipe.format, spec.swipe.zeroWord, spec.swipe.range.min);
  const spoken = spec.current === undefined ? undefined : bubbleText('state', spec.current, spec.swipe.format, spec.swipe.zeroWord, spec.swipe.range.min);
  const detent = spec.swipe.detent ?? defaultDetent(spec.swipe.range);
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!active || event.target !== event.currentTarget || spec.current === undefined) return;
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const up = rtl ? ['ArrowLeft', 'ArrowUp'] : ['ArrowRight', 'ArrowUp'], down = rtl ? ['ArrowRight', 'ArrowDown'] : ['ArrowLeft', 'ArrowDown'];
    const direction = up.includes(event.key) ? 1 : down.includes(event.key) ? -1 : 0;
    if (!direction) return;
    event.preventDefault(); event.stopPropagation();
    const next = adjust(spec.current, direction, spec.swipe.range, detent);
    if (spec.step) spec.step(next);
    else if (releasePlans(spec.current, next)) spec.commit(next);
  };
  return <div ref={frame} className="sh-swipe" data-swiping={drag ? 'true' : undefined} data-swipe-ticks={ticks} data-testid="swipe-frame"
    {...(spec.enabled && spec.current !== undefined ? {
      'data-swipe-tile': '', role: 'slider', tabIndex: mode === 'use' ? 0 : -1, onKeyDown: key,
      'aria-label': spec.label, 'aria-orientation': 'horizontal' as const,
      'aria-valuemin': spec.swipe.range.min, 'aria-valuemax': spec.swipe.range.max, 'aria-valuenow': shown, 'aria-valuetext': drag && name !== undefined ? name : spoken,
    } : {})}>
    {children(shown, Boolean(drag))}
  </div>;
}
