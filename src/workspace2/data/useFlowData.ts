import { useContext, useMemo } from 'react';
import { wallClock } from '../../preview2/clock';
import type { FlowContext, PipelineInputs } from '../../shared/composition/pipeline';
import { useWorkspaceData } from '../pickers/WorkspaceData';
import { useLiveRun, subscribeTryValues, tryContext, triedInputs, tryValues, type LiveRun } from './liveRun';
import { useSyncExternalStore } from 'react';
import { flowData, useSample, type FlowData, type Sample } from './samples';
import { useHttpCapture } from '../connections/api';
import { createEnvironment, emptyOverlay } from '../../preview2/projections';
import { RenderCtx } from '../../preview2/render-context';

/** The clock a flow reads in the Studio: this browser's local time, as the contract's `Clock`. */
export function studioClock(date: Date = new Date()): FlowContext['clock'] { return wallClock(date); }

/** What a flow draws now (its data, where it came from, and what the steps made), with the sample kept for it and whether values are hidden. */
export function useFlowData(flowId: string, inputs: PipelineInputs, session?: { key: string; presentArgs?: FlowContext['presentArgs']; localState?: FlowContext['localState']; disabled?: boolean; loadedPages?: number }): FlowData & { sample?: Sample; hide: boolean; run: LiveRun } {
  const { house, sources, overlay } = useWorkspaceData();
  const render = useContext(RenderCtx);
  const { sample, hide } = useSample(flowId);
  const capture = useHttpCapture(inputs.request.type === 'http-request' ? inputs.request.requestId : undefined);
  useSyncExternalStore(subscribeTryValues, () => JSON.stringify(tryValues(flowId)));
  const states = house?.states, run = useLiveRun(session?.key ?? flowId, inputs, { presentArgs: session?.presentArgs, localState: session?.localState, disabled: session?.disabled, loadedPages: session?.loadedPages });
  // The minute is the clock's grain: a flow that reads Today or Now follows it without re-running on every render.
  const minute = Math.floor(Date.now() / 60_000);
  const values = JSON.stringify(tryValues(flowId));
  const data = useMemo(() => {
    const frame = { ...tryContext(inputs, tryValues(flowId)), ...(session?.presentArgs ? { presentArgs: session.presentArgs } : {}), ...(session?.localState ? { localState: session.localState } : {}) };
    const environment = render?.env ?? (house && sources ? createEnvironment({ dataSources: sources }, house, overlay ?? emptyOverlay, undefined, studioClock(), frame.presentArgs) : undefined);
    return flowData(triedInputs(inputs, tryValues(flowId)), { states, sample, hide, live: run.answer?.response, context: { clock: studioClock(), viewer: house?.viewer, ...frame, read: (id, path) => { const found = environment?.read(id, path); return found?.status === 'value' ? found.value : undefined; } } });
  }, [inputs, states, sample, hide, run.answer, house?.viewer, minute, capture.sample, values, session?.presentArgs, session?.localState, render?.env, sources, overlay]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...data, sample, hide, run };
}
