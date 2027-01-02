import type { CompositionDocument, SurfaceGround } from '../../shared/composition/schema';
import type { Json } from '../../shared/types';
import { replaceAt, type EditorPath } from '../../composition-editor';
import { scenePresets } from '../../shared/composition/scene';
import { SelectField } from '../../ui';
import { SegmentRow } from '../SegmentRow';
import { ensureSource } from '../add/sources';

export function SceneGroundEditor({ document, path, ground, onChange }: { document: CompositionDocument; path: EditorPath; ground: SurfaceGround; onChange: (document: CompositionDocument) => void }) {
  const scene = typeof ground === 'object';
  const preset = scene ? ground.preset : undefined;
  const fixed = preset?.type === 'literal' && typeof preset.value === 'string' ? preset.value : 'neutral';
  const set = (next: SurfaceGround, base = document) => {
    let documentNext = replaceAt(base, path, next as unknown as Json);
    if (typeof next === 'object') {
      const presentation = path.slice(0, -2).concat('presentation');
      const current = document.modals[Number(path[1])].presentation;
      documentNext = replaceAt(documentNext, presentation, { ...current, appearance: 'dark', adaptive: undefined, fullScreen: undefined } as unknown as Json);
    }
    onChange(documentNext);
  };
  const follow = () => {
    const source = ensureSource(document, 'weather.example');
    
    const next = { type: 'read' as const, from: { type: 'source' as const, sourceId: source.sourceId, path: ['state'] }, as: 'string' as const, missing: 'unavailable' as const };
    set({ type: 'scene', preset: next }, source.document);
  };
  return <>
    <SegmentRow label="Ground" path={path.join('/')} value={scene ? 'scene' : 'host'} choices={[{ value: 'host', label: 'App ground' }, { value: 'scene', label: 'Scene' }]} onPick={value => set(value === 'scene' ? { type: 'scene', preset: { type: 'literal', value: 'neutral' } } : 'host')}/>
    {scene && <>
      <SelectField label="Scene preset" value={fixed} options={scenePresets.map(value => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))} onChange={value => set({ type: 'scene', preset: { type: 'literal', value } })}/>
      <button type="button" className="w2-link-row" onClick={follow}>Follow a value</button>
      <button type="button" className="w2-link-row" onClick={() => {
        const source = ensureSource(document, 'weather.example');
    
        const condition = { type: 'read' as const, from: { type: 'source' as const, sourceId: source.sourceId, path: ['state'] }, as: 'string' as const, missing: 'unavailable' as const };
        const cases = [['clear-night','night'],['sunny','sunny'],['partlycloudy','clouds'],['cloudy','clouds'],['fog','fog'],['rainy','rain'],['pouring','rain'],['lightning','storm'],['lightning-rainy','storm'],['hail','storm'],['snowy','snow'],['snowy-rainy','snow'],['windy','wind'],['windy-variant','wind'],['exceptional','exceptional']];
        set({ type: 'scene', preset: { type: 'map', of: condition, cases: cases.map(([equals, value]) => ({ equals, then: { type: 'literal', value } })), otherwise: { type: 'literal', value: 'neutral' } } }, source.document);
      }}>Fill from conditions</button>
      <p className="w2-caption">Scenes need a dark, non-adaptive sheet that is not full screen.</p>
    </>}
  </>;
}
