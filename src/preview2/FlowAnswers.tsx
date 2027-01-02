import { useEffect } from 'react';
import { useFlowAnswer } from '../workspace2/data/useFlowAnswer';
import type { PipelineInputs } from '../shared/composition/pipeline';
import type { LiveHouse } from './live-house';
import type { FlowAnswer } from './projections';

function Bridge({ id, inputs, store }: { id: string; inputs: PipelineInputs; store: LiveHouse }) {
  const answer = useFlowAnswer(id, inputs);
  useEffect(() => { store.setFlowAnswer(id, answer); }, [store, id, JSON.stringify(answer)]);
  useEffect(() => () => store.setFlowAnswer(id, undefined), [store, id]);
  return null;
}
export function FlowAnswers({ flows, store }: { flows: readonly { id: string; inputs: PipelineInputs }[]; store?: LiveHouse }) {
  return store ? <>{flows.map(flow => <Bridge key={flow.id} {...flow} store={store}/>)}</> : null;
}
export const flowAnswer = (output: FlowAnswer): FlowAnswer => output;
