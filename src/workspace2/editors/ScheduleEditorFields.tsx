import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { scheduleLegacyBlockerKey, type ScheduleEditorProps } from '../../shared/composition/schedule-editor';
import { useRows } from '../rows';
import { SelectMenu } from '../SelectMenu';
import { LabeledRow, Switch, TextInput } from './controls';
import { ActionRow } from './ActionEditor';
import { schemaAt } from '../rows';

export default function ScheduleEditorFields({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows();
  const props = valueAt(document, path) as ScheduleEditorProps;
  const set = (key: keyof ScheduleEditorProps, value: unknown) => onChange(replaceAt(document, [...path, key], value as never));
  return <section aria-label="Schedule editor modes">
    <LabeledRow label="Storage"><SelectMenu label="Storage" value={props.storage ?? 'ha-schedule'} options={[{ value: 'ha-schedule', label: 'Home Assistant schedule' }, { value: 'json', label: 'JSON' }]} onChange={value => { const next = { ...props, storage: value }; if (value === 'json') { delete next.scheduleId; delete next.scheduleEntityId; delete next.enabledEntityId; delete next[scheduleLegacyBlockerKey]; delete next.autoEnableBlockedByEntityId; } else { delete next.json; delete next.timeMode; delete next.overlap; delete next.entryEnabled; } onChange(replaceAt(document, path, next as never)); }}/></LabeledRow>
    {props.storage === 'json' && <><LabeledRow label="Time mode"><SelectMenu label="Time mode" value={props.timeMode ?? 'range'} options={['range', 'point', 'none'].map(value => ({ value, label: value }))} onChange={value => set('timeMode', value)}/></LabeledRow><LabeledRow label="Overlap"><SelectMenu label="Overlap" value={props.overlap ?? 'reject'} options={['reject', 'allow'].map(value => ({ value, label: value }))} onChange={value => set('overlap', value)}/></LabeledRow></>}
    <LabeledRow label="Grouping"><SelectMenu label="Grouping" value={props.grouping ?? 'rules'} options={['rules', 'weekday'].map(value => ({ value, label: value }))} onChange={value => set('grouping', value)}/></LabeledRow>
    <Switch label="Entry names" checked={props.entryNames ?? true} onChange={value => set('entryNames', value)}/>
    <Switch label="Copy to days" checked={Boolean(props.copyToDays)} onChange={value => set('copyToDays', value ? { label: 'Copy to Days', existing: 'keep' } : undefined)}/>
    {props.copyToDays && <LabeledRow label="Existing days"><SelectMenu label="Existing days" value={props.copyToDays.existing} options={['keep', 'replace'].map(value => ({ value, label: value }))} onChange={value => set('copyToDays', { ...props.copyToDays, existing: value })}/></LabeledRow>}
    {props.storage !== 'json' && <LabeledRow label="Auto-enable blocker"><TextInput label="Auto-enable blocker" value={props.autoEnableBlockedByEntityId ?? ''} onCommit={value => set('autoEnableBlockedByEntityId', value || undefined)}/></LabeledRow>}
    <LabeledRow label="Maximum entries"><TextInput label="Maximum entries" number value={String(props.maxEntries ?? '')} onCommit={value => set('maxEntries', value ? Number(value) : undefined)}/></LabeledRow>
    <LabeledRow label="Maximum per day"><TextInput label="Maximum per day" number value={String(props.maxEntriesPerDay ?? '')} onCommit={value => set('maxEntriesPerDay', value ? Number(value) : undefined)}/></LabeledRow>
    {props.storage === 'json' && <><LabeledRow label="JSON source"><TextInput label="JSON source" value={props.json?.value.sourceId ?? ''} onCommit={sourceId => set('json', { value: { type: 'source', sourceId, path: props.json?.value.path ?? ['attributes', 'schedule'] }, saveAction: props.json?.saveAction ?? { type: 'call-service', domain: 'input_text', service: 'set_value', data: { type: 'object', fields: { value: { type: 'control' } } } } })}/></LabeledRow><LabeledRow label="JSON path"><TextInput label="JSON path" value={props.json?.value.path.join('.') ?? ''} onCommit={path => props.json && set('json', { ...props.json, value: { ...props.json.value, path: path.split('.').filter(Boolean) } })}/></LabeledRow><LabeledRow label="JSON format"><SelectMenu label="JSON format" value={props.json?.format ?? 'object'} options={['object', 'string'].map(value => ({ value, label: value }))} onChange={format => props.json && set('json', { ...props.json, format })}/></LabeledRow>{props.json && <ActionRow label="Save action" path={[...path, 'json', 'saveAction']} schema={schemaAt(document, [...path, 'json', 'saveAction'])} optional={false} itemName="Schedule"/>}</>}
  </section>;
}
