import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { acceptsClimateMenus, acceptsClimateNotice } from '../../shared/composition/climate';
import { authoredClimateMenus, authoredClimateNotice, climateMenusFrom, climateSourcesFor } from '../../shared/composition/climate-presentation-edit';
import { isClimateMenusControlNode, type BoundControlNode, type InlineAlertNode, type ClimateMenusControlNode, type CompositionNode } from '../../shared/composition/schema';
import { TextField } from '../../ui';
import { IconField } from '../pickers/PickerField';
import { SelectMenu } from '../SelectMenu';
import SourceField from '../pickers/SourceField';
import { useRows } from '../rows';

const Row = ({ children }: { children: ReactNode }) => <div className="w2-row">{children}</div>;
const Group = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="w2-group" aria-label={title}><h3 className="w2-group-title">{title}</h3>{children}</section>;

function PresentationSource({ path, node }: { path: EditorPath; node: InlineAlertNode | ClimateMenusControlNode }) {
  const { document, onChange } = useRows();
  const notice = node.type === 'inline-alert';
  const models = climateSourcesFor(document, notice ? acceptsClimateNotice : acceptsClimateMenus);
  return <Group title={notice ? 'Away Notice' : 'Thermostat Menus'}>
    <SourceField label={notice ? 'Away Status Source' : 'Thermostat Source'} current={models.find(item => item.id === node.binding.sourceId)}
      path={[...path, 'binding', 'sourceId'].join('/')}
      acceptsEntity={false} models={models} onPickEntity={() => {}}
      onPickSource={id => onChange(replaceAt(document, [...path, 'binding', 'sourceId'], id))}/>
    <Row><IconField label="Icon" symbol={node.icon.name} path={[...path, 'icon', 'name'].join('/')}
      onPick={name => onChange(replaceAt(document, [...path, 'icon', 'name'], name))}/></Row>
  </Group>;
}

