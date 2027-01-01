import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { RepeatProps } from '../../../shared/composition/schema';
import { collectionColumns } from './grid';
import { useElementWidth } from '../../useElementWidth';

export function CollectionStrip({ children, props }: { children: ReactNode[]; props: RepeatProps }) {
  const ref = useRef<HTMLDivElement>(null), width = useElementWidth(ref), [page, setPage] = useState(0), carousel = props.carousel!;
  const regular = width >= 600, rows = (regular ? carousel.regularRows ?? carousel.rows : carousel.rows) ?? 1, gap = 8;
  const available = Math.max(0, width - (carousel.peek ?? 0)), reserve = carousel.peek ?? (regular ? 32 : 0);
  // A wide simulated frame can be scaled to fit an iPad viewport. It must not admit an extra column from the unscaled model.
  const viewport = typeof window === 'undefined' ? width : window.innerWidth;
  const fitting = regular && viewport >= 768 && viewport < 1200 ? Math.min(width, viewport) : width;
  const columns = collectionColumns(Math.max(0, fitting - reserve), carousel.minItemWidth, 1, 8, gap), per = columns * rows, pages = Math.max(1, Math.ceil(children.length / per));
  const go = (next: number) => { const at = Math.max(0, Math.min(pages - 1, next)); setPage(at); if (ref.current) ref.current.scrollTo({ left: at * ref.current.clientWidth, behavior: 'auto' }); };
  const itemWidth = Math.min(carousel.maxItemWidth, (available - (columns - 1) * gap) / columns);
  const start = children.length > 60 ? Math.max(0, (page - 1) * per) : 0, end = Math.min(children.length, (page + 2) * per);
  const visible = children.length > 60 ? children.slice(start, end) : children;
  return <div className="sh-repeat-strip" data-repeat-strip="" aria-label={carousel.label ?? 'Collection'}><div className="sh-repeat-strip-track" ref={ref} tabIndex={0} role="group" data-per={per} onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); go(event.key === 'Home' ? 0 : event.key === 'End' ? pages - 1 : page + (event.key === 'ArrowLeft' ? -1 : 1)); } }} onScroll={event => { if (event.currentTarget.clientWidth) setPage(Math.min(pages - 1, Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))); }} style={{ gridAutoColumns: itemWidth || carousel.minItemWidth, gridTemplateRows: `repeat(${rows}, minmax(var(--repeat-carousel-height, 120px), auto))`, gap, scrollSnapType: `x ${carousel.snap === 'page' ? 'mandatory' : 'proximity'}`, paddingInlineStart: children.length > 60 ? Math.ceil(start / rows) * ((itemWidth || carousel.minItemWidth) + gap) : 0, paddingInlineEnd: children.length > 60 ? Math.ceil((children.length - end) / rows) * ((itemWidth || carousel.minItemWidth) + gap) : 0 }}>
    {visible.map((child, index) => <div key={start + index} data-current={start + index >= page * per && start + index < (page + 1) * per ? '' : undefined}>{child}</div>)}
  </div>{carousel.indicator && carousel.indicator !== 'none' && <div className="sh-repeat-indicator" data-pill={carousel.indicator === 'pill-dots' ? '' : undefined}>{Array.from({ length: pages }, (_, at) => <button type="button" key={at} aria-label={`Page ${at + 1}`} aria-current={at === page ? 'page' : undefined} onClick={() => go(at)}><i/></button>)}</div>}
  {regular && carousel.buttons === 'regular-width' && <div className="sh-repeat-strip-buttons"><button type="button" aria-label={carousel.previousLabel ?? 'Previous page'} disabled={page === 0} onClick={() => go(page - 1)}><ChevronLeft size={18}/></button><button type="button" aria-label={carousel.nextLabel ?? 'Next page'} disabled={page === pages - 1} onClick={() => go(page + 1)}><ChevronRight size={18}/></button></div>}</div>;
}
