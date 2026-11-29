import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import {
  HUMIDIFIER_CHOICE_PROJECTION, humidifierChoiceCommands, humidifierChoiceValues, type HumidifierChoiceCommand,
} from '../../shared/composition/humidifier-choice';
import {
  isClimateMenusControlNode, isHumidifierChoiceControlNode, type BoundControlNode, type CompositionDocument, type HumidifierChoiceControlNode,
} from '../../shared/composition/schema';
import { acceptsClimateMenus } from '../../shared/composition/climate';
import { climateMenusFrom, climateSourcesFor } from '../../shared/composition/climate-presentation-edit';
import { TextField } from '../../ui';
import { ChoiceRow } from '../SegmentRow';
import { SelectMenu } from '../SelectMenu';
import SourceField from '../pickers/SourceField';
import { useRows } from '../rows';
import { ClimateMenusInspector } from './ClimatePresentationInspector';

type Props = HumidifierChoiceControlNode['props'];
type Start = 'generic' | 'climate-menus' | HumidifierChoiceCommand;
const commandNames = { mode: 'Mode', presets: 'Mist Presets', warm: 'Warm Mist' };
const starts = [{ value: 'generic', label: 'Generic Choice' },
  { value: 'climate-menus', label: 'Thermostat Menus' },
  ...humidifierChoiceCommands.map(value => ({ value, label: `Humidifier ${commandNames[value]}` }))];
const humidifierSources = (document: CompositionDocument) =>
  document.dataSources.filter(source => source.kind === 'model' && source.model === 'humidifier@1');
const faultCopy = {
  tankFault: 'Reinsert the water tank to restore controls.',
  waterFault: 'Refill the tank to restore output controls.',
};
const defaultOptionLabel = (command: HumidifierChoiceCommand, value: string) => command === 'mode'
  ? value === 'Target Humidity' ? 'Auto Humidity' : value
  : command === 'warm' ? ['Off', 'Low', 'Medium', 'High'][Number(value)] : `Level ${value}`;
const Row = ({ children }: { children: ReactNode }) => <div className="w2-row">{children}</div>;
const Group = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="w2-group" aria-label={title}><h3 className="w2-group-title">{title}</h3>{children}</section>;

function StartChoice({ path, node }: { path: EditorPath; node: Exclude<BoundControlNode, { binding: unknown }> }) {
  const { document, onChange } = useRows();
  const [start, setStart] = useState<Start>('generic');
  const command = start === 'generic' || start === 'climate-menus' ? undefined : start;
  return <Group title="Start From">
    <Row><span className="w2-row-label">Preset</span><SelectMenu label="Preset" value={start}
      options={starts} onChange={value => setStart(value as Start)}/></Row>
    {start === 'climate-menus' && <SourceField label="Choose a Thermostat Source" acceptsEntity={false}
      models={climateSourcesFor(document, acceptsClimateMenus)} onPickEntity={() => {}}
      onPickSource={sourceId => onChange(replaceAt(document, path, climateMenusFrom(node, sourceId)))}/>}
    {command && <SourceField label="Choose a Humidifier" acceptsEntity={false} models={humidifierSources(document)}
      onPickEntity={() => {}} onPickSource={sourceId => {
        const values = command === 'presets' ? ['2', '5', '8', '9'] : humidifierChoiceValues[command];
        const projected: HumidifierChoiceControlNode = {
          id: node.id, title: node.title, layout: node.layout, type: 'bound-control',
          binding: { projection: HUMIDIFIER_CHOICE_PROJECTION, sourceId, command },
          props: {
            kind: 'choice', options: values.map(value => ({ value, label: defaultOptionLabel(command, value) })),
            labels: { loading: 'Loading', unavailable: 'Unavailable', failed: "Didn't Respond", ...faultCopy },
          },
        };
        onChange(replaceAt(document, path, projected));
      }}/>}
  </Group>;
}

