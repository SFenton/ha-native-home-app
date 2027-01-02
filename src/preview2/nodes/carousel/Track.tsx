import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { carouselCurrentPage, carouselLayout, carouselSnapOffset, type CarouselGeometry } from '../../../shared/composition/carousel-layout';
import type { CarouselPresentation } from '../../../shared/composition/carousel';
import { useElementWidth } from '../../useElementWidth';
import { useRender } from '../../render-context';
import { textStepOf } from '../../flow-records';
import './carousel.css';

export interface CarouselTrackProps {
  presentation: CarouselPresentation; gap: number; label?: string; children: ReactNode[]; ids?: readonly string[];
  decorative?: boolean; minHeight?: number; selected?: string; staticPages?: boolean;
}
const direction = (el: HTMLElement | null) => el && (getComputedStyle(el).direction === 'rtl' || el.closest('[dir="rtl"]')) ? -1 : 1;
const scale = (el: HTMLElement) => el.offsetWidth > 0 ? el.getBoundingClientRect().width / el.offsetWidth || 1 : 1;
const offset = (el: HTMLElement, child: HTMLElement, geometry: CarouselGeometry, index: number) => {
  if (index === 0) return 0;
  const rect = el.getBoundingClientRect(), item = child.getBoundingClientRect();
  if (rect.width > 0 && item.width > 0 && item.left !== rect.left) return (item.left - rect.left) * direction(el) / scale(el) + el.scrollLeft * direction(el);
  if (child.offsetLeft > 0) return child.offsetLeft - el.offsetLeft;
  return geometry.snapStops[index] ?? geometry.pageStops[index] ?? 0;
};
const naturalHeight = (element: HTMLElement): number => {
  const node = element.querySelector<HTMLElement>('.sh-node');
  const measured = node?.firstElementChild as HTMLElement | null ?? element.firstElementChild as HTMLElement | null ?? element;
  return measured.getBoundingClientRect().height || measured.offsetHeight;
};
export function CarouselTrack({ presentation, gap, label, children, ids, decorative, minHeight = 0, selected, staticPages }: CarouselTrackProps) {
  const context = useRender(), host = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null), measurement = useRef<HTMLDivElement>(null);
  const width = useElementWidth(host), regular = context.fold?.regular ?? width >= 600;
  const geometry = carouselLayout({ width, gap, itemCount: children.length, regular, textStep: textStepOf(context.textScale), presentation });
  const { pageCount, pageStops, snapStops, columns, rows, perPage, itemWidth, viewport, edgeInset } = geometry;
  const [page, setPage] = useState(0), anchor = useRef<string | undefined>(undefined), previousIds = useRef<readonly string[]>([]), pageRef = useRef(0), drag = useRef(0), active = Math.min(page, Math.max(0, pageCount - 1));
  pageRef.current = active;
  const wasDecorative = useRef(decorative);
  useEffect(() => {
    if (wasDecorative.current && !decorative) { anchor.current = undefined; setPage(0); if (track.current) track.current.scrollLeft = 0; }
    wasDecorative.current = decorative;
  }, [decorative]);
  const [height, setHeight] = useState(0);
  const pageMode = presentation.snap === 'page', current = pageMode ? pageStops : snapStops;
  const virtual = !staticPages && children.length > 100;
  const start = virtual ? Math.max(0, (active - 1) * perPage) : 0;
  const end = virtual ? Math.min(children.length, (active + 2) * perPage) : children.length;
  const mounted = children.slice(start, end);
  const measuredItems = virtual ? children.slice(0, 100).flatMap((child, index) => index >= start && index < end ? [] : [{ child, index }]) : [];
  const lastColumns = children.length ? Math.min(columns, (children.length - 1) % perPage + 1) : 0;
  const missingColumns = children.length ? columns - lastColumns : 0;
  const paddingStart = virtual ? pageMode ? start / perPage * geometry.stride : start * (itemWidth + gap) : 0;
  const paddingEnd = pageMode
    ? (virtual ? Math.max(0, pageCount - Math.ceil(end / perPage)) * geometry.stride : 0) + missingColumns * (itemWidth + gap) + geometry.trailingPad
    : virtual ? (children.length - end) * (itemWidth + gap) : 0;
  const stops = (el: HTMLElement) => {
    const items = Array.from(el.children) as HTMLElement[];
    return current.map((fallback, index) => {
      const at = pageMode ? index * perPage : index, child = items[at - start];
      return child ? offset(el, child, geometry, index) : fallback;
    });
  };
  const scrollPage = (at: number, smooth = true) => {
    const target = Math.max(0, Math.min(pageCount - 1, at)), el = track.current;
    if (!el) return;
    const position = pageMode ? stops(el)[target] ?? pageStops[target] ?? 0 : stops(el)[target * perPage] ?? pageStops[target] ?? 0;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof el.scrollTo === 'function') el.scrollTo({ left: position * direction(el), behavior: smooth && !reduced ? 'smooth' : 'auto' }); else el.scrollLeft = position * direction(el);
  };
  const go = (at: number) => {
    const target = Math.max(0, Math.min(pageCount - 1, at));
    scrollPage(target);
    anchor.current = ids?.[target * perPage]; setPage(target);
  };
  const scroll = () => {
    const el = track.current;
    if (!el) return;
    const position = el.scrollLeft * direction(el), measured = stops(el);
    const next = pageMode ? carouselCurrentPage(position, { ...geometry, pageStops: measured }) : carouselCurrentPage(position, { ...geometry, pageStops: pageStops.map((_, i) => measured[i * perPage] ?? pageStops[i]) });
    anchor.current = ids?.[next * perPage]; setPage(next);
  };
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => {
      const cells = Array.from(el.children) as HTMLElement[];
      const hidden = Array.from(measurement.current?.children ?? []) as HTMLElement[];
      const heights = [...cells, ...hidden].slice(0, 100).map(child => naturalHeight(child) / scale(el));
      if (heights.length) setHeight(old => Math.max(minHeight, ...heights, virtual ? old : 0));
      else setHeight(0);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      const observe = (child: Element) => {
        observer.observe(child);
        const node = child.querySelector<HTMLElement>('.sh-node');
        const inner = node?.firstElementChild ?? child.firstElementChild;
        if (inner && inner !== child) observer.observe(inner);
      };
      Array.from(el.children).forEach(observe);
      Array.from(measurement.current?.children ?? []).forEach(observe);
      const mutation = typeof MutationObserver !== 'undefined' ? new MutationObserver(measure) : undefined;
      mutation?.observe(el, { subtree: true, childList: true, characterData: true });
      measurement.current?.querySelectorAll('[data-sel]').forEach(node => node.removeAttribute('data-sel'));
      return () => { observer.disconnect(); mutation?.disconnect(); };
    }
  }, [children.length, start, end, width, context.textScale, minHeight, staticPages, virtual]);
  useEffect(() => {
    const nextIds = ids ?? [], oldIds = previousIds.current;
    previousIds.current = nextIds;
    if (!nextIds.length) { anchor.current = undefined; setPage(0); return; }
    const retained = anchor.current ?? oldIds[pageRef.current * perPage];
    const found = retained ? nextIds.indexOf(retained) : -1;
    let target = found >= 0 ? Math.floor(found / perPage) : Math.min(pageRef.current, Math.max(0, pageCount - 1));
    if (found < 0 && staticPages && oldIds.length) {
      const prior = oldIds.slice(0, pageRef.current * perPage).reverse().find(id => nextIds.includes(id));
      if (prior) target = Math.floor(nextIds.indexOf(prior) / perPage);
    }
    anchor.current = nextIds[target * perPage];
    setPage(target);
    if (oldIds.length) scrollPage(target, false);
  }, [ids?.join('|'), perPage, pageCount, geometry.stride, geometry.maxOffset]);
  useEffect(() => {
    if (context.mode !== 'edit' || !selected || !track.current) return;
    const index = Array.from(track.current.children).findIndex(child => child.querySelector(`[data-sel="node:${selected}"]`));
    if (index >= 0) go(Math.floor(index / perPage));
  }, [selected, context.mode]);
  const buttons = presentation.buttons === 'regular-width' && regular && pageCount > 1 && width >= 148;
  const edges = presentation.buttonPlacement === 'edges' && buttons;
  const button = (next: boolean) => <button type="button" className="sh-carousel-button" data-direction={next ? 'next' : 'previous'} tabIndex={decorative ? -1 : undefined} aria-label={next ? presentation.nextLabel ?? 'Next page' : presentation.previousLabel ?? 'Previous page'} disabled={next ? active === pageCount - 1 : active === 0} onClick={event => { event.stopPropagation(); go(active + (next ? 1 : -1)); }}>{next ? <ChevronRight size={18} aria-hidden="true"/> : <ChevronLeft size={18} aria-hidden="true"/>}</button>;
  const marks = presentation.indicator && presentation.indicator !== 'none' && pageCount > 1;
  const overflow = presentation.indicator === 'dots' ? pageCount > 10 : pageCount * 30 > width;
  const indicator = marks && <div className="sh-carousel-indicator" data-testid="repeat-dots" data-pill={presentation.indicator === 'pill-dots' ? '' : undefined} role="slider" aria-label={presentation.label ?? label ?? 'Carousel'} aria-valuemin={1} aria-valuemax={pageCount} aria-valuenow={active + 1} aria-valuetext={`Page ${active + 1} of ${pageCount}`} tabIndex={decorative ? -1 : 0} onClick={event => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); go(active + (event.clientX >= rect.left + rect.width / 2 ? 1 : -1)); }} onKeyDown={key}>
    {overflow ? `${active + 1} of ${pageCount}` : Array.from({ length: pageCount }, (_, index) => <button type="button" key={index} tabIndex={-1} aria-label={`Page ${index + 1}`} aria-current={index === active ? 'page' : undefined} data-current={index === active ? '' : undefined} onClick={event => { event.stopPropagation(); go(index); }}><i/></button>)}
  </div>;
  function key(event: React.KeyboardEvent) {
    if ((event.target as HTMLElement).matches('input, textarea, select') || (event.target as HTMLElement).closest('[role="slider"]') !== event.currentTarget && (event.target as HTMLElement).closest('[role="slider"]')) return;
    const rtl = direction(track.current) === -1;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? pageCount - 1 : event.key === 'ArrowLeft' ? active + (rtl ? 1 : -1) : event.key === 'ArrowRight' ? active + (rtl ? -1 : 1) : undefined;
    if (target === undefined) return; event.preventDefault(); event.stopPropagation(); go(target);
  }
  const style = { '--carousel-gap': `${gap}px`, '--carousel-item': `${itemWidth}px`, '--carousel-edge': `${edgeInset}px`, '--carousel-viewport': `${viewport}px`, '--carousel-height': `${children.length ? height || minHeight : 0}px` } as CSSProperties;
  return <div className="sh-carousel" ref={host} style={style} data-edges={edges ? '' : undefined} data-edge-buttons={edges ? '' : undefined} data-regular={regular ? '' : undefined} role="region" aria-roledescription="carousel" aria-label={presentation.label ?? label} aria-hidden={decorative || undefined}>
    <div className="sh-carousel-track" ref={track} data-carousel-track="" data-repeat-scroll="" data-testid="repeat-track" data-per={perPage} tabIndex={decorative ? -1 : 0} onKeyDown={key} onScroll={scroll} onPointerDown={() => { drag.current = active; }} onPointerUp={() => { const el = track.current; if (!el) return; const pos = el.scrollLeft * direction(el); const target = carouselSnapOffset(pos, stops(el)); if (typeof el.scrollTo === 'function') el.scrollTo({ left: target * direction(el), behavior: 'auto' }); }} style={{ gridAutoColumns: `${itemWidth}px`, gridTemplateRows: `repeat(${rows}, auto)`, scrollSnapType: `x ${pageMode ? 'mandatory' : 'proximity'}`, paddingInlineStart: paddingStart, paddingInlineEnd: paddingEnd }}>
      {mounted.map((child, local) => { const index = start + local; return <div key={ids?.[index] ?? index} className="sh-carousel-cell" data-page={Math.floor(index / perPage)} data-current={Math.floor(index / perPage) === active ? '' : undefined} data-snap={pageMode ? index % perPage === 0 ? '' : undefined : ''} style={{ gridColumn: Math.floor((index - start) / perPage) * columns + index % columns + 1, gridRow: Math.floor(index % perPage / columns) + 1 }} role="group" aria-roledescription="slide" aria-label={`Page ${Math.floor(index / perPage) + 1} of ${pageCount}`} inert={context.mode === 'use' && !decorative && Math.floor(index / perPage) !== active ? true : undefined}>{child}</div>; })}
    </div>
    {virtual && <div ref={measurement} className="sh-carousel-measure" aria-hidden="true" inert style={{ width: viewport, gridTemplateColumns: `repeat(${columns}, ${itemWidth}px)`, gap }}>{measuredItems.map(({ child, index }) => <div key={ids?.[index] ?? index} data-carousel-measure={index}>{child}</div>)}</div>}
    {edges && <>{button(false)}{button(true)}</>}
    {(indicator || (buttons && !edges)) && <div className="sh-carousel-footer" data-carousel-chrome="">{!edges && buttons && button(false)}{indicator}{!edges && buttons && button(true)}</div>}
  </div>;
}
