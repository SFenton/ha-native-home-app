import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CompositionDocument } from '../../shared/composition/schema';
import type { PipelineInputs } from '../../shared/composition/pipeline';
import { isWeatherSource } from '../../shared/composition/model-reads';
import { spacePoints } from '../../shared/composition/stack-layout';
import type { Json } from '../../shared/types';
import { CopyContext, ListContext, type RecordsAnswer } from '../flow-records';
import { projectWeatherRecords } from '../projections-panels';
import { RenderCtx, useRender } from '../render-context';
import { Children } from './Children';
import type { NodeOf } from './shared';
import './repeat.css';
import { RepeatCollection } from './repeat-collection';
import { rememberRows } from '../../workspace2/data/liveRun';
import { evaluateRepeatCollection } from '../../shared/composition/repeat-collection-evaluate';
import { recordsSessionKey } from '../../workspace2/data/useRecords';
import { rowKey } from '../../shared/composition/pipeline/paging';
import { valueAt } from '../../shared/composition/evaluator';

type Child = NodeOf<'repeat'>['children'][number];

/** One cell of a repeat: its template drawn with `item` and `index` set, in a context of its own so the cell's rules and kept values never mix with a sibling's. */
function Cell({ child, item, index, copy, decorative }: { child: Child; item: Json; index: number; copy: boolean; decorative?: boolean }) {
  const base = useContext(RenderCtx)!;
  const scoped = useMemo(() => ({
    ...base, env: { ...base.env, item, index }, scope: { item, index }, previous: new Map<string, boolean>(), kept: new Map<string, unknown>(),
    run: (action: Parameters<typeof base.run>[0], control?: Json, scope?: Parameters<typeof base.run>[2], controlValues?: Record<string, Json>, sender?: string) => base.run(action, control, scope ?? { item, index }, controlValues, sender),
    ...(base.dispatch ? {
      dispatch: (action: Parameters<NonNullable<typeof base.dispatch>>[0], control?: Json, scope?: Parameters<NonNullable<typeof base.dispatch>>[2], controlValues?: Record<string, Json>, onComplete?: (ok: boolean) => void, sender?: string) =>
        base.dispatch!(action, control, scope ?? { item, index }, controlValues, onComplete, sender),
    } : {}),
  }), [base, item, index]);
  return <RenderCtx.Provider value={scoped}><CopyContext.Provider value={copy}>
    <div className="sh-repeat-cell" data-index={index} inert={decorative && base.mode === 'use' ? true : undefined}><Children nodes={[child]}/></div>
  </CopyContext.Provider></RenderCtx.Provider>;
}

/** What the repeat draws for an answer: its template once for each record, or its placeholder, or its words. */
function RepeatBody({ node, answer }: { node: NodeOf<'repeat'>; answer: RecordsAnswer }) {
  const { mode, statePreview } = useRender();
  const { props, children } = node;
  const host = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null), near = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (props.loadMore?.trigger !== 'near-end' || answer.next !== 'ready' || answer.auto === false || !footer.current || typeof IntersectionObserver === 'undefined') return;
    const token = `${answer.page ?? 0}:${answer.records.length}`;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(item => item.isIntersecting) && near.current !== token) { near.current = token; answer.loadMore?.(); }
    }, { rootMargin: '0px 0px 240px 0px' });
    observer.observe(footer.current);
    return () => observer.disconnect();
  }, [props.loadMore?.trigger, answer.next, answer.records, answer.loadMore, answer.page, answer.auto]);
  const forced = mode === 'edit' && statePreview?.nodeId === node.id ? statePreview.state : undefined;
  const state = forced === 'loading' || forced === 'empty' || forced === 'error' || forced === 'unavailable' ? forced : answer.state;
  const stale = forced === 'stale' || (answer.stale === true && state === 'ready');
  const [cell, ghost] = children;
  const limit = props.limit ?? (props.loadMore ? 200 : 100);
  const shown = state === 'ready' || forced === 'stale' ? answer.records.slice(0, limit) : [];
  const horizontal = props.axis === 'horizontal';
  const gap = spacePoints(props.spacing);
  const word = state === 'loading' ? props.loadingText : state === 'error' ? props.errorText : state === 'unavailable' ? props.unavailableText : props.emptyText;
  const ghosts = !shown.length && state === 'loading' && ghost ? props.placeholder : undefined;
  const decorative = ghosts?.presentation === 'decorative';
  let cells: React.ReactNode[] = [];
  if (shown.length > 0) cells = shown.map((record, at) => <Cell key={props.loadMore && record && typeof record === 'object' && !Array.isArray(record) && typeof record.id === 'string' ? record.id : at} child={cell} item={record} index={at} copy={at > 0}/>);
  else if (ghosts && ghost) cells = Array.from({ length: ghosts.count }, (_, at) => <Cell key={at} child={ghost} item={null} index={at} copy={at > 0} decorative={decorative}/>);
  const style = { '--sh-repeat-gap': `${gap}px`, '--sh-repeat-cell-min-height': props.cellMinHeight === undefined ? undefined : `${props.cellMinHeight}px` } as CSSProperties;
  return <ListContext.Provider value={shown}><div ref={host} className="sh-repeat" role={decorative ? undefined : 'group'} aria-label={decorative ? undefined : node.title}
    aria-busy={!decorative && state === 'loading' ? true : undefined} data-axis={props.axis} data-state={forced ?? (stale ? 'stale' : state)}
    data-placeholder={ghosts ? (decorative ? 'decorative' : '') : undefined} data-cell-min-height={props.cellMinHeight} style={style}>
    {cells.length > 0
      ? <div className="sh-repeat-flow" data-axis={props.axis} aria-hidden={decorative || undefined} tabIndex={decorative && horizontal ? -1 : undefined} data-repeat-scroll={horizontal ? '' : undefined}>{cells}</div>
      : <div className="sh-list-state" role="status" data-repeat-message={props.messageStyle}
          style={{ minHeight: props.messageMinHeight }}><strong className="sh-list-state-title" data-testid="repeat-word">{word}</strong></div>}
    {ghosts && <span className={decorative ? 'sh-visually-hidden' : 'sh-repeat-word'} role="status" data-testid="repeat-word">{props.loadingText}</span>}
    {stale && props.stalePresentation !== 'hidden' && <p className="sh-list-footnote" data-testid="repeat-stale">{props.staleText}</p>}
    {props.loadMore && answer.next && <div ref={footer} className="sh-repeat-footer"><button type="button" disabled={answer.next === 'loading'} onClick={answer.loadMore}>{answer.next === 'error' ? props.loadMore.retryLabel ?? 'Retry' : answer.next === 'loading' ? props.loadMore.loadingLabel ?? 'Loading…' : props.loadMore.label ?? 'Load More'}</button></div>}
    {answer.truncated && props.truncatedText && <p className="sh-list-footnote">{props.truncatedText}</p>}
  </div></ListContext.Provider>;
}

