import type { PipelineInputs } from '../../shared/composition/pipeline';
import type { Json } from '../../shared/types';
import type { RecordsAnswer } from '../../preview2/flow-records';
import { needsServer, refreshFlow } from './liveRun';
import { useFlowData } from './useFlowData';
import { usePagedRecords } from './liveRun';
import { useContext } from 'react';
import { RenderCtx } from '../../preview2/render-context';
import type { CompositionDocument } from '../../shared/composition/schema';

/** Matches the compiler's presentation scope: any operand may read a scoped source, recursively. */
export function recordsSessionKey(sourceId: string, inputs: PipelineInputs, sources: CompositionDocument['dataSources'] | undefined, presentationId?: number, frameIndex = 0): string {
  const scoped = (id: string, visiting = new Set<string>()): boolean => {
    if (visiting.has(id)) return false;
    visiting.add(id);
    const source = sources?.find(item => item.id === id);
    if (source?.kind === 'ha-entity' && visitSourceOperand(source.entityId, visiting)) return true;
    const model = source?.kind === 'model' && source.model === 'pipeline@1' ? source.inputs : undefined;
    const own = id === sourceId ? inputs : model;
    if (!own) return false;
    const visit = (value: unknown): boolean => {
      if (Array.isArray(value)) return value.some(visit);
      if (!value || typeof value !== 'object') return false;
      const object = value as Record<string, unknown>;
      if (object.type === 'present-arg') return true;
      if (object.type === 'read' && object.from && typeof object.from === 'object') {
        const from = object.from as Record<string, unknown>;
        if (from.type === 'source' && typeof from.sourceId === 'string' && scoped(from.sourceId, new Set(visiting))) return true;
      }
      if ((object.type === 'list-count' || object.type === 'list-includes') && object.from && typeof object.from === 'object') {
        const from = object.from as Record<string, unknown>;
        if (typeof from.sourceId === 'string' && scoped(from.sourceId, new Set(visiting))) return true;
      }
      return Object.values(object).some(visit);
    };
    return Boolean(own && visit(own)) || Boolean(model && model !== own && visit(model));
  };
  function visitSourceOperand(value: unknown, visiting: Set<string>): boolean {
    if (Array.isArray(value)) return value.some(item => visitSourceOperand(item, visiting));
    if (!value || typeof value !== 'object') return false;
    const item = value as Record<string, unknown>;
    if (item.type === 'present-arg') return true;
    if (item.type === 'read' && item.from && typeof item.from === 'object') {
      const from = item.from as Record<string, unknown>;
      if (from.type === 'source' && typeof from.sourceId === 'string' && scoped(from.sourceId, new Set(visiting))) return true;
    }
    return Object.values(item).some(child => visitSourceOperand(child, visiting));
  }
  return presentationId !== undefined && scoped(sourceId) ? `${sourceId}:${presentationId}:${frameIndex}` : sourceId;
}

/**
 * The records a `repeat` draws (`sh.repeat@1`), from the flow of a source: the sample kept for the flow, else its live Data run, else demo data of its request's shape,
 * the same data the Data tab shows. Loading while a live run has not answered and nothing is kept; empty for an empty list; unavailable when the flow gave no
 * records; an error when the steps ran over budget. A later failed run keeps the last answer and marks it stale ("No reload").
 */
export function useRecords(sourceId: string, inputs: PipelineInputs): RecordsAnswer {
  const context = useContext(RenderCtx);
  const mode = context?.mode ?? 'edit';
  const key = recordsSessionKey(sourceId, inputs, context?.sources, context?.presentationId, context?.frameIndex);
  const paged = mode === 'use' && inputs.request.type === 'service-response' && Boolean(inputs.request.paging);
  const data = useFlowData(sourceId, inputs, { key, presentArgs: context?.env.presentArgs, localState: context?.env.localState, disabled: paged, loadedPages: context?.loadedPages });
  const page = usePagedRecords(key, inputs, mode, { presentArgs: context?.env.presentArgs, localState: context?.env.localState });
  const { result, run } = data;
  if (inputs.request.type === 'service-response' && inputs.request.paging && mode === 'use') {
    if (page.pages) return { state: page.records.length ? 'ready' : 'empty', records: page.records, next: page.next, loadMore: page.loadMore, truncated: page.truncated, page: page.pages, auto: page.auto, stale: Boolean(page.error), refresh: () => refreshFlow(key), refreshing: page.refreshing, sourceCount: page.records.length };
    if (page.error) return { state: 'error', records: [] };
    if (run.running || !run.answer) return { state: 'loading', records: [], next: page.next, loadMore: page.loadMore };
  }
  if (needsServer(inputs) && data.source === 'demo' && run.running && !run.answer) return { state: 'loading', records: [] };
  if (!result) return { state: 'unavailable', records: [] };
  if (result.status !== 'ok') return { state: 'error', records: [] };
  const output = result.output as Json;
  if (!Array.isArray(output)) return { state: 'unavailable', records: [] };
  if (output.length === 0) return { state: 'empty', records: [] };
  return { state: 'ready', records: output, stale: run.error !== undefined && run.answer !== undefined, refresh: () => refreshFlow(key), refreshing: run.running, sourceCount: output.length };
}
