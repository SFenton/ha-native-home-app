import type { CompositionNode } from '../../shared/composition/schema';
import { createId } from '../../shared/ids';

export function newCarousel(): CompositionNode {
  return { id: createId('carousel'), title: 'New carousel', type: 'carousel', layout: { span: 1 },
    props: { sizing: { type: 'page' }, spacing: { type: 'token', name: 'm' }, snap: 'page', indicator: 'pill-dots' },
    children: [1, 2].map(number => ({ id: createId('page'), title: `Page ${number}`, type: 'stack', layout: { span: 1 }, props: { axis: 'vertical', spacing: { type: 'token', name: 'm' } }, children: [] })) };
}
