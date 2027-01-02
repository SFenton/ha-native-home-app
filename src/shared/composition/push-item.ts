import type { CompositionDocument } from './schema';

export type PageItem = { type: 'item'; path: string[] };
export const literalRecords = (flow: CompositionDocument['dataSources'][number] | undefined): readonly Record<string, unknown>[] | undefined => {
  if (flow?.kind !== 'model' || flow.model !== 'pipeline@1' || flow.inputs.output.kind !== 'records' || flow.inputs.request.type !== 'none') return undefined;
  const value = flow.inputs.request.value;
  if (value.type !== 'literal' || !Array.isArray(value.value) || !value.value.every(item => item !== null && typeof item === 'object' && !Array.isArray(item)) || !flow.inputs.steps.every(step => ['filter', 'sort', 'limit', 'unique'].includes(step.op))) return undefined;
  return value.value as Record<string, unknown>[];
};
export const itemValue = (record: unknown, path: readonly string[]): unknown => path.reduce<unknown>((at, key) => at && typeof at === 'object' ? (at as Record<string, unknown>)[key] : undefined, record);
export const pushCandidates = (target: unknown, records: readonly Record<string, unknown>[] | undefined): string[] =>
  typeof target === 'string' ? [target] : target && typeof target === 'object' && 'type' in target && target.type === 'item' && 'path' in target && Array.isArray(target.path) ? (records ?? []).map(record => itemValue(record, target.path as string[])).filter((item): item is string => typeof item === 'string') : [];
export function pageTargets(document: Pick<CompositionDocument, 'dataSources'>, value: unknown, inherited?: readonly Record<string, unknown>[]): string[] {
  if (Array.isArray(value)) return value.flatMap(child => pageTargets(document, child, inherited));
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  if (record.type === 'repeat' && record.props && typeof record.props === 'object') {
    const props = record.props as { providerId?: string };
    const flow = document.dataSources.find(source => source.id === props.providerId);
    inherited = literalRecords(flow);
  }
  if (record.type === 'push') return pushCandidates(record.pageId, inherited);
  if (record.type === 'dismiss-then-push') return pageTargets(document, record.destination, inherited);
  return Object.values(record).flatMap(child => pageTargets(document, child, inherited));
}
