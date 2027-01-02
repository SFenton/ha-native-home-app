import { useFlowData } from './useFlowData';
import type { PipelineInputs } from '../../shared/composition/pipeline';
import type { FlowAnswer } from '../../preview2/projections';

export function useFlowAnswer(id: string, inputs: PipelineInputs): FlowAnswer | undefined {
  const { result, source } = useFlowData(id, inputs);
  if (!result) return source === 'none' ? { status: 'loading' } : { status: 'unavailable' };
  return result.status === 'ok' ? { status: 'value', output: result.output } : { status: 'unavailable' };
}
