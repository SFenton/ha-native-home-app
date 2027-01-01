import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
export const VIRTUALIZE_THRESHOLD = 60;
export function CollectionList({ children, grid = false }: { children: ReactNode[]; grid?: boolean }) {
  const holder = useRef<HTMLDivElement>(null), [scroll, setScroll] = useState<HTMLElement | null>(null), [margin, setMargin] = useState(0);
  useLayoutEffect(() => {
    const element = holder.current, parent = element?.closest<HTMLElement>('.sh-scroll') ?? null;
    setScroll(parent);
    if (!parent || !element) return;
    const measure = () => { let offset = 0, node: HTMLElement | null = element; while (node && node !== parent) { offset += node.offsetTop; node = node.offsetParent as HTMLElement | null; } setMargin(offset); };
    measure(); const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure); observer?.observe(parent); observer?.observe(element); return () => observer?.disconnect();
  }, []);
  const virtual = useVirtualizer({ count: children.length, getScrollElement: () => scroll, estimateSize: () => 64, overscan: 6, scrollMargin: margin, measureElement: element => element instanceof HTMLElement ? element.offsetHeight : element.getBoundingClientRect().height, enabled: children.length > VIRTUALIZE_THRESHOLD, rangeExtractor: range => { const focused = holder.current?.querySelector('[data-repeat-swipe][data-open]'); const at = focused?.getAttribute('data-index'); return at === null || at === undefined ? defaultRangeExtractor(range) : [...new Set([...defaultRangeExtractor(range), Number(at)])].sort((a, b) => a - b); } });
  if (children.length <= VIRTUALIZE_THRESHOLD || !scroll) return <div ref={holder} className={grid ? 'sh-repeat-grid' : 'sh-repeat-list'}>{children}</div>;
  return <div ref={holder} className={grid ? 'sh-repeat-grid' : 'sh-repeat-list'} style={{ height: virtual.getTotalSize(), position: 'relative' }}>{virtual.getVirtualItems().map(item => <div key={item.key} data-index={item.index} style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start - margin}px)` }} ref={virtual.measureElement}>{children[item.index]}</div>)}</div>;
}
