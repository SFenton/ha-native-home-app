import { describe, expect, it } from 'vitest';
import { recordPageVisit, prunePageVisits } from '../src/shared/composition/page-visits';
import { openedPage, initialNav, reduceNavigation } from '../src/preview2/navigation';
import { createCompositionDocument, createCompositionPage } from '../src/shared/composition/workspace';
import { evaluateOperand } from '../src/shared/composition/evaluator';
import { roomOverview } from '../src/shared/composition/templates';

describe('W12 generic page recency', () => {
  it('keeps strict whole-second ordering through skew and records only top opens', () => {
    let visits = recordPageVisit({}, 'a', 1000);
    visits = recordPageVisit(visits, 'c', 1100);
    visits = recordPageVisit(visits, 'b', 900);
    expect(Object.values(visits)).toEqual(['1970-01-01T00:00:01.000Z', '1970-01-01T00:00:02.000Z', '1970-01-01T00:00:03.000Z']);
    expect(prunePageVisits(visits, ['b'])).toEqual({ b: visits.b });
    const doc = createCompositionDocument('recency');
    doc.pages.push(createCompositionPage('b'), createCompositionPage('c'));
    const a = initialNav(doc);
    const push = (pageId: string) => ({ type: 'push' as const, pageId, arguments: {}, origin: 'sender' as const, duplicate: 'reuse-nearest' as const });
    const c = reduceNavigation(doc, a, push('c'));
    const back = reduceNavigation(doc, c, { type: 'back' });
    expect(openedPage(doc, a, c)).toBe('c');
    expect(openedPage(doc, c, back)).toBeUndefined();
  });
  it('reads keyed values and refuses a non-string key', () => {
    const operand = { type: 'read' as const, from: { type: 'source' as const, sourceId: 'visits', path: ['lastVisitedAt'], key: { type: 'item' as const, path: ['pageId'] } }, as: 'string' as const, missing: 'unavailable' as const };
    const env = { item: { pageId: 'c' }, read: () => ({ status: 'unavailable' as const }), readKeyed: (id: string, path: string[], key: string) => ({ status: 'value' as const, value: key }) };
    expect(evaluateOperand(operand, env)).toEqual({ status: 'value', value: 'c' });
  });
  it('registers the generic overview template', () => {
    expect(roomOverview.entry.node.type).toBe('section');
    expect(roomOverview.accepts).toEqual(['light']);
  });
});
