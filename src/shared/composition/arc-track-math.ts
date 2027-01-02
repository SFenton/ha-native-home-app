/**
 * Where the parts of an `arc-track` (`sh.arc-track@1`) stand: a quadratic curve in a box, an optional horizon line, and a marker that moves along the curve
 * with progress. It is the app's daylight arc made generic (`UKWeatherSunArcView`, `apple/Sources/HassUI/UIKitPort/Features/Home/UKWeatherViews.swift:536-590`,
 * read 2026-11-16): a 100 by 48 box capped at 200 points wide, a dashed curve from (8, 40) via (50, 4) to (92, 40), a horizon from (4, 40) to (96, 40), a marker of
 * 10 points. The shared evaluation corpus (`contract/corpus/evaluation/arc-track-*.json`) pins this module with the native test numbers
 * (`apple/Tests/HassCoreTests/WeatherPresentationTests.swift:148-153`, `sunArcMarker`).
 *
 * - The arc is as wide as the room allows up to `maxWidth`, and as tall as the box's shape gives (`min(width, 200) * 48 / 100`, `:547`). Positions scale with
 *   the width; line widths, dashes and the marker's size do not (they are points, `:566-580`).
 * - Progress is a share of the curve from 0 to 1 (`unit`) or 0 to 100 (`percent`); outside it is held at the nearest end (`clampPercent`,
 *   `WeatherPresentation.swift:10`), and one that is not a number hides the marker (`if let percent`, `:576`).
 * - The marker stands on the curve at parameter t: `B(t) = (1-t)^2 from + 2t(1-t) control + t^2 to`. For the app's curve that is `x = 8 + 84t`,
 *   `y = 40 - 72 t (1-t)` (`sunArcMarker`, `WeatherPresentation.swift:267-270`).
 * - Progress runs from the curve's `from` end to its `to` end, the reading direction: a right-to-left layout mirrors it, unless the document says `mirrors: false`
 *   (the sun's east to west is a reading of progress, not a fixed place).
 */

/** How progress is read: a share of 0 to 1, or of 0 to 100. */
export type ArcScale = 'unit' | 'percent';
/** A point in the box, `[x, y]`. */
export type ArcPoint = [number, number];
/** What an arc needs to place its parts. */
export interface ArcInput {
  /** The curve's end, control and end points, in the box's own units. */
  curve: { from: ArcPoint; control: ArcPoint; to: ArcPoint };
  /** The box's width and height in its own units: it sets the shape. */
  box: [number, number];
  /** The most the arc is wide, in points. Absent: the room it has. */
  maxWidth?: number;
  /** The horizon line's ends, in the box's own units. */
  horizon?: { from: ArcPoint; to: ArcPoint };
  /** The width the arc has to fill, in points. */
  width: number;
  /** Progress along the curve; not known when `null` or missing. */
  progress?: number | null;
  scale?: ArcScale;
  /** Mirrors the positions for a right-to-left layout. Absent: it does. */
  mirrors?: boolean;
  rtl?: boolean;
}
/** The parts of an arc in points from its top left. A part that is not drawn is `null`. */
export interface ArcLayout {
  width: number; height: number;
  curve: { from: ArcPoint; control: ArcPoint; to: ArcPoint };
  horizon: { from: ArcPoint; to: ArcPoint } | null;
  /** The marker's centre and its parameter on the curve, from 0 to 1. */
  marker: { x: number; y: number; t: number } | null;
}

const round4 = (value: number) => Math.round(value * 10000) / 10000 + 0;
const round6 = (value: number) => Math.round(value * 1e6) / 1e6 + 0;

/** Progress as a parameter on the curve, 0 to 1, or `null` when it is not a number. */
export function arcProgress(value: number | null | undefined, scale: ArcScale = 'unit'): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const share = scale === 'unit' ? value : value / 100;
  return Math.min(1, Math.max(0, share));
}

/** The point at parameter `t` of a quadratic curve. */
export function curvePoint(curve: ArcInput['curve'], t: number): ArcPoint {
  const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
  return [a * curve.from[0] + b * curve.control[0] + c * curve.to[0], a * curve.from[1] + b * curve.control[1] + c * curve.to[1]];
}

/** Places the curve, the horizon and the marker of an arc. */
export function layoutArc(input: ArcInput): ArcLayout {
  const { box, curve } = input;
  const drawWidth = Math.min(input.width, input.maxWidth ?? Infinity);
  const scale = drawWidth / box[0];
  const mirrored = (input.mirrors ?? true) && Boolean(input.rtl);
  const place = ([x, y]: ArcPoint): ArcPoint => [round4((mirrored ? box[0] - x : x) * scale), round4(y * scale)];
  const t = arcProgress(input.progress, input.scale);
  let marker: ArcLayout['marker'] = null;
  if (t !== null) {
    const [x, y] = place(curvePoint(curve, t));
    marker = { x, y, t: round6(t) };
  }

  return {
    width: round4(drawWidth), height: round4(box[1] * scale),
    curve: { from: place(curve.from), control: place(curve.control), to: place(curve.to) },
    horizon: input.horizon ? { from: place(input.horizon.from), to: place(input.horizon.to) } : null,
    marker,
  };
}

export interface WaveformInput { box: [number, number]; horizon: number; up?: string | null; down?: string | null; now: number; periodMinutes?: number }
const mod = (value: number, period: number) => ((value % period) + period) % period;
const timestamp = (value?: string | null) => { if (!value) return null; const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed / 1000 : null; };
export function waveform(input: WaveformInput): { points: [number, number][]; marker: { x: number; y: number } | null; day: number; phase: number | null } {
  const period = (input.periodMinutes ?? 1440) * 60, up = timestamp(input.up), down = timestamp(input.down), duration = up !== null && down !== null ? mod(down - up, period) : 0;
  const day = duration > 0 && duration < period ? Math.min(.98, Math.max(.02, duration / period)) : .5, night = 1 - day;
  const phase = up !== null && down !== null && duration > 0 && duration < period ? (() => { const t = mod(input.now - up, period); return t <= duration ? t / duration : 1 + (t - duration) / (period - duration); })() : null;
  const h = input.horizon, pad = .1 * input.box[1], upper = Math.max(0, Math.min(h, h - pad)), lower = Math.max(0, Math.min(input.box[1] - h, input.box[1] - h - pad));
  const slope = Math.min(upper / day, lower / night), a = slope * day, b = slope * night;
  const at = (phase: number): [number, number] => phase <= 1 ? [night / 2 + phase * day, h - a * Math.sin(Math.PI * phase)] : phase <= 1.5 ? [night / 2 + day + (phase - 1) * night, h + b * Math.sin(Math.PI * (phase - 1))] : [(phase - 1.5) * night, h + b * Math.sin(Math.PI * (phase - 1))];
  const pointAtX = (x: number): [number, number] => {
    if (x < night / 2) return [x, h + b * Math.sin(Math.PI * (1.5 + x / night))];
    if (x <= night / 2 + day) return [x, h - a * Math.sin(Math.PI * (x - night / 2) / day)];
    return [x, h + b * Math.sin(Math.PI * (x - night / 2 - day) / night)];
  };
  const points = Array.from({ length: 64 }, (_, index) => pointAtX(index / 63));
  return { points, marker: phase === null ? null : (() => { const [x, y] = at(phase); return { x, y }; })(), day, phase };
}
