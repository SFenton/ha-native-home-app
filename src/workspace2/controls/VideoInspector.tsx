import type { VideoNode } from '../../shared/composition/schema';
import { cameraStreamSources, type VideoControl } from '../../shared/composition/video-edit';
import { replaceAt, type EditorPath } from '../../composition-editor';
import { SelectField } from '../../ui';
import { symbol } from '../add/catalog';
import { SwitchRow } from '../navigation/SwitchRow';
import { ObjectRows, useRows } from '../rows';

const labels = { snapshot: 'Snapshot', sound: 'Sound', record: 'Record' } as const;
const intents = ['snapshot', 'sound', 'record'] as const;
const warning = symbol('exclamationmark.triangle.fill');
const defaults: Record<VideoControl['intent'], VideoControl> = {
  snapshot: { intent: 'snapshot', title: 'Snapshot', activeTitle: 'Saved to Photos', busyTitle: 'Saving',
    failureTitle: 'Not Saved', icon: symbol('camera.fill'), activeIcon: symbol('checkmark.circle.fill'), failureIcon: warning, tint: 'action' },
  sound: { intent: 'sound', title: 'Muted', activeTitle: 'Sound On', busyTitle: 'Changing Sound',
    failureTitle: 'Sound unavailable', icon: symbol('speaker.slash.fill'), activeIcon: symbol('speaker.wave.2.fill'),
    failureIcon: symbol('speaker.slash.fill'), tint: 'action' },
  record: { intent: 'record', title: 'Record', activeTitle: 'Recording', busyTitle: 'Changing Recording',
    failureTitle: 'Recording Failed', icon: symbol('record.circle'), activeIcon: symbol('record.circle'), failureIcon: warning, tint: 'danger' },
};

export function VideoInspector({ video, path }: { video: VideoNode; path: EditorPath }) {
  const { document, onChange, onError } = useRows();
  const controls = video.props.controls ?? [];
  const records = controls.some(control => control.intent === 'record');
  const sources = cameraStreamSources(document);
  const options = sources.filter(source => !records || source.inputs.recording.type === 'script');
  const canRecord = sources.some(source => source.id === video.binding.sourceId && source.inputs.recording.type === 'script');
  const write = (next: VideoControl[]) => onChange(replaceAt(document, [...path, 'props'], next.length ? { controls: next } : {}));
  return <section className="w2-group" aria-label="Video">
    <SelectField label="Video Source" value={video.binding.sourceId}
      options={options.map(source => ({ value: source.id, label: `${source.inputs.entityId.value} · ${source.id}` }))}
      onChange={sourceId => {
        if (!options.some(source => source.id === sourceId)) { onError('Choose a compatible video source.'); return; }
        onChange(replaceAt(document, [...path, 'binding', 'sourceId'], sourceId));
      }}/>
    <h3 className="w2-group-title">Video Controls</h3>
    {intents.map(intent => <SwitchRow key={intent} label={labels[intent]} checked={controls.some(control => control.intent === intent)}
      disabled={intent === 'record' && !canRecord} caption={intent === 'record' && !canRecord ? 'This camera source does not support recording.' : undefined}
      onChange={enabled => write(enabled ? [...controls, defaults[intent]] : controls.filter(control => control.intent !== intent))}/>)}
    {controls.map((control, index) => <section key={control.intent} aria-label={`${labels[control.intent]} Appearance`}>
      <h4 className="w2-group-title">{labels[control.intent]} Appearance</h4>
      <ObjectRows path={[...path, 'props', 'controls', index]} owner="video" skip={field => field.at(-1) === 'intent'}/>
      {index > 0 && <button type="button" className="w2-link-row" onClick={() => {
        const next = [...controls];
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
        write(next);
      }}>Move {labels[control.intent]} Earlier</button>}
    </section>)}
  </section>;
}
