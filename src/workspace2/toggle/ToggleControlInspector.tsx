import { useState, type ReactNode } from 'react';
import { isClimateToggleControlNode, type ClimateToggleControlNode, type CompositionDocument, type CompositionNode, type LegacyBoundControlNode } from '../../shared/composition/schema';
import { acceptsClimateToggle } from '../../shared/composition/climate';
import { authoredClimateToggle, climateSourcesFor, climateToggleFrom } from '../../shared/composition/climate-presentation-edit';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { TextField } from '../../ui';
import { SelectMenu } from '../SelectMenu';
import { IconField } from '../pickers/PickerField';
import SourceField from '../pickers/SourceField';
import { useRows } from '../rows';

const Row = ({ children }: { children: ReactNode }) => <div className="w2-row">{children}</div>;
const Group = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="w2-group" aria-label={title}><h3 className="w2-group-title">{title}</h3>{children}</section>;
const climateSources = (document: CompositionDocument) => climateSourcesFor(document, acceptsClimateToggle);
type Start = 'generic' | 'climate';
const starts = [
  { value: 'generic', label: 'Generic Toggle' },
  { value: 'climate', label: 'Climate Switch' },
];

function GenericToggleInspector({ path, node }: { path: EditorPath; node: LegacyBoundControlNode }) {
  const { document, onChange } = useRows();
  const [asking, setAsking] = useState<Start>('generic');
  return <Group title="Start From">
    <Row><span className="w2-row-label">Preset</span><SelectMenu label="Preset" value={asking}
      options={starts} onChange={value => setAsking(value as Start)}/></Row>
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

/** The Toggle inspector's provider-owned path; generic controls never acquire a raw command or a new source. */
export function ToggleControlInspector({ path }: { path: EditorPath }) {
  const { document } = useRows();
  const node = valueAt(document, path) as Extract<CompositionNode, { type: 'bound-control' }> | undefined;
  if (!node || node.type !== 'bound-control' || node.props?.kind !== 'toggle') return null;
  if (isClimateToggleControlNode(node)) return <ClimateToggleInspector path={path} node={node}/>;
  return 'binding' in node ? null : <GenericToggleInspector path={path} node={node}/>;
}
