import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CompositionNode } from '../src/shared/composition/schema';
import { askDocument, mapDocument, problemDocument, serviceDocument, swipeDocument } from '../stories/support/documents';

const node = (id: string, nodes: CompositionNode[]): CompositionNode | undefined => {
  for (const item of nodes) {
    if (item.id === id) return item;
    if (item.type === 'section' || item.type === 'tile-grid') {
      const found = node(id, item.children);
      if (found) return found;
    }
  }
};

describe('Storybook system-control documents', () => {
  it('uses a generic service button for a simulated call and its optional confirmation', () => {
    for (const [document, asks] of [[serviceDocument(), false], [askDocument(), true]] as const) {
      const button = node('hc-home-guest-0', document.pages[0].components);
      expect(button).toMatchObject({ type: 'primary-button', action: { type: 'call-service', domain: 'light', service: 'toggle', target: { entity_id: { type: 'literal', value: 'light.demo_guest' } } } });
      if (button?.type !== 'primary-button' || button.action.type !== 'call-service') throw new Error('The guest button must call a service.');
      expect(button.action.confirmation).toEqual(asks ? { type: 'additional', style: 'alert', title: 'Switch the demo tile?', message: 'Someone may be asleep.', confirmLabel: 'Switch', cancelLabel: 'Cancel', destructive: false } : undefined);
      expect(() => compileCompositionDocument(document)).not.toThrow();
    }
  });

  it('binds swipe and publishing-problem tiles to saved styles', () => {
    const swipe = swipeDocument(), problem = problemDocument();
    for (const [document, ids] of [[swipe, ['blind', 'blind']], [problem, ['garage-door']]] as const) {
      expect(document.pages[0].components.map(item => item.type === 'state-tile' && item.binding.styleId)).toEqual(ids);
      for (const id of ids) expect(document.stateStyles?.styles.some(style => style.id === id)).toBe(true);
      expect(() => compileCompositionDocument(document)).not.toThrow();
    }
    expect(problem.pages[0].components[0]).toMatchObject({ props: { swipe: { commit: { mode: 'live', intervalMs: 300 } } } });
  });

  it('provides the map button the editor opens and the controls that overflow', () => {
    const map = mapDocument(), more = mapDocument('more');
    for (const document of [map, more]) {
      expect(() => compileCompositionDocument(document)).not.toThrow();
      const surface = node('demo-map', document.pages[0].components);
      if (surface?.type !== 'picture-surface') throw new Error('The story must contain a picture surface.');
      expect(surface.props.controls?.flatMap(group => group.buttons).find(button => button.id === 'light')).toMatchObject({ label: 'Lights' });
    }
  });
});