function ClimateMenusInspector({ path, node }: { path: EditorPath; node: ClimateMenusControlNode }) {
  const { document, onChange } = useRows();
  const { menus } = node.props;
  const menu = (kind: 'modes' | 'fans') => {
    const options = menus[kind];
    const label = kind === 'modes' ? 'modeLabel' : 'fanLabel';
    const title = kind === 'modes' ? 'Mode' : 'Fan';
    const at = [...path, 'props', 'menus'];
    const set = (next: typeof options) => onChange(replaceAt(document, [...at, kind], next));
    const move = (index: number, offset: number) => {
      const next = [...options], [item] = next.splice(index, 1);
      next.splice(index + offset, 0, item);
      set(next);
    };
    const add = () => {
      const used = new Set(options.map(item => item.value));
      let number = 1;
      while (used.has(`option_${number}`)) number++;
      const value = (kind === 'fans' ? ['auto', 'low', 'medium', 'high', 'on'] : ['off', 'auto', 'heat', 'cool', 'heat_cool', 'dry', 'fan_only'])
        .find(value => !used.has(value)) ?? `option_${number}`;
      set([...options, { value, label: value.replace(/_/g, ' '), icon: kind === 'fans' ? 'fan' : 'thermometer.medium', detail: '' }]);
    };
    return <Group title={`${title} Menu`}>
      <Row><TextField label={`${title} Menu Name`} value={menus[label]} maxLength={80}
        onChange={value => onChange(replaceAt(document, [...at, label], value))}/></Row>
      {options.map((option, index) => <fieldset key={index}>
        <legend>{title} Option {index + 1}</legend>
        {(['value', 'label', 'detail'] as const).map(field => <Row key={field}>
          <TextField label={field === 'value' ? 'Home Assistant Value' : field === 'label' ? 'Label' : 'Detail'} value={option[field]}
            maxLength={field === 'detail' ? 2000 : 80}
            onChange={value => onChange(replaceAt(document, [...at, kind, index, field], value))}/>
        </Row>)}
        <Row><IconField label="Option Icon" symbol={option.icon} path={[...at, kind, index, 'icon'].join('/')}
          onPick={icon => onChange(replaceAt(document, [...at, kind, index, 'icon'], icon))}/></Row>
        <div className="w2-tab-row">
          <button type="button" className="w2-icon-button" aria-label={`Move ${title.toLowerCase()} option ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} aria-hidden/></button>
          <button type="button" className="w2-icon-button" aria-label={`Move ${title.toLowerCase()} option ${index + 1} down`} disabled={index === options.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} aria-hidden/></button>
          <button type="button" className="w2-icon-button" aria-label={`Remove ${title.toLowerCase()} option ${index + 1}`} disabled={kind === 'modes' && options.length === 1}
            onClick={() => set(options.filter((_, at) => at !== index))}><Trash2 size={16} aria-hidden/></button>
        </div>
      </fieldset>)}
      <button type="button" className="add-button" disabled={options.length === 64} onClick={add}>Add {title} Option</button>
    </Group>;
  };
  return <>
    <PresentationSource path={path} node={node}/>
    <p className="w2-caption">Only options the thermostat currently supports appear, in the order below.</p>
    {menu('modes')}{menu('fans')}
    <Group title="Copy">
      {(['hint', 'loadingText', 'unavailableText', 'errorText'] as const).map((field, index) => <Row key={field}>
        <TextField label={['Hint', 'Loading', 'Unavailable', 'Failed'][index]} value={node.props[field]} maxLength={field === 'hint' ? 2000 : 240}
          onChange={value => onChange(replaceAt(document, [...path, 'props', field], value))}/>
      </Row>)}
    </Group>
  </>;
}

function StartChoice({ path, node }: { path: EditorPath; node: Exclude<BoundControlNode, { binding: unknown }> }) {
  const { document, onChange } = useRows();
  const [start, setStart] = useState('generic');
  return <Group title="Start From">
    <Row><span className="w2-row-label">Preset</span><SelectMenu label="Preset" value={start} onChange={setStart}
      options={[{ value: 'generic', label: 'Generic Choice' }, { value: 'climate-menus', label: 'Thermostat Menus' }]}/></Row>
    {start === 'climate-menus' && <SourceField label="Choose a Thermostat Source" acceptsEntity={false}
      models={climateSourcesFor(document, acceptsClimateMenus)} onPickEntity={() => {}}
      onPickSource={sourceId => onChange(replaceAt(document, path, climateMenusFrom(node, sourceId)))}/>}
  </Group>;
}

/** Turns a generic Choice into Thermostat Menus only after an existing Climate model has been selected. */
export function ClimateChoiceInspector({ path }: { path: EditorPath }) {
  const { document } = useRows();
  const node = valueAt(document, path) as BoundControlNode | undefined;
  if (node?.type !== 'bound-control' || node.props.kind !== 'choice') return null;
  if (isClimateMenusControlNode(node)) return <ClimateMenusInspector path={path} node={node}/>;
  return 'binding' in node ? null : <StartChoice path={path} node={node}/>;
}

export function ClimateAwayInspector({ path, node }: { path: EditorPath; node: InlineAlertNode }) {
  const { document, onChange } = useRows();
  const fields = [
    ['awayText', 'Away', 2000], ['vacationText', 'Vacation', 2000], ['unknownText', 'Unknown Mode', 240],
    ['unavailableModeText', 'Unavailable Mode', 240], ['reasonFallback', 'No Reason', 2000], ['separator', 'Reason Separator', 80],
  ] as const;
  const noticeAt = [...path, 'props', 'notice'];
  return <>
    <PresentationSource path={path} node={node}/>
    <Group title="Presentation">
      {(['useEffectiveMode', 'isWarning'] as const).map((field, index) => <Row key={field}>
        <label><input type="checkbox" checked={node.props.notice[field]}
          onChange={event => onChange(replaceAt(document, [...noticeAt, field], event.target.checked))}/>
          {['Use Effective Mode', 'Warning Appearance'][index]}</label>
      </Row>)}
    </Group>
    <Group title="Copy">
      <Row><TextField label="Loading" value={node.props.loadingText} maxLength={240}
        onChange={value => onChange(replaceAt(document, [...path, 'props', 'loadingText'], value))}/></Row>
      {fields.map(([field, label, maxLength]) => <Row key={field}>
        <TextField label={label} value={node.props.notice[field]} maxLength={maxLength}
          onChange={value => onChange(replaceAt(document, [...noticeAt, field], value))}/>
      </Row>)}
    </Group>
  </>;
}

export function ClimatePresentationMigration({ path, node }: { path: EditorPath; node: Extract<CompositionNode, { type: 'climate-control' }> }) {
  const { document, onChange } = useRows();
  const kind = node.props.kind;
  if ((kind !== 'hub' && kind !== 'notice') || node.action) return null;
  const accepts = kind === 'hub' ? acceptsClimateMenus : acceptsClimateNotice;
  if (!climateSourcesFor(document, accepts).some(item => item.id === node.props.sourceId)) return null;
  return <Group title={kind === 'hub' ? 'Choice' : 'Inline Alert'}>
    <button type="button" className="add-button" onClick={() => onChange(replaceAt(document, path,
      kind === 'hub' ? authoredClimateMenus(node) : authoredClimateNotice(node)))}>
      {kind === 'hub' ? 'Convert to Choice' : 'Convert to Inline Alert'}
    </button>
  </Group>;
}
