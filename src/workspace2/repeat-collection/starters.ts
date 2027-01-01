import type { RepeatNode } from '../../shared/composition/schema';

export function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, child]) => child !== undefined).map(([key, child]) => [key, clean(child)])) as T;
  return value;
}

export function removeWithUndo(providerId: string): NonNullable<RepeatNode['props']['checkable']> {
  return {
    checked: { type: 'compare', op: 'eq', left: { type: 'item', path: ['checked'] }, right: { type: 'literal', value: true } },
    label: { type: 'item', path: ['title'] },
    action: { type: 'sequence', steps: [{ type: 'call-service', domain: 'demo', service: 'remove', optimistic: [{ target: { type: 'pipeline-item', sourceId: providerId, key: { field: 'id', value: { type: 'item', path: ['id'] } } }, op: 'remove', clearOn: 'confirmation', revertMs: 30000 }] }], undo: { message: { type: 'literal', value: 'Item removed' }, durationMs: 30000, action: { steps: [{ type: 'call-service', domain: 'demo', service: 'restore' }] } } },
  };
}
