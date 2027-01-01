import type { PipelineInputs } from '../../shared/composition/pipeline';
import type { Json } from '../../shared/types';
import type { RecordsAnswer } from '../../preview2/flow-records';
import { needsServer } from './liveRun';
import { useFlowData } from './useFlowData';
import { usePagedRecords } from './liveRun';
import { useContext } from 'react';
import { RenderCtx } from '../../preview2/render-context';

/**
 * The records a `repeat` draws (`sh.repeat@1`), from the flow of a source: the sample kept for the flow, else its live Data run, else demo data of its request's shape,
 * the same data the Data tab shows. Loading while a live run has not answered and nothing is kept; empty for an empty list; unavailable when the flow gave no
 * records; an error when the steps ran over budget. A later failed run keeps the last answer and marks it stale ("No reload").
 */
export function useRecords(sourceId: string, inputs: PipelineInputs): RecordsAnswer {
  const context = useContext(RenderCtx);
  const mode = context?.mode ?? 'edit';
  const scopedSources = (id: string, seen = new Set<string>()): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    const source = context?.sources?.find(item => item.id === id);
    const own = source?.kind === 'model' && source.model === 'pipeline@1' ? source.inputs : id === sourceId ? inputs : undefined;
    return Boolean(own?.parameters.some(parameter => JSON.stringify(parameter.value).includes('"present-arg"') || parameter.value.type === 'read' && parameter.value.from.type === 'source' && scopedSources(parameter.value.from.sourceId, seen)));
  };
  const scoped = scopedSources(sourceId);
  const key = scoped && context?.presentationId !== undefined ? `${sourceId}:${context.presentationId}:${context.frameIndex ?? 0}` : sourceId;
  const paged = mode === 'use' && inputs.request.type === 'service-response' && Boolean(inputs.request.paging);
  const data = useFlowData(sourceId, inputs, { key, presentArgs: context?.env.presentArgs, localState: context?.env.localState, disabled: paged, loadedPages: context?.loadedPages });
  const page = usePagedRecords(key, inputs, mode, { presentArgs: context?.env.presentArgs, localState: context?.env.localState });
  const { result, run } = data;
  if (inputs.request.type === 'service-response' && inputs.request.paging && mode === 'use') {
    if (page.pages) return { state: page.records.length ? 'ready' : 'empty', records: page.records, next: page.next, loadMore: page.loadMore, truncated: page.truncated, page: page.pages, auto: page.auto };
    if (page.error) return { state: 'error', records: [] };
    if (run.running || !run.answer) return { state: 'loading', records: [], next: page.next, loadMore: page.loadMore };
  }
  if (needsServer(inputs) && data.source === 'demo' && run.running && !run.answer) return { state: 'loading', records: [] };
  if (!result) return { state: 'unavailable', records: [] };
  if (result.status !== 'ok') return { state: 'error', records: [] };
  const output = result.output as Json;
  if (!Array.isArray(output)) return { state: 'unavailable', records: [] };
  if (output.length === 0) return { state: 'empty', records: [] };
  return { state: 'ready', records: output, stale: run.error !== undefined && run.answer !== undefined };
}
