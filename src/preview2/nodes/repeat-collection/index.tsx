import { useContext, useEffect, useRef, useState } from 'react';
import type { NodeOf } from '../shared';
import type { RecordsAnswer } from '../../flow-records';
import { SurfaceChildrenContext, useRender } from '../../render-context';
import { collectionLimit, evaluateRepeatCollection } from '../../../shared/composition/repeat-collection-evaluate';
import { repeatChildRole, repeatHost } from '../../../shared/composition/repeat-collection';
import { useElementWidth } from '../../useElementWidth';
import { spacePoints } from '../../../shared/composition/stack-layout';
import { collectionColumns } from './grid';
import { CollectionList, VIRTUALIZE_THRESHOLD } from './list';
import { CarouselTrack } from '../carousel/Track';
import { CollectionCell } from './row';
import { CollectionHeader } from './sections';
import { CollectionCheck } from './check';
import { CollectionSwipe } from './swipe-row';
import { RepeatControlsBar } from './controls';
import { CollectionFooter } from './footer';
import { pullRefresh } from './refresh';
import './repeat-collection.css';

export function RepeatCollection({ node, answer: provided }: { node: NodeOf<'repeat'>; answer: RecordsAnswer }) {
  const { props, children } = node, context = useRender(), holder = useRef<HTMLDivElement>(null), width = useElementWidth(holder);
  const forced = context.mode === 'edit' && context.statePreview?.nodeId === node.id ? context.statePreview.state : undefined;
  const answer: RecordsAnswer = forced === 'loading' || forced === 'empty' || forced === 'error' || forced === 'unavailable' ? { ...provided, state: forced, records: [] } : forced === 'stale' ? { ...provided, stale: true } : provided;
  const surfaceChildren = useContext(SurfaceChildrenContext);
  const initial = Object.fromEntries((props.search ? [props.search.stateId] : []).concat((props.filters ?? []).map(filter => filter.stateId), props.sort ? [props.sort.stateId] : [], props.sort?.reverse ? [props.sort.reverse.stateId] : []).map(id => [id, context.field(id)?.initial ?? null]));
  const env = { ...context.env, localState: { ...initial, ...context.env.localState } };
  const effectiveHost = repeatHost({ children: surfaceChildren }, node);
  const result = evaluateRepeatCollection(props, answer.records, env, { host: effectiveHost, initial, phase: answer.state });
  const truncated = result.truncated || (result.rows.length >= collectionLimit(props, effectiveHost) && answer.next === 'ready');
  const emptySearch = context.mode === 'edit' && context.statePreview?.nodeId === node.id && context.statePreview.state === 'empty-search';
  const [removing, setRemoving] = useState<string | undefined>(undefined);
  const activeRemoval = (key: string | undefined, failed: boolean) => { if (key) setRemoving(failed ? undefined : key); };
  useEffect(() => {
    if (removing && (!answer.removedKeys?.includes(removing) || !result.rows.some(entry => entry.key === removing))) setRemoving(undefined);
  }, [removing, answer.removedKeys, result.rows]);
  useEffect(() => { const root = holder.current?.closest<HTMLElement>('.sh-scroll'); return root && props.pullToRefresh && answer.refresh ? pullRefresh(root, () => { void answer.refresh?.(); }) : undefined; }, [props.pullToRefresh, answer.refresh]);
  const template = children[0], header = children.find((_, index) => repeatChildRole(props, index) === 'header'), placeholder = children.find((_, index) => repeatChildRole(props, index) === 'placeholder');
  const row = (entry: typeof result.rows[number], start = false, end = false) => <div key={entry.key ?? `#${entry.baseIndex}`} className="sh-repeat-row" data-row-key={entry.key ?? `#${entry.baseIndex}`} data-group-start={start ? '' : undefined} data-group-end={end ? '' : undefined} data-removing={removing != null && entry.key != null && removing === entry.key ? '' : undefined}><CollectionSwipe props={entry.key ? props : { ...props, swipeActions: undefined }} row={entry.row} index={entry.index} sender={`${node.id}#${entry.key ?? `#${entry.baseIndex}`}`}><div className="sh-repeat-row-inner">{props.checkable && <CollectionCheck props={props} row={entry.row} index={entry.index} sender={`${node.id}#${entry.key ?? `#${entry.baseIndex}`}`} rowKey={entry.key} onRemoval={activeRemoval}/>}<CollectionCell child={template} row={entry.row} index={entry.index} copy={context.mode === 'edit' && entry.index > 0} rowKey={entry.key ?? `#${entry.baseIndex}`}/></div></CollectionSwipe></div>;
  const columns = props.grid ? collectionColumns(width, props.grid.minItemWidth, props.grid.minColumns, props.grid.maxColumns, spacePoints(props.spacing), context.textScale && context.textScale >= 1.4 ? 3 : 0) : 1;
  const flat: React.ReactNode[] = [];
  const add = (entries: typeof result.rows, group?: number) => {
    if (props.layout !== 'grid') {
      const rows = entries.map((entry, index) => row(entry, index === 0, index === entries.length - 1));
      if (props.list?.style === 'inset-grouped' && result.rows.length <= VIRTUALIZE_THRESHOLD && rows.length) flat.push(<div key={`card-${group ?? 'all'}`} className="sh-repeat-section-card">{rows}</div>);
      else flat.push(...rows);
      return;
    }
    for (let at = 0; at < entries.length; at += columns) flat.push(<div key={entries[at].key ?? at} className="sh-repeat-grid-row" style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 'var(--repeat-gap,8px)' }}>{entries.slice(at, at + columns).map(entry => row(entry))}</div>);
  };
  if (result.sections.length) for (const section of result.sections) { flat.push(<div key={`header-${section.index}`} className="sh-repeat-group">{header ? <CollectionCell child={header} row={null} index={section.index} section={section}/> : <CollectionHeader section={section} props={props}/>}</div>); add(section.rows, section.index); }
  else add(result.rows);
  const contents = flat;
  const carousel = props.carousel, ghost = answer.state === 'loading' && placeholder ? props.placeholder : undefined;
  const carouselCells = result.rows.length ? result.rows.map(entry => row(entry)) : ghost ? Array.from({ length: ghost.count }, (_, index) => <CollectionCell key={index} child={placeholder!} row={null} index={index}/>) : [];
  return <div ref={holder} className="sh-repeat sh-repeat-collection" data-layout={props.layout} data-aspect={props.grid?.itemAspectRatio !== undefined ? '' : undefined} data-style={props.list?.style} data-separators={props.list?.separators} data-no-match={emptySearch || result.noMatch ? '' : undefined} style={{ '--repeat-columns': columns, '--repeat-gap': `${spacePoints(props.spacing)}px`, '--repeat-aspect': props.grid?.itemAspectRatio } as React.CSSProperties}>
    <RepeatControlsBar props={props} refresh={answer.refresh} refreshing={answer.refreshing} noMatch={emptySearch || result.noMatch}/>
    {props.layout === 'horizontal-carousel' && carousel ? <CarouselTrack presentation={carousel} gap={spacePoints(props.spacing)} label={node.title} ids={result.rows.map(entry => entry.key ?? `#${entry.baseIndex}`)} decorative={ghost?.presentation === 'decorative'} minHeight={props.cellMinHeight}>{carouselCells}</CarouselTrack> : <CollectionList grid={props.layout === 'grid'} grouped={props.list?.style === 'inset-grouped'} count={result.rows.length}>{contents}</CollectionList>}
    {(emptySearch || !result.rows.length) && (props.layout === 'horizontal-carousel' && ghost ? <span className={ghost.presentation === 'decorative' ? 'sh-visually-hidden' : 'sh-repeat-word'} role="status" data-testid="repeat-word">{props.loadingText}</span> : answer.state === 'loading' && placeholder ? Array.from({ length: props.placeholder?.count ?? 0 }, (_, index) => <CollectionCell key={index} child={placeholder} row={null} index={index}/>) : <div className="sh-list-state" role="status" data-testid="repeat-word" data-repeat-message={props.messageStyle} style={{ minHeight: props.messageMinHeight }}>{emptySearch || result.noMatch ? props.noMatchText : answer.state === 'loading' ? props.loadingText : answer.state === 'error' ? props.errorText : answer.state === 'unavailable' ? props.unavailableText : props.emptyText}</div>)}
    {answer.stale && props.stalePresentation !== 'hidden' && <p className="sh-list-footnote" data-testid="repeat-stale">{props.staleText}</p>}
    {!emptySearch && !result.noMatch && <CollectionFooter answer={answer} props={props} questionKey={JSON.stringify([props.where, props.order, props.sort, env.localState])} visible={answer.visibleCount ?? result.matchedCount} truncated={truncated}/>}
    {truncated && props.truncatedText && <p className="sh-list-footnote">{props.truncatedText}</p>}
  </div>;
}
