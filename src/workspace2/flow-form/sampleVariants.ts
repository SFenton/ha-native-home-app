import type { Json } from '../../shared/types';
import { formFlowSampleKey } from '../../shared/composition/form-flow';
import { clearSample, keepSample, sampleOf, type Sample } from '../data/samples';

export interface FormFlowSampleVariant { name: string; json: Json }
interface StoredVariants { formFlowVariants: FormFlowSampleVariant[] }
const stored = (value: Json | undefined): StoredVariants | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as unknown as StoredVariants).formFlowVariants)
    ? value as unknown as StoredVariants : undefined;

export function flowSampleVariants(nodeId: string, operationId: string): FormFlowSampleVariant[] {
  const sample = sampleOf(formFlowSampleKey(nodeId, operationId));
  if (!sample) return [];
  const variants = stored(sample.json);
  return variants?.formFlowVariants ?? [{ name: 'Default', json: sample.json }];
}
export function keepFlowSample(nodeId: string, operationId: string, variants: FormFlowSampleVariant[], at?: Date): boolean {
  if (variants.length > 4) return false;
  return keepSample(formFlowSampleKey(nodeId, operationId), {
    formFlowVariants: variants.map(variant => ({ name: variant.name, json: variant.json })),
  } as Json, at);
}
export const clearFlowSample = (nodeId: string, operationId: string) => clearSample(formFlowSampleKey(nodeId, operationId));
export const flowSample = (nodeId: string, operationId: string): Sample | undefined =>
  sampleOf(formFlowSampleKey(nodeId, operationId));
