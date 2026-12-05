import { useState, type ReactNode } from 'react';
import type { Json } from '../../shared/types';
import { isClimateToggleControlNode, type ClimateToggleControlNode, type CompositionDocument, type CompositionNode, type LegacyBoundControlNode } from '../../shared/composition/schema';
import { acceptsClimateToggle } from '../../shared/composition/climate';
import { authoredClimateToggle, climateSourcesFor, climateToggleFrom } from '../../shared/composition/climate-presentation-edit';
import {
  humidifierBooleanToggle, humidifierSymbol, isHumidifierBooleanToggle, type ToggleNodeShape,
} from '../../shared/composition/humidifier-boolean-edit';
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
const climateSources = (document: CompositionDocument) => climateSourcesFor(document, acceptsClimateToggle);
type Start = 'generic' | 'climate' | 'power-switch' | 'power-capsule' | 'display' | 'scheduling';
const starts = [
  { value: 'generic', label: 'Generic Toggle' },
  { value: 'climate', label: 'Climate Switch' },
  { value: 'power-switch', label: 'Humidifier Power Switch' },
  { value: 'power-capsule', label: 'Humidifier Power Capsule' },
  { value: 'display', label: 'Humidifier Display' },
  { value: 'scheduling', label: 'Humidifier Scheduling' },
];

function GenericToggleInspector({ path, node }: { path: EditorPath; node: LegacyBoundControlNode }) {
  const { document, onChange } = useRows();
  const [asking, setAsking] = useState<Start>('generic');
  const selected = asking === 'generic' || asking === 'climate' ? undefined : asking === 'display' || asking === 'scheduling'
    ? { command: asking, presentation: undefined }
    : { command: 'power' as const, presentation: asking === 'power-capsule' ? 'capsule' as const : undefined };
  return <Group title="Start From">
    <Row><span className="w2-row-label">Preset</span><SelectMenu label="Preset" value={asking}
      options={starts} onChange={value => setAsking(value as Start)}/></Row>
    {selected && <SourceField label="Choose a Humidifier" acceptsEntity={false} models={humidifierSources(document)}
      onPickEntity={() => {}} onPickSource={sourceId => {
        setAsking('generic');
        onChange(replaceAt(document, path, humidifierBooleanToggle(node as ToggleNodeShape, sourceId, selected.command, selected.presentation)));
      }}/>}
    {asking === 'climate' && <SourceField label="Choose a Climate Switch Source" acceptsEntity={false} models={climateSources(document)}
      onPickEntity={() => {}} onPickSource={sourceId => onChange(replaceAt(document, path, climateToggleFrom(node, sourceId)))}/>}
  </Group>;
}

function ClimateToggleInspector({ path, node }: { path: EditorPath; node: ClimateToggleControlNode }) {
  const { document, onChange } = useRows();
  const models = climateSources(document);
  const copy = (field: 'hint' | 'loadingText' | 'unavailableText' | 'errorText', label: string) => <Row>
    <TextField label={label} value={node.props[field]} maxLength={field === 'hint' ? 2000 : 240}
      onChange={text => onChange(replaceAt(document, [...path, 'props', field], text))}/>
  </Row>;
  return <>
    <Group title="Climate Switch">
      <SourceField label="Climate Switch Source" current={models.find(source => source.id === node.binding.sourceId)}
        acceptsEntity={false} models={models} onPickEntity={() => {}}
        onPickSource={sourceId => onChange(replaceAt(document, [...path, 'binding', 'sourceId'], sourceId))}/>
      <Row><IconField label="Icon" symbol={node.icon.name} path={[...path, 'icon', 'name'].join('/')}
        onPick={symbol => onChange(replaceAt(document, [...path, 'icon'], symbol))}/></Row>
    </Group>
    <Group title="Copy">
      {copy('hint', 'Hint')}
      {copy('loadingText', 'Loading')}
      {copy('unavailableText', 'Unavailable')}
      {copy('errorText', 'Failed')}
    </Group>
  </>;
}

export function ClimateToggleMigration({ path, node }: { path: EditorPath; node: Extract<CompositionNode, { type: 'climate-control' }> }) {
  const { document, onChange } = useRows();
  if (node.props.kind !== 'toggle' || node.action || !climateSources(document).some(item => item.id === node.props.sourceId)) return null;
  return <Group title="Toggle">
    <button type="button" className="add-button" onClick={() => onChange(replaceAt(document, path, authoredClimateToggle(node)))}>
      Convert to Toggle
    </button>
  </Group>;
}

