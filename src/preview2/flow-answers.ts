import type { CompositionDocument } from '../shared/composition/schema';
import type { PipelineInputs } from '../shared/composition/pipeline';
import { previewSources } from './component-library';
export function flowAnswers(document: CompositionDocument): { id: string; inputs: PipelineInputs }[] {
  return previewSources(document).flatMap(source => source.kind === 'model' && source.model === 'pipeline@1' && source.inputs.request.type !== 'none' && (source.inputs.output.kind === 'record' || source.inputs.output.kind === 'scalar') ? [{ id: source.id, inputs: source.inputs }] : []);
}
