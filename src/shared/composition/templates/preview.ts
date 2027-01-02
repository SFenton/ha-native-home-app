import type { NativeState } from '../../native-state';
import { createCompositionDocument } from '../workspace';
import { installTemplate, templateRef } from './install';
import type { MakerTemplate } from './types';
import { templateSheet } from './sheet';

export function templatePreview(template: MakerTemplate, stateIndex?: number): { document: ReturnType<typeof createCompositionDocument>; states: readonly NativeState[] } {
  const { document, installed } = installTemplate(createCompositionDocument('template-preview'), template, { entityId: template.sample.entityId });
  const node = templateRef(template, 'template-preview-node', installed, { entityId: template.sample.entityId, name: template.sample.name });
  const states = template.sample.states.map(state => ({ entityId: template.sample.entityId, name: template.sample.name, state, ...(template.sample.attributes || template.sample.responses ? { attributes: { ...template.sample.attributes, ...template.sample.responses } } : {}), ...(template.sample.entityId.startsWith('light.') ? { brightness: state === 'on' ? 180 : 0, supportedColorModes: template.id === 'tpl-light-detail' ? ['color_temp', 'rgb'] : ['brightness'], ...(template.id === 'tpl-light-detail' ? { rgbColor: state === 'on' ? [255, 170, 60] as [number, number, number] : undefined, hsColor: state === 'on' ? [35, 75] as [number, number] : undefined, colorTempKelvin: state === 'on' ? 4000 : undefined, colorMode: state === 'on' ? 'rgb' : undefined, effect: state === 'on' ? 'None' : undefined, effectList: ['None', 'Colorloop', 'Rainbow'] } : {}) } : {}), ...(template.sample.entityId.startsWith('media_player.') && state !== 'off' && state !== 'unavailable' ? { volumeLevel: .32, isVolumeMuted: false, mediaTitle: state === 'playing' || state === 'paused' ? 'Evening Mix' : undefined, mediaArtist: state === 'playing' || state === 'paused' ? 'Sample Artist' : undefined, source: 'Streaming', sourceList: ['Streaming', 'TV', 'HDMI 1'], supportedFeatures: 22077 } : {}), ...(template.sample.entityId.startsWith('cover.') ? { currentPosition: state === 'open' ? 100 : state === 'closed' ? 0 : undefined, supportedFeatures: 15 } : {}) }));
  const state = stateIndex === undefined ? states[0] : states[stateIndex] ?? states[0];
  const others = Object.values(template.sample.entities ?? {}).flatMap(entity => {
    const selected = stateIndex === undefined ? entity.states[0] : entity.states[stateIndex] ?? entity.states[0];
    return selected ? [{ entityId: entity.entityId, name: entity.name, state: selected, ...(entity.entityId.startsWith('light.') ? { brightness: selected === 'on' ? 180 : 0, supportedColorModes: ['brightness'] } : {}) }] : [];
  });
  const sunQuestion = template.questions.find(question => question.param === 'sun');
  const sunId = sunQuestion?.initial?.({ entityId: template.sample.entityId });
  const sun = sunId ? [{ entityId: sunId, name: 'Sun', state: 'above_horizon' }] : [];
  if (template.sheet) {
    const sheet = templateSheet(document, template, node);
    return { document: { ...document, modals: [sheet], pages: [{ ...document.pages[0], components: [] }] }, states: [...(stateIndex === undefined ? states : state ? [state] : []), ...others, ...sun] };
  }
  return { document: { ...document, pages: [{ ...document.pages[0], components: [node] }] }, states: [...(stateIndex === undefined ? states : state ? [state] : []), ...others, ...sun] };
}
