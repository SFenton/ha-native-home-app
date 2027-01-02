import type { CompositionDocument } from '../shared/composition/schema';
import { literalRecords, pageTargets } from '../shared/composition/push-item';

/**
 * The ids of the nodes of a page whose action pushes `openedId`: the rows that open the trailing column, which stay selected while it is open
 * ("Persistently highlight the current selection in each pane leading to a detail view", HIG, Split views). A node is any object with a `type` and an `id`;
 * an action is attributed to the nearest node around it.
 */
export function openedNodes(page: CompositionDocument['pages'][number], openedId: string, document?: Pick<CompositionDocument, 'dataSources'>): string[] {
  const found = new Set<string>();
  const visit = (value: unknown, node: string | undefined, inherited?: readonly Record<string, unknown>[]): void => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(item => visit(item, node, inherited)); return; }
    const record = value as Record<string, unknown>;
    if (record.type === 'repeat' && record.props && typeof record.props === 'object' && document) {
      const source = document.dataSources.find(item => item.id === (record.props as { providerId?: string }).providerId);
      inherited = literalRecords(source);
    }
    if ((record.type === 'push' || record.type === 'dismiss-then-push') && node) {
      const target = record.type === 'push' ? record.pageId : (record.destination as { pageId?: unknown } | undefined)?.pageId;
      if (target === openedId) found.add(node);
      if (document && pageTargets(document, record, inherited).includes(openedId)) found.add(node);
    }
    const own = typeof record.id === 'string' && typeof record.type === 'string' && 'props' in record ? record.id : node;
    Object.values(record).forEach(item => visit(item, own, inherited));
  };
  visit(page.components, undefined);
  return [...found];
}
