import { defaultDetent, type TileSwipe } from '../shared/composition/tile-swipe';
import { quantize } from '../shared/composition/continuous-follow';

/**
 * The maths of a tile swipe, pure so the drag and its tests share one answer (`build/design/tile-swipe.md`, sections 1 and 2). The mapping is absolute: the
 * band's edge is where the finger is. Nothing here touches the DOM.
 */
export type SwipeRange = TileSwipe['range'];

/** A pointer drag of this many screen pixels, more horizontal than vertical, begins the swipe (React's threshold, `LightBrightnessCard.tsx:11-14`). */
export const SWIPE_THRESHOLD = 6;

const EPS = 1e-9;
/** `value` pulled onto the range's step grid and into the range. */
export const snap = quantize;
/** The share of the range `value` is, 0 to 1: the band's width. */
export const fraction = (value: number, range: SwipeRange) => Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)));
/** The value under a finger `x` points from the tile's leading edge, across `width`: clamped, then snapped. Right to left mirrors it, so the minimum stays on the leading edge. */
export function valueAtX(x: number, width: number, range: SwipeRange, rtl = false): number {
  if (!(width > 0)) return range.min;
  const share = Math.min(1, Math.max(0, x / width));
  return snap(range.min + (rtl ? 1 - share : share) * (range.max - range.min), range);
}
/** The index of the detent line at or below `value`: lines sit at min + k * detent. */
const lineOf = (value: number, range: SwipeRange, detent: number) => Math.floor((value - range.min) / detent + EPS);
/** Whether moving from `from` to `to` crosses a detent line (the ends included), in either direction. Never on the first sample (`from` undefined). */
export function crossesDetent(from: number | undefined, to: number, range: SwipeRange, detent = defaultDetent(range)): boolean {
  if (from === undefined || from === to) return false;
  // Arriving at either end ticks, as passing a line does.
  return to === range.min || to === range.max || lineOf(from, range, detent) !== lineOf(to, range, detent);
}
/** The value one VoiceOver step (or an arrow key) away: `direction` is 1 or -1, clamped and snapped to the range. */
export const adjust = (value: number, direction: 1 | -1, range: SwipeRange, detent = defaultDetent(range)) => snap(value + direction * detent, range);
/** A release plans a call only when it lands on a value other than the one the tile shows. */
export const releasePlans = (shown: number | undefined, released: number) => shown === undefined || Math.abs(shown - released) > EPS;

/** A number as text: whole numbers have no fraction and a decimal has no trailing zeros ("0.5", "72"). */
export const numberText = (value: number) => String(Number(value.toFixed(6)));
/** The value's words: `format` with `{value}` replaced by the number, else the bare number. */
export const formatSwipe = (format: string | undefined, value: number) => (format ?? '{value}').replace(/\{value\}/g, numberText(value));
/** What the tile's line and spoken value say: an authored zero word at the minimum, else the format. */
export function bubbleText(kind: 'state', value: number, format: string | undefined, zeroWord?: string, minimum = 0): string {
  if (value <= minimum && zeroWord !== undefined) return zeroWord;
  return formatSwipe(format, value);
}
