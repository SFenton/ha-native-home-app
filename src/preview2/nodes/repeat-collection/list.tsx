import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
export const VIRTUALIZE_THRESHOLD = 60;
export function CollectionList({ children, grid = false, grouped = false, count = children.length }: { children: ReactNode[]; grid?: boolean; grouped?: boolean; count?: number }) {
  const holder = useRef<HTMLDivElement>(null), [scroll, setScroll] = useState<HTMLElement | null>(null), [margin, setMargin] = useState(0), [pinned, setPinned] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const element = holder.current, parent = element?.closest<HTMLElement>('.sh-scroll') ?? null;
    setScroll(parent);
    if (!parent || !element) return;
    const measure = () => { let offset = 0, node: HTMLElement | null = element; while (node && node !== parent) { offset += node.offsetTop; node = node.offsetParent as HTMLElement | null; } setMargin(offset); };
    measure(); const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure); observer?.observe(parent); observer?.observe(element); return () => observer?.disconnect();
  }, []);
  const virtual = useVirtualizer({ count: children.length, getScrollElement: () => scroll, estimateSize: () => 64, overscan: 6, scrollMargin: margin, measureElement: element => element instanceof HTMLElement ? element.offsetHeight : element.getBoundingClientRect().height, enabled: count > VIRTUALIZE_THRESHOLD, rangeExtractor: range => { const focused = holder.current?.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>('[data-index]') : null; const open = holder.current?.querySelector('[data-repeat-swipe][data-open]')?.closest<HTMLElement>('[data-index]'); return [...new Set([...defaultRangeExtractor(range), ...(pinned === undefined ? [] : [pinned]), ...[focused, open].flatMap(item => { const at = item?.getAttribute('data-index'); return at === null || at === undefined ? [] : [Number(at)]; })])].sort((a, b) => a - b); } });
  const pin = (target: EventTarget | null) => { const at = target instanceof Element ? target.closest('[data-index]')?.getAttribute('data-index') : undefined; setPinned(at === undefined || at === null ? undefined : Number(at)); };
  if (count <= VIRTUALIZE_THRESHOLD || !scroll) return <div ref={holder} className={grid ? 'sh-repeat-grid sh-repeat-grid-rows' : 'sh-repeat-list'} data-grouped={grouped ? '' : undefined}>{children}</div>;
  return <div ref={holder} className={grid ? 'sh-repeat-grid sh-repeat-grid-rows' : 'sh-repeat-list'} data-grouped={grouped ? '' : undefined} onFocusCapture={event => pin(event.target)} onPointerUpCapture={event => pin(event.target)} style={{ height: virtual.getTotalSize(), position: 'relative', display: 'block' }}>{virtual.getVirtualItems().map(item => <div key={item.key} data-index={item.index} style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start - margin}px)` }} ref={virtual.measureElement}>{children[item.index]}</div>)}</div>;
}
