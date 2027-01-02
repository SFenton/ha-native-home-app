import type { CarouselPresentation } from './carousel';

export interface CarouselGeometry { edgeInset: number; viewport: number; columns: number; rows: number; perPage: number; pageCount: number; itemWidth: number; pageWidth: number; stride: number; reserve: number; trailingPad: number; contentWidth: number; maxOffset: number; pageStops: number[]; snapStops: number[] }
export interface CarouselInput { width: number; gap: number; itemCount: number; regular: boolean; textStep?: number; presentation: CarouselPresentation }
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export function carouselLayout({ width, gap, itemCount, regular, textStep = 0, presentation }: CarouselInput): CarouselGeometry {
  const { sizing, snap, peek = 0 } = presentation;
  const rows = regular ? presentation.regularRows ?? presentation.rows ?? 1 : presentation.rows ?? 1;
  const edgeCandidate = presentation.buttons === 'regular-width' && regular && presentation.buttonPlacement === 'edges' && width >= 148;
  const cols = (usable: number) => sizing.type === 'page' ? 1 : sizing.type === 'count' ? clamp(Math.round((regular ? sizing.regular : sizing.compact) * (sizing.scaleByTextSize?.[textStep] ?? 1)), sizing.minimum ?? 1, regular ? sizing.regular : sizing.compact) : clamp(Math.floor((usable + gap) / (sizing.minItemWidth + gap)), 1, 12);
  const pages = (columns: number) => itemCount === 0 ? 0 : Math.ceil(itemCount / Math.max(1, columns * rows));
  const cols0 = cols(Math.max(1, width)), pages0 = pages(cols0);
  const edgeInset = edgeCandidate && pages0 > 1 ? 52 : 0, viewport = Math.max(1, width - 2 * edgeInset);
  const cols1 = cols(viewport), pages1 = pages(cols1);
  const reserve = peek > 0 && pages1 > 1 ? peek + gap : 0, usable = Math.max(1, viewport - reserve);
  const columns = cols(usable), perPage = Math.max(1, columns * rows), count = pages(columns);
  const itemWidth = Math.min(sizing.type === 'width' ? sizing.maxItemWidth : Infinity, Math.max(1, (usable - (columns - 1) * gap) / columns));
  const pageWidth = columns * itemWidth + (columns - 1) * gap, stride = pageWidth + gap;
  const totalCols = snap === 'item' ? itemCount : count * columns, trailingPad = snap === 'page' ? Math.max(0, viewport - pageWidth) : 0;
  const contentWidth = itemCount === 0 ? viewport : snap === 'page' ? Math.max(viewport, (count - 1) * stride + pageWidth + trailingPad) : Math.max(viewport, totalCols * (itemWidth + gap) - gap);
  const maxOffset = Math.max(0, contentWidth - viewport);
  const pageCount = maxOffset === 0 && itemCount > 0 ? 1 : count;
  const pageStops = maxOffset === 0 && itemCount > 0 ? [0] : Array.from({ length: pageCount }, (_, p) => Math.min(p * stride, maxOffset));
  const snapStops = snap === 'page' ? pageStops : maxOffset === 0 && itemCount > 0 ? [0] : Array.from({ length: itemCount }, (_, i) => Math.min(i * (itemWidth + gap), maxOffset));
  return { edgeInset, viewport, columns, rows, perPage, pageCount, itemWidth, pageWidth, stride, reserve, trailingPad, contentWidth, maxOffset, pageStops, snapStops };
}
export function carouselCurrentPage(offset: number, geometry: CarouselGeometry): number {
  const { pageStops, maxOffset, pageCount } = geometry;
  if (!pageCount) return 0;
  if (maxOffset > 0 && offset >= maxOffset - .5) return pageCount - 1;
  let best = 0;
  for (let index = 1; index < pageStops.length; index++) if (Math.abs(pageStops[index] - offset) < Math.abs(pageStops[best] - offset)) best = index;
  return best;
}
export function carouselSnapOffset(offset: number, stops: readonly number[]): number {
  return stops.reduce((best, stop) => Math.abs(stop - offset) < Math.abs(best - offset) ? stop : best, stops[0] ?? 0);
}
