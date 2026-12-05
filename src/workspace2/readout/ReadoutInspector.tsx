import { useState, type ReactNode } from 'react';
import type { Json } from '../../shared/types';
import type { CompositionDocument } from '../../shared/composition/schema';
import { HUMIDIFIER_INFO_PROJECTION, humidifierInfoFields, type HumidifierInfoField } from '../../shared/composition/humidifier-info';
import {
  humidifierInfoReadout, isHumidifierInfoReadout, type ReadoutNodeShape,
} from '../../shared/composition/humidifier-info-edit';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { TextField } from '../../ui';
import { ChoiceRow } from '../SegmentRow';
import { SelectMenu } from '../SelectMenu';
import { IconField } from '../pickers/PickerField';
import SourceField from '../pickers/SourceField';
import { useRows } from '../rows';

type Obj = Record<string, Json>;
const isObject = (value: unknown): value is Obj => value !== null && typeof value === 'object' && !Array.isArray(value);
const Row = ({ children }: { children: ReactNode }) => <div className="w2-row">{children}</div>;
const Group = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="w2-group" aria-label={title}><h3 className="w2-group-title">{title}</h3>{children}</section>;
const humidifierSources = (document: CompositionDocument) =>
  document.dataSources.filter(source => source.kind === 'model' && source.model === 'humidifier@1');
const fieldLabels: Record<HumidifierInfoField, string> = {
  output: 'Output', water: 'Water', tank: 'Tank', mode: 'Mode', display: 'Display', warm: 'Warm',
  humidity: 'Humidity', temperature: 'Temperature', mist: 'Mist', timer: 'Timer',
};
const infoOptions = humidifierInfoFields.map(value => ({ value, label: fieldLabels[value] }));
type Start = 'generic' | 'humidifier-info';

function GenericReadoutInspector({ path, node }: { path: EditorPath; node: ReadoutNodeShape }) {
  const { document, onChange } = useRows();
  const [preset, setPreset] = useState<Start>('generic');
  const [info, setInfo] = useState<HumidifierInfoField>('output');
  return <Group title="Start From">
    <Row><span className="w2-row-label">Preset</span><SelectMenu label="Preset" value={preset}
      options={[{ value: 'generic', label: 'Generic Readout' }, { value: 'humidifier-info', label: 'Humidifier Info' }]}
      onChange={value => setPreset(value as Start)}/></Row>
    {preset === 'humidifier-info' && <>
      <Row><span className="w2-row-label">Field</span><SelectMenu label="Field" value={info}
        options={infoOptions} onChange={value => setInfo(value as HumidifierInfoField)}/></Row>
      <SourceField label="Choose a Humidifier" acceptsEntity={false} models={humidifierSources(document)}
        onPickEntity={() => {}} onPickSource={sourceId => {
          setPreset('generic');
          onChange(replaceAt(document, path, humidifierInfoReadout(node, sourceId, info)));
        }}/>
    </>}
  </Group>;
}

function ProjectedReadoutInspector({ path, node }: { path: EditorPath; node: ReadoutNodeShape }) {
  const { document, onChange } = useRows();
  const binding = node.binding as Obj;
  const props = node.props as Obj;
  const labels = props.labels as Obj;
  const source = document.dataSources.find(item => item.id === binding.sourceId);
  const setProps = (next: Obj) => onChange(replaceAt(document, [...path, 'props'], next));
  const copy = (key: string, label: string, optional = false) => <Row>
    <TextField label={label} value={typeof labels[key] === 'string' ? labels[key] as string : ''} maxLength={240}
      onChange={text => {
        if (optional && !text) {
          const { [key]: _gone, ...rest } = labels;
          void _gone;
          setProps({ ...props, labels: rest });
        } else setProps({ ...props, labels: { ...labels, [key]: text } });
      }}/>
  </Row>;
  const setFeedback = (value: 'own' | 'shared') => {
    if (value === 'shared') return setProps({ ...props, faultFeedback: 'shared' });
    const { faultFeedback: _feedback, ...rest } = props;
    void _feedback;
    setProps({ ...rest, labels: {
      ...labels,
      tankFault: labels.tankFault ?? 'Reinsert the water tank to restore controls.',
      waterFault: labels.waterFault ?? 'Refill the tank to restore output controls.',
    } });
  };
  return <>
    <Group title="Humidifier">
      <SourceField label="Humidifier" path={[...path, 'binding', 'sourceId'].join('/')} current={source} acceptsEntity={false}
        models={humidifierSources(document)} onPickEntity={() => {}}
        onPickSource={sourceId => onChange(replaceAt(document, [...path, 'binding', 'sourceId'], sourceId))}/>
      <Row><span className="w2-row-label">Projection</span><span className="w2-summary">{HUMIDIFIER_INFO_PROJECTION}</span></Row>
      <Row><span className="w2-row-label">Field</span><SelectMenu label="Field" value={String(binding.info)}
        options={infoOptions} onChange={info => onChange(replaceAt(document, [...path, 'binding', 'info'], info))}/></Row>
      <Row><IconField label="Icon" symbol={isObject(node.icon) && typeof node.icon.name === 'string' ? node.icon.name : 'humidifier'}
        path={[...path, 'icon', 'name'].join('/')}
        onPick={symbol => onChange(replaceAt(document, [...path, 'icon'], { ...node.icon, name: symbol }))}/></Row>
    </Group>
    <Group title="Copy">
      {copy('loading', 'Loading')}
      {copy('unavailable', 'Unavailable')}
      {(props.faultFeedback !== 'shared' || labels.tankFault !== undefined) && copy('tankFault', 'Tank Fault', props.faultFeedback === 'shared')}
      {(props.faultFeedback !== 'shared' || labels.waterFault !== undefined) && copy('waterFault', 'Water Fault', props.faultFeedback === 'shared')}
    </Group>
    <Group title="Feedback">
      <ChoiceRow label="Feedback" value={props.faultFeedback === 'shared' ? 'shared' : 'own'}
        options={[{ value: 'own', label: 'This Readout' }, { value: 'shared', label: 'Shared Notice' }]}
        onChange={value => setFeedback(value as 'own' | 'shared')}/>
    </Group>
  </>;
}

/** The Readout inspector keeps the ordinary wire and offers one opt-in provider projection. */
export function ReadoutInspector({ path }: { path: EditorPath }) {
  const { document } = useRows();
  const node = valueAt(document, path) as unknown as ReadoutNodeShape | undefined;
  if (!node || node.type !== 'status-pill' || !isObject(node.props)) return null;
  return isHumidifierInfoReadout(node)
    ? <ProjectedReadoutInspector path={path} node={node}/>
    : <GenericReadoutInspector path={path} node={node}/>;
}
