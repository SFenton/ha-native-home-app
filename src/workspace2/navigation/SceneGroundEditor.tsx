import type { CompositionDocument, SurfaceGround } from '../../shared/composition/schema';
import type { Operand } from '../../shared/composition/expression';
import type { Json } from '../../shared/types';
import { replaceAt, type EditorPath } from '../../composition-editor';
import { scenePresets } from '../../shared/composition/scene';
import { SelectField } from '../../ui';
import { SegmentRow } from '../SegmentRow';
import { sourceEntity } from '../add/sources';
import { createDraft } from '../editors/draft';
import ValuePicker from '../expr/ValuePicker';
import { useState } from 'react';

export function SceneGroundEditor({ document, path, ground, onChange }: { document: CompositionDocument; path: EditorPath; ground: SurfaceGround; onChange: (document: CompositionDocument) => void }) {
  const scene = typeof ground === 'object';
  const preset = scene ? ground.preset : undefined;
  const fixed = preset?.type === 'literal' && typeof preset.value === 'string' ? preset.value : 'neutral';
  const [following, setFollowing] = useState(false);
  const weather = document.dataSources.filter(source => sourceEntity(source)?.startsWith('weather.'));
  const suns = document.dataSources.filter(source => sourceEntity(source)?.startsWith('sun.'));
  const [weatherId, setWeatherId] = useState(weather[0]?.id ?? '');
  const [sunId, setSunId] = useState(suns[0]?.id ?? '');
  const current = (id: string, path: string[]): Operand => ({ type: 'read', from: { type: 'source', sourceId: id, path }, as: 'string', missing: 'unavailable' });
  const set = (next: SurfaceGround, base = document) => {
    let documentNext = replaceAt(base, path, next as unknown as Json);
    if (typeof next === 'object') {
      const presentation = path.slice(0, -2).concat('presentation');
      const current = document.modals[Number(path[1])].presentation;
      const nextPresentation = { ...current, appearance: 'dark' as const }; delete nextPresentation.adaptive; delete nextPresentation.fullScreen;
      documentNext = replaceAt(documentNext, presentation, nextPresentation as unknown as Json);
    }
    onChange(documentNext);
  };
  return <>
    <SegmentRow label="Ground" path={path.join('/')} value={scene ? 'scene' : 'host'} choices={[{ value: 'host', label: 'App ground' }, { value: 'scene', label: 'Scene' }]} onPick={value => set(value === 'scene' ? { type: 'scene', preset: { type: 'literal', value: 'neutral' } } : 'host')}/>
    {scene && <>
      <SelectField label="Scene preset" value={fixed} options={scenePresets.map(value => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))} onChange={value => set({ type: 'scene', preset: { type: 'literal', value } })}/>
      <button type="button" className="w2-link-row" onClick={() => setFollowing(!following)}>Follow a value</button>
      {following && <ValuePicker draft={createDraft(document)} onPick={picked => { set({ type: 'scene', preset: picked.operand }, picked.document); setFollowing(false); }}/>}
      <SelectField label="Weather source" value={weatherId} options={[{value:'',label:'Choose a Weather source'}, ...weather.map(source => ({value:source.id,label:sourceEntity(source) ?? source.id}))]} onChange={setWeatherId}/>
      <SelectField label="Sun source" value={sunId} options={[{value:'',label:'None'}, ...suns.map(source => ({value:source.id,label:sourceEntity(source) ?? source.id}))]} onChange={setSunId}/>
      <button type="button" className="w2-link-row" disabled={!weatherId} onClick={() => {
        const condition = current(weatherId, ['state']);
        const cases = [['clear-night','night'],['sunny','sunny'],['partlycloudy','clouds'],['cloudy','clouds'],['fog','fog'],['rainy','rain'],['pouring','rain'],['lightning','storm'],['lightning-rainy','storm'],['hail','storm'],['snowy','snow'],['snowy-rainy','snow'],['windy','wind'],['windy-variant','wind'],['exceptional','exceptional']];
        const mapped: Operand = { type: 'map', of: condition, cases: cases.map(([equals, value]) => ({ equals, then: { type: 'literal', value } })), otherwise: { type: 'literal', value: 'neutral' } };
        const operand: Operand = sunId ? { type:'choose', cases:[{when:{type:'all',of:[{type:'state',sourceId:weatherId,path:['state'],in:['sunny']},{type:'state',sourceId:sunId,path:['state'],in:['below_horizon']}]},then:{type:'literal',value:'night'}}],otherwise:mapped } : mapped;
        set({ type: 'scene', preset: operand });
      }}>Fill from conditions</button>
      <p className="w2-caption">Scenes need a dark, non-adaptive sheet that is not full screen.</p>
    </>}
  </>;
}