/** The flow a repeat reads, run by the host: a component of its own so the host's hook runs for the same flow on every render. */
function Fed({ node, sourceId, inputs, use }: { node: NodeOf<'repeat'>; sourceId: string; inputs: PipelineInputs; use: (id: string, inputs: PipelineInputs) => RecordsAnswer }) {
  const context = useRender(), { optimistic } = context, answer = use(sourceId, inputs);
  const session = recordsSessionKey(sourceId, inputs, context.sources, context.presentationId, context.frameIndex);
  useEffect(() => { rememberRows(sourceId, answer.records); }, [sourceId, answer.records]);
  const records = optimistic?.project(session, answer.records) ?? answer.records;
  const initial = Object.fromEntries((node.props.search ? [node.props.search.stateId] : []).concat((node.props.filters ?? []).map(filter => filter.stateId), node.props.sort ? [node.props.sort.stateId] : [], node.props.sort?.reverse ? [node.props.sort.reverse.stateId] : []).map(id => [id, context.field(id)?.initial ?? null]));
  const localState = { ...initial, ...context.env.localState };
  const visibleCount = evaluateRepeatCollection(node.props, answer.records, { ...context.env, localState }, { host: 'page', initial }).matchedCount;
  const removedKeys = node.props.key ? answer.records.flatMap(row => { const key = rowKey(valueAt(row, node.props.key!)); return key !== undefined && !records.some(held => rowKey(valueAt(held, node.props.key!)) === key) ? [key] : []; }) : [];
  const previous = useRef<Json[]>([]), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), holding = useRef(false), [held, setHeld] = useState<Json[] | undefined>(undefined);
  if (records.length < previous.current.length && node.props.checkable && !holding.current && !held) holding.current = true;
  useEffect(() => {
    if (records.length < previous.current.length && node.props.checkable && holding.current && timer.current === undefined) {
      setHeld(previous.current); clearTimeout(timer.current);
      timer.current = setTimeout(() => { holding.current = false; timer.current = undefined; previous.current = records; setHeld(undefined); }, 600);
    } else if (records.length >= previous.current.length) { holding.current = false; clearTimeout(timer.current); setHeld(undefined); }
    if (records.length >= previous.current.length) previous.current = records;
    return () => {};
  }, [records, node.props.checkable]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const shown = holding.current && records.length < previous.current.length && node.props.checkable ? held ?? previous.current : records;
  const value = { ...answer, state: shown.length ? 'ready' : answer.state, records: shown, visibleCount, removedKeys };
  return node.props.layout ? <RepeatCollection node={node} answer={value}/> : <RepeatBody node={node} answer={value}/>;
}

/**
 * `repeat` (`sh.repeat@1`): its first child drawn once for each record of a records flow, with `item` and `index` set to that record and its position. The flow
 * is run by the host (the Studio runs it over a sample, a live run or demo data); with no host, or no flow of that id, the repeat draws as loading. A horizontal
 * repeat may page (`paging`), counting a page by the window and the text size. Edit draws every record but selects the first copy only; the other copies are
 * inert and carry no `data-sel`. While the flow has not answered the second child is drawn `placeholder.count` times, with `index` and no record.
 */
export function RepeatNode({ node }: { node: NodeOf<'repeat'> }) {
  const { house, overlay, records, sources } = useRender();
  if (node.props.recordSet) {
    const source = sources?.find(entry => entry.id === node.props.providerId);
    const answer = isWeatherSource(source) ? projectWeatherRecords(source, node.props.recordSet, house, overlay, node.props.limit ?? 100)
      : { state: 'unavailable' as const, records: [] };
    return <RepeatBody node={node} answer={answer}/>;
  }
  const source = records?.sources.find((entry: CompositionDocument['dataSources'][number]) => entry.id === node.props.providerId);
  const inputs = source && source.kind === 'model' && source.model === 'pipeline@1' ? source.inputs as PipelineInputs : undefined;
  if (records && inputs) return <Fed node={node} sourceId={node.props.providerId} inputs={inputs} use={records.use}/>;
  return node.props.layout ? <RepeatCollection node={node} answer={{ state: 'loading', records: [] }}/> : <RepeatBody node={node} answer={{ state: 'loading', records: [] }}/>;
}
