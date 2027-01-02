import { useEffect, useRef } from 'react';
import type { RecordsAnswer } from '../../flow-records';
import type { RepeatProps } from '../../../shared/composition/schema';

export function CollectionFooter({ answer, props, questionKey, visible, truncated = false }: { answer: RecordsAnswer; props: RepeatProps; questionKey: string; visible: number; truncated?: boolean }) {
  const footer = useRef<HTMLDivElement>(null), auto = useRef({ key: '', zero: 0 }), previous = useRef({ page: answer.page, visible });
  useEffect(() => {
    if (auto.current.key !== questionKey) auto.current = { key: questionKey, zero: 0 };
    if (previous.current.page !== answer.page) { if (visible === previous.current.visible) auto.current.zero++; else auto.current.zero = 0; previous.current = { page: answer.page, visible }; }
  }, [questionKey, answer.page, visible]);
  useEffect(() => {
    if (truncated || props.loadMore?.trigger !== 'near-end' || answer.next !== 'ready' || answer.refreshing || auto.current.zero >= 3 || !footer.current || typeof IntersectionObserver === 'undefined') return;
    const token = `${answer.page ?? 0}:${answer.sourceCount ?? answer.records.length}:${questionKey}`;
    const seen = { token: '' };
    const check = () => { const element = footer.current, root = element?.closest<HTMLElement>('.sh-scroll'); if (element && root && element.offsetTop - root.scrollTop <= root.offsetHeight + 240 && seen.token !== token) { seen.token = token; answer.loadMore?.(); } };
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting) && seen.token !== token) { seen.token = token; answer.loadMore?.(); } }, { root: footer.current.closest('.sh-scroll'), rootMargin: '0px 0px 240px 0px' });
    observer.observe(footer.current); const frame = requestAnimationFrame(check); return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [props.loadMore?.trigger, answer.next, answer.refreshing, answer.page, answer.sourceCount, answer.records, questionKey, answer.loadMore, truncated]);
  if (truncated || !props.loadMore || !answer.next) return null;
  return <div ref={footer} className="sh-repeat-footer"><button type="button" disabled={answer.next === 'loading'} onClick={() => { auto.current.zero = 0; answer.loadMore?.(); }}>{answer.next === 'error' ? props.loadMore.retryLabel ?? 'Retry' : answer.next === 'loading' ? props.loadMore.loadingLabel ?? 'Loading…' : props.loadMore.label ?? 'Load More'}</button></div>;
}