function ProjectedToggleInspector({ path, node }: { path: EditorPath; node: ToggleNodeShape }) {
  const { document, onChange } = useRows();
  const binding = node.binding as Obj;
  const props = node.props as Obj;
  const labels = props.labels as Obj;
  const command = binding.command;
  const commandLabel = command === 'scheduling' ? 'Scheduling' : command === 'display' ? 'Display' : 'Power';
  const capsule = command === 'power' && isObject(props.presentation) && props.presentation.type === 'capsule';
  const source = document.dataSources.find(item => item.id === binding.sourceId);
  const setProps = (next: Obj) => onChange(replaceAt(document, [...path, 'props'], next));
  const copy = (key: string, label: string, optional = false) => <Row>
    <TextField label={label} value={typeof labels[key] === 'string' ? labels[key] as string : ''} onChange={text => {
      if (optional && !text) {
        const { [key]: _gone, ...rest } = labels;
        void _gone;
        setProps({ ...props, labels: rest });
      } else setProps({ ...props, labels: { ...labels, [key]: text } });
    }}/>
  </Row>;
  const setPresentation = (next: 'switch' | 'capsule') => {
    if (next === 'capsule') {
      const { icon: _icon, ...rest } = node;
      void _icon;
      onChange(replaceAt(document, path, {
        ...rest,
        props: { ...props, labels: { ...labels, on: labels.on ?? 'Turn On', off: labels.off ?? 'Turn Off' }, presentation: { type: 'capsule' } },
      }));
      return;
    }
    const { presentation: _presentation, ...rest } = props;
    const { on: _on, off: _off, ...restLabels } = labels;
    void _presentation; void _on; void _off;
    onChange(replaceAt(document, path, { ...node, icon: node.icon ?? humidifierSymbol(), props: { ...rest, labels: restLabels } }));
  };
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
      <SourceField label="Humidifier" current={source} acceptsEntity={false} models={humidifierSources(document)}
        onPickEntity={() => {}} onPickSource={sourceId => onChange(replaceAt(document, [...path, 'binding', 'sourceId'], sourceId))}/>
      <Row><span className="w2-row-label">Projection</span><span className="w2-summary">humidifier-boolean@1</span></Row>
      <Row><span className="w2-row-label">Command</span><span className="w2-summary">{commandLabel}</span></Row>
      {!capsule && <Row><IconField label="Icon" symbol={isObject(node.icon) && typeof node.icon.name === 'string' ? node.icon.name : 'humidifier'}
        path={[...path, 'icon', 'name'].join('/')} onPick={symbol => onChange(replaceAt(document, [...path, 'icon'], symbol))}/></Row>}
    </Group>
    <Group title="Copy">
      {copy('loading', 'Loading')}
      {copy('unavailable', 'Unavailable')}
      {copy('failed', 'Failed')}
      {capsule && <>{copy('on', 'Next Action On')}{copy('off', 'Next Action Off')}</>}
      {(props.faultFeedback !== 'shared' || labels.tankFault !== undefined) && copy('tankFault', 'Tank Fault', props.faultFeedback === 'shared')}
      {(props.faultFeedback !== 'shared' || labels.waterFault !== undefined) && copy('waterFault', 'Water Fault', props.faultFeedback === 'shared')}
    </Group>
    <Group title="Presentation">
      {command === 'power'
        ? <ChoiceRow label="Power" value={capsule ? 'capsule' : 'switch'} options={[{ value: 'switch', label: 'Switch' }, { value: 'capsule', label: 'Capsule Button' }]}
          onChange={value => setPresentation(value as 'switch' | 'capsule')}/>
        : <Row><span className="w2-row-label">{commandLabel}</span><span className="w2-summary">Switch</span></Row>}
      <ChoiceRow label="Feedback" value={props.faultFeedback === 'shared' ? 'shared' : 'own'}
        options={[{ value: 'own', label: 'This Control' }, { value: 'shared', label: 'Shared Notice' }]}
        onChange={value => setFeedback(value as 'own' | 'shared')}/>
    </Group>
  </>;
}

/** The Toggle inspector's provider-owned path; generic controls never acquire a raw command or a new source. */
export function ToggleControlInspector({ path }: { path: EditorPath }) {
  const { document } = useRows();
  const node = valueAt(document, path) as Extract<CompositionNode, { type: 'bound-control' }> | undefined;
  if (!node || node.type !== 'bound-control' || node.props?.kind !== 'toggle') return null;
  if (isClimateToggleControlNode(node)) return <ClimateToggleInspector path={path} node={node}/>;
  if ('binding' in node) return isHumidifierBooleanToggle(node)
    ? <ProjectedToggleInspector path={path} node={node as ToggleNodeShape}/> : null;
  return <GenericToggleInspector path={path} node={node}/>;
}