function ProjectedChoice({ path, node }: { path: EditorPath; node: HumidifierChoiceControlNode }) {
  const { document, onChange } = useRows();
  const { binding, props } = node;
  const { command } = binding;
  const { labels, options } = props;
  const sources = humidifierSources(document);
  const remaining = humidifierChoiceValues[command].filter(value => !options.some(option => option.value === value));
  const setProps = (next: Props) => onChange(replaceAt(document, [...path, 'props'], next));
  const setOptions = (next: Props['options']) => setProps({ ...props, options: next });
  const move = (index: number, offset: number) => {
    const next = [...options];
    const [option] = next.splice(index, 1);
    next.splice(index + offset, 0, option);
    setOptions(next);
  };
  const copy = (key: keyof Props['labels'], title: string, maxLength = 240) => <Row>
    <TextField label={title} value={labels[key] ?? ''} maxLength={maxLength}
      onChange={value => setProps({ ...props, labels: { ...labels, [key]: value } })}/>
  </Row>;
  const setFeedback = (value: string) => {
    if (value === 'shared') {
      setProps({ ...props, faultFeedback: value });
    } else {
      const { faultFeedback: _shared, ...rest } = props;
      void _shared;
      setProps({ ...rest, labels: { ...faultCopy, ...labels } });
    }
  };
  return <>
    <Group title="Humidifier">
      <SourceField label="Humidifier" current={sources.find(source => source.id === binding.sourceId)}
        path={[...path, 'binding', 'sourceId'].join('/')} acceptsEntity={false} models={sources}
        onPickEntity={() => {}} onPickSource={sourceId => onChange(replaceAt(document, [...path, 'binding', 'sourceId'], sourceId))}/>
      <Row><span className="w2-row-label">Command</span><span className="w2-summary">{commandNames[command]}</span></Row>
    </Group>
    <Group title="Choices">
      <ul className="w2-tab-list">{options.map((option, index) => <li className="w2-tab-row" key={option.value}>
        <TextField label={`Label for ${option.value}`} value={option.label} maxLength={80}
          onChange={label => setOptions(options.map(item => item === option ? { ...item, label } : item))}/>
        <button type="button" className="w2-icon-button" aria-label={`Move ${option.label} up`} disabled={index === 0}
          onClick={() => move(index, -1)}><ArrowUp size={16} aria-hidden/></button>
        <button type="button" className="w2-icon-button" aria-label={`Move ${option.label} down`} disabled={index === options.length - 1}
          onClick={() => move(index, 1)}><ArrowDown size={16} aria-hidden/></button>
        <button type="button" className="w2-icon-button" aria-label={`Remove ${option.label}`} disabled={options.length <= 1}
          onClick={() => setOptions(options.filter(item => item !== option))}><Trash2 size={16} aria-hidden/></button>
      </li>)}</ul>
      {remaining.length > 0 && <Row><span className="w2-row-label">Add Choice</span>
        <SelectMenu label="Add Choice" value=""
          options={[{ value: '', label: 'Choose an option' },
            ...remaining.map(value => ({ value, label: defaultOptionLabel(command, value) }))]}
          onChange={value => setOptions([...options, { value, label: defaultOptionLabel(command, value) }])}/>
      </Row>}
    </Group>
    <Group title="Copy">
      {copy('loading', 'Loading')}
      {copy('unavailable', 'Unavailable')}
      {copy('failed', 'Failed')}
      {copy('footnote', 'Footnote', 2000)}
      {props.faultFeedback !== 'shared' && <>{copy('tankFault', 'Tank Fault')}{copy('waterFault', 'Water Fault')}</>}
    </Group>
    <Group title="Feedback">
      <ChoiceRow label="Feedback" value={props.faultFeedback === 'shared' ? 'shared' : 'own'}
        options={[{ value: 'own', label: 'This Control' }, { value: 'shared', label: 'Shared Notice' }]} onChange={setFeedback}/>
    </Group>
  </>;
}

/** Converts a generic Choice only after an existing typed model has been selected. */
export function HumidifierChoiceInspector({ path }: { path: EditorPath }) {
  const { document } = useRows();
  const node = valueAt(document, path) as BoundControlNode | undefined;
  if (node?.type !== 'bound-control' || node.props.kind !== 'choice') return null;
  if (isClimateMenusControlNode(node)) return <ClimateMenusInspector path={path} node={node}/>;
  if (isHumidifierChoiceControlNode(node)) return <ProjectedChoice path={path} node={node}/>;
  return 'binding' in node ? null : <StartChoice path={path} node={node}/>;
}
