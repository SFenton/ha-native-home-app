import { useState, type ReactNode } from 'react';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { HUMIDIFIER_TIMER_PROJECTION } from '../../shared/composition/humidifier-timer';
import { isHumidifierTimerControlNode, type BoundControlNode, type HumidifierTimerControlNode } from '../../shared/composition/schema';
import { TextField } from '../../ui';
import SourceField from '../pickers/SourceField';
import { useRows } from '../rows';
import { SelectMenu } from '../SelectMenu';
import { ChoiceRow } from '../SegmentRow';

const Group = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="w2-group" aria-label={title}><h3 className="w2-group-title">{title}</h3>{children}</section>;
const faultCopy = {
  tankFault: 'Reinsert the water tank to restore controls.',
  waterFault: 'Refill the tank to restore output controls.',
};
const copyFields = [
  ['off', 'Off'], ['loading', 'Loading'], ['unavailable', 'Unavailable'], ['failed', 'Failed'],
  ['tankFault', 'Tank Fault'], ['waterFault', 'Water Fault'],
] as const;

/** Edits only the copy and source the typed Timer consumes. */
export function HumidifierTimerInspector({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows();
  const [preset, setPreset] = useState('generic');
  const node = valueAt(document, path) as BoundControlNode | undefined;
  if (!node || node.type !== 'bound-control' || node.props.kind !== 'stepper') return null;
  const models = document.dataSources.filter(source => source.kind === 'model' && source.model === 'humidifier@1');
  if (!isHumidifierTimerControlNode(node)) {
    const { props } = node;
    if (!('unavailableText' in props)) return null;
    return <Group title="Start From">
      <div className="w2-row"><span className="w2-row-label">Preset</span><SelectMenu label="Preset" value={preset}
        options={[{ value: 'generic', label: 'Generic Stepper' }, { value: 'timer', label: 'Humidifier Timer' }]}
        onChange={setPreset}/></div>
      {preset === 'timer' && <SourceField label="Choose a Humidifier" acceptsEntity={false} models={models}
        onPickEntity={() => {}} onPickSource={sourceId => {
          const timer: HumidifierTimerControlNode = {
            id: node.id, title: node.title, type: node.type, layout: node.layout,
            binding: { projection: HUMIDIFIER_TIMER_PROJECTION, sourceId, command: 'timer' },
            props: { kind: 'stepper', labels: {
              off: 'Off', loading: 'Reading humidifier', unavailable: props.unavailableText,
              failed: props.failureText ?? "Didn't Respond", ...faultCopy,
            } },
          };
          setPreset('generic');
          onChange(replaceAt(document, path, timer));
        }}/>}
    </Group>;
  }
  const { binding, props } = node, { labels, faultFeedback } = props;
  const setProps = (next: HumidifierTimerControlNode['props']) => onChange(replaceAt(document, [...path, 'props'], next));
  return <>
    <Group title="Humidifier">
      <SourceField label="Humidifier" path={[...path, 'binding', 'sourceId'].join('/')} acceptsEntity={false}
        current={models.find(source => source.id === binding.sourceId)} models={models} onPickEntity={() => {}}
        onPickSource={sourceId => onChange(replaceAt(document, [...path, 'binding', 'sourceId'], sourceId))}/>
      <div className="w2-row"><span className="w2-summary">0–12 hours, in 30-minute steps</span></div>
    </Group>
    <Group title="Copy">
      {copyFields.map(([key, title]) => (faultFeedback !== 'shared' || labels[key] !== undefined) && <div key={key} className="w2-row">
        <TextField label={title} value={labels[key] ?? ''} maxLength={240}
          onChange={text => {
            const next = { ...labels, [key]: text };
            if (faultFeedback === 'shared' && !text && (key === 'tankFault' || key === 'waterFault')) delete next[key];
            setProps({ ...props, labels: next });
          }}/>
      </div>)}
    </Group>
    <Group title="Feedback">
      <ChoiceRow label="Feedback" value={faultFeedback ?? 'own'}
        options={[{ value: 'own', label: 'This Stepper' }, { value: 'shared', label: 'Shared Notice' }]}
        onChange={value => setProps(value === 'shared' ? { ...props, faultFeedback: 'shared' } : {
          kind: 'stepper', labels: { ...labels, tankFault: labels.tankFault || faultCopy.tankFault, waterFault: labels.waterFault || faultCopy.waterFault },
        })}/>
    </Group>
  </>;
}
