import type { NativeState } from '../../native-state';
import { createCompositionDocument } from '../workspace';
import { installTemplate, templateRef } from './install';
import type { MakerTemplate } from './types';

export function templatePreview(template: MakerTemplate, stateIndex?: number): { document: ReturnType<typeof createCompositionDocument>; states: readonly NativeState[] } {
  const { document, installed } = installTemplate(createCompositionDocument('template-preview'), template, { entityId: template.sample.entityId });
  const node = templateRef(template, 'template-preview-node', installed, { entityId: template.sample.entityId, name: template.sample.name });
  const states = template.sample.states.map(state => ({ entityId: template.sample.entityId, name: template.sample.name, state, ...(template.sample.entityId.startsWith('light.') ? { brightness: state === 'on' ? 180 : 0, supportedColorModes: ['brightness'] } : {}) }));
  const state = stateIndex === undefined ? states[0] : states[stateIndex] ?? states[0];
  const others = Object.values(template.sample.entities ?? {}).flatMap(entity => {
    const selected = stateIndex === undefined ? entity.states[0] : entity.states[stateIndex] ?? entity.states[0];
    return selected ? [{ entityId: entity.entityId, name: entity.name, state: selected, ...(entity.entityId.startsWith('light.') ? { brightness: selected === 'on' ? 180 : 0, supportedColorModes: ['brightness'] } : {}) }] : [];
  });
  return { document: { ...document, pages: [{ ...document.pages[0], components: [node] }] }, states: [...(stateIndex === undefined ? states : state ? [state] : []), ...others] };
}
