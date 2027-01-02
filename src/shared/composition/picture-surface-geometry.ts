export type Point = [number, number];
export type Rect = [number, number, number, number];
export type Ring = Point[];
export interface Orientation { rotationDegrees: 0 | 90 | 180 | 270; flipHorizontal: boolean; flipVertical: boolean }
export interface Transform { width: number; height: number; aspect: number; orientation?: Orientation; scale: number; pan: Point }
export interface Zone { rect: Rect; frameId: string }
export const defaultOrientation: Orientation = { rotationDegrees: 0, flipHorizontal: false, flipVertical: false };
const rotate = ([x, y]: Point, r: number): Point => r === 90 ? [-y, x] : r === 180 ? [-x, -y] : r === 270 ? [y, -x] : [x, y];
const mirror = ([x, y]: Point, o: Orientation): Point => [o.flipHorizontal ? -x : x, o.flipVertical ? -y : y];
export function project(point: Point, t: Transform): Point {
  const o = t.orientation ?? defaultOrientation, r = o.rotationDegrees, rw = r === 0 || r === 180 ? t.aspect : 1, rh = r === 0 || r === 180 ? 1 : t.aspect;
  const s = Math.min(t.width / rw, t.height / rh) * t.scale, v = mirror(rotate([(point[0] - .5) * t.aspect * s, (point[1] - .5) * s], r), o);
  return [t.width / 2 + t.pan[0] + v[0], t.height / 2 + t.pan[1] + v[1]];
}
export function unproject(point: Point, t: Transform): Point {
  const o = t.orientation ?? defaultOrientation, r = o.rotationDegrees, rw = r === 0 || r === 180 ? t.aspect : 1, rh = r === 0 || r === 180 ? 1 : t.aspect;
  const s = Math.min(t.width / rw, t.height / rh) * t.scale, v = rotate(mirror([point[0] - t.width / 2 - t.pan[0], point[1] - t.height / 2 - t.pan[1]], o), (360 - r) % 360);
  return [v[0] / (t.aspect * s) + .5, v[1] / s + .5];
}
export const hatchMirror = (o: Orientation = defaultOrientation): boolean => o.flipHorizontal !== o.flipVertical;
export function pinAngle(angle: number, o: Orientation = defaultOrientation): number {
  const v = mirror(rotate([Math.cos(angle * Math.PI / 180), Math.sin(angle * Math.PI / 180)], o.rotationDegrees), o);
  return (Math.atan2(v[1], v[0]) * 180 / Math.PI + 360) % 360;
}
export function clampPan(pan: Point, t: Transform): Point {
  const r = t.orientation?.rotationDegrees ?? 0, rw = r === 0 || r === 180 ? t.aspect : 1, rh = r === 0 || r === 180 ? 1 : t.aspect;
  const s = Math.min(t.width / rw, t.height / rh) * t.scale, w = rw * s, h = rh * s;
  const x = Math.max(0, (w - Math.min(t.width, w) * .25) / 2), y = Math.max(0, (h - Math.min(t.height, h) * .25) / 2);
  return [Math.max(-x, Math.min(x, pan[0])), Math.max(-y, Math.min(y, pan[1]))];
}
export function zoomAt(t: Transform, scale: number, anchor: Point, min: number, max: number): Transform {
  const z = Math.max(min, Math.min(max, scale)), before = unproject(anchor, t), next = { ...t, scale: z }, after = project(before, next);
  next.pan = clampPan([t.pan[0] + anchor[0] - after[0], t.pan[1] + anchor[1] - after[1]], next);
  return next;
}
export function inRing(point: Point, ring: Ring): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len && Math.abs((point[0] - a[0]) * dy - (point[1] - a[1]) * dx) / len <= 1e-9 && point[0] >= Math.min(a[0], b[0]) - 1e-9 && point[0] <= Math.max(a[0], b[0]) + 1e-9 && point[1] >= Math.min(a[1], b[1]) - 1e-9 && point[1] <= Math.max(a[1], b[1]) + 1e-9) return true;
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export const inRegion = (point: Point, rings: Ring[]): boolean => rings.reduce((inside, ring) => inRing(point, ring) ? !inside : inside, false);
export const corners = (r: Rect): Point[] => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
export function handleHit(point: Point, rect: Rect, t: Transform): number {
  let index = -1, distance = 22;
  corners(rect).forEach((corner, i) => { const p = project(corner, t), d = Math.hypot(point[0] - p[0], point[1] - p[1]); if (d <= distance && (index < 0 || d < distance)) { index = i; distance = d; } });
  return index;
}
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const insideRect = (p: Point, r: Rect): boolean => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3];
export function commitRect(rect: Rect, editable: Rect = [0, 0, 1, 1], minimum: Point = [.02, .02]): Rect {
  const minW = Math.min(minimum[0], editable[2] - editable[0]), minH = Math.min(minimum[1], editable[3] - editable[1]);
  let x1 = clamp(Math.min(rect[0], rect[2]), editable[0], editable[2] - minW), y1 = clamp(Math.min(rect[1], rect[3]), editable[1], editable[3] - minH);
  let x2 = clamp(Math.max(rect[0], rect[2]), x1 + minW, editable[2]), y2 = clamp(Math.max(rect[1], rect[3]), y1 + minH, editable[3]);
  x1 = Math.max(editable[0], Math.ceil(x1 * 1e5 - 1e-8) / 1e5); y1 = Math.max(editable[1], Math.ceil(y1 * 1e5 - 1e-8) / 1e5);
  x2 = Math.min(editable[2], Math.floor(x2 * 1e5 + 1e-8) / 1e5); y2 = Math.min(editable[3], Math.floor(y2 * 1e5 + 1e-8) / 1e5);
  if (x2 - x1 < minW - 1e-12) { if (x1 - 1e-5 >= editable[0]) x1 -= 1e-5; else x2 += 1e-5; }
  if (y2 - y1 < minH - 1e-12) { if (y1 - 1e-5 >= editable[1]) y1 -= 1e-5; else y2 += 1e-5; }
  return [x1, y1, x2, y2].map(value => Number(value.toFixed(5))) as Rect;
}
export function moveRect(rect: Rect, delta: Point, editable: Rect = [0, 0, 1, 1]): Rect {
  const w = rect[2] - rect[0], h = rect[3] - rect[1], x = clamp(rect[0] + delta[0], editable[0], editable[2] - w), y = clamp(rect[1] + delta[1], editable[1], editable[3] - h);
  return [x, y, x + w, y + h];
}
export function resizeRect(rect: Rect, corner: number, point: Point, editable: Rect = [0, 0, 1, 1], minimum: Point = [.02, .02]): Rect {
  const r = [...rect] as Rect;
  if (corner === 0 || corner === 3) r[0] = clamp(point[0], editable[0], r[2] - minimum[0]); else r[2] = clamp(point[0], r[0] + minimum[0], editable[2]);
  if (corner < 2) r[1] = clamp(point[1], editable[1], r[3] - minimum[1]); else r[3] = clamp(point[1], r[1] + minimum[1], editable[3]);
  return r;
}
export function nudge(rect: Rect, direction: Point, t: Transform, minimum: Point = [.02, .02], editable: Rect = [0, 0, 1, 1]): Rect {
  const o = t.orientation ?? defaultOrientation, v = rotate(mirror(direction, o), (360 - o.rotationDegrees) % 360);
  const sx = Math.max(.02, minimum[0] / 2), sy = Math.max(.02, minimum[1] / 2);
  return moveRect(rect, [v[0] * sx, v[1] * sy], editable);
}
/** The content edge that moves in a screen direction, after undoing flips then rotation. */
export function resizeScreen(rect: Rect, direction: Point, t: Transform, minimum: Point = [.02, .02], editable: Rect = [0, 0, 1, 1]): Rect {
  const o=t.orientation??defaultOrientation, v=rotate(mirror(direction,o),(360-o.rotationDegrees)%360);
  const sx=Math.max(.02,minimum[0]/2), sy=Math.max(.02,minimum[1]/2);
  if(v[0]) return resizeRect(rect,v[0]>0?1:0,[v[0]>0?rect[2]+sx:rect[0]-sx,rect[1]],editable,minimum);
  return resizeRect(rect,v[1]>0?2:0,[rect[0],v[1]>0?rect[3]+sy:rect[1]-sy],editable,minimum);
}
export function liveZones(value: unknown, frame?: string): Zone[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Zone => Boolean(item && typeof item === 'object' && Array.isArray(item.rect) && item.rect.length === 4 && item.rect.every(Number.isFinite) && item.rect[0] < item.rect[2] && item.rect[1] < item.rect[3] && typeof item.frameId === 'string' && (frame === undefined || item.frameId === frame)));
}
const point = (value: unknown): value is Point => Array.isArray(value) && value.length === 2 && value.every(item => typeof item === 'number' && Number.isFinite(item));
export function surfaceRecords(value: unknown, kind: 'regions' | 'paths' | 'pins'): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>(), result: Record<string, unknown>[] = [];
  let points = 0;
  for (const entry of value) {
    if (result.length >= (kind === 'regions' ? 128 : kind === 'paths' ? 32 : 64)) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>, id = item.id;
    if (kind !== 'paths' && typeof id !== 'string' || typeof id === 'string' && ids.has(id)) continue;
    let count = 0;
    if (kind === 'regions') {
      if (!Array.isArray(item.polygons)) continue;
      const rings = item.polygons.slice(0, 64).filter(ring => Array.isArray(ring) && ring.length >= 3 && ring.every(point));
      if (!rings.length) continue;
      count = rings.reduce((n, ring) => n + ring.length, 0);
      if (points + count > 8192) continue;
      if (rings !== item.polygons) { result.push({ ...item, polygons: rings }); if (typeof id === 'string') ids.add(id); points += count; continue; }
    } else if (kind === 'paths') {
      if (!Array.isArray(item.points) || item.points.length < 2 || !item.points.every(point)) continue;
      count = item.points.length; if (points + count > 8192) continue;
    } else if (!point(item.at)) continue;
    if (typeof id === 'string') ids.add(id);
    points += count; result.push(item);
  }
  return result;
}
