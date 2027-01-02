import type { FormFlow, FormFlowAction, FormFlowCamera } from '../../shared/composition/form-flow';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { Draft } from '../editors/draft';
import { useDraftDocument } from '../editors/draft';
import { TextInput, Switch } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';
import ConditionField from '../expr/ConditionField';
import { FormFlowScopeProvider } from './scope';
import ActionList from './ActionList';
import CameraFields from './CameraFields';

const newCamera = (type: FormFlowCamera['type'], run: FormFlowAction[]): FormFlowCamera => type === 'detect'
  ? { type, formats: ['org.iso.QRCode'], cooldownMs: 800, onValue: run }
  : { type, maxSide: 1600, quality: 0.8, shutterLabel: 'Capture', onCapture: run };
export function editRowControls(existing: NonNullable<FormFlow['steps'][number]['groups'][number]['fields'][number]['repeat']>['fields'] | undefined, text: string) {
  return text.split('\n').filter(Boolean).map((line, index) => {
    const [key, label, control] = line.split(':');
    const previous = existing?.find(field => field.key === key) ?? existing?.[index];
    return { ...previous, key, label: label || key, control: (control ?? 'text') as NonNullable<FormFlow['steps'][number]['groups'][number]['fields'][number]['repeat']>['fields'][number]['control'] };
  });
}

export default function FieldPage({ draft, flow, nodeId, path }: {
  draft: Draft; flow: FormFlow; nodeId: string; path: EditorPath;
}) {
  const document = useDraftDocument(draft);
  const field = path.reduce<unknown>((value, key) => value !== null && typeof value === 'object'
    ? (value as Record<string | number, unknown>)[key as string | number] : undefined, document);
  const value = field as FormFlow['steps'][number]['groups'][number]['fields'][number] | undefined;
  if (!value) return null;
  const set = (next: typeof value) => draft.set(replaceAt(draft.get(), path, next));
  const firstRun: FormFlowAction[] = flow.operations?.[0] ? [{ type: 'run', operation: flow.operations[0].id }] : [];
  const setCamera = (camera: FormFlowCamera) => {
    // A photo goes to an operation, so its field is named by id and binds no key.
    const { key, ...rest } = value;
    set({ ...rest, ...(camera.type === 'photo' ? { id: value.id ?? 'photo' } : { key: key ?? flow.draft[0]?.key }), control: 'camera', camera });
  };
  return <FormFlowScopeProvider flow={flow} nodeId={nodeId}>
    <div className="w2-editor-section" data-testid="form-flow-field-page">
      <div className="w2-picker-row"><span className="w2-row-label">Label</span>
        <TextInput label="Label" value={value.label} onCommit={label => set({ ...value, label })}/></div>
      <div className="w2-picker-row"><span className="w2-row-label">Control</span>
        <SelectMenu label="Control" value={value.control} options={[
          'text', 'multiline', 'number', 'toggle', 'choice', 'date', 'time', 'percent', 'segmented',
          'date-presets', 'button', 'note', 'camera', 'string-list', 'weekday-select', 'repeating-group', 'attachments',
        ].map(control => ({ value: control, label: control }))} onChange={control => {
          const nextControl = control as typeof value.control;
          if (nextControl === 'camera') setCamera(value.camera ?? newCamera('detect', firstRun));
          else { const { camera: _camera, key: _key, ...rest } = value; set({ ...rest, ...(nextControl === 'attachments' ? { id: value.id ?? 'files' } : { key: _key ?? flow.draft[0]?.key }), control: nextControl }); }
        }}/></div>
      {value.control !== 'button' && value.control !== 'note' && value.control !== 'attachments' && value.camera?.type !== 'photo' &&
        <div className="w2-picker-row"><span className="w2-row-label">Draft Key</span>
          <SelectMenu label="Draft Key" value={value.key ?? ''} options={flow.draft.map(item => ({ value: item.key, label: item.key }))}
            onChange={key => set({ ...value, key })}/></div>}
      <Switch label="Required" checked={Boolean(value.required)} onChange={required => set({ ...value, required })}/>
      {value.control === 'string-list' && <><TextInput label="Add label" value={value.list?.addLabel ?? 'Add'} onCommit={addLabel => set({ ...value, list: { ...value.list, addLabel } })}/><TextInput label="Empty list text" value={value.list?.emptyText ?? ''} onCommit={emptyText => set({ ...value, list: { addLabel: 'Add', ...value.list, emptyText } })}/></>}
      {value.control === 'repeating-group' && <><TextInput label="Row title" value={value.repeat?.itemTitle ?? 'Row {n}'} onCommit={itemTitle => set({ ...value, repeat: { itemTitle, addLabel: 'Add', removeLabel: 'Remove', fields: [], ...value.repeat } })}/><TextInput label="Add row label" value={value.repeat?.addLabel ?? 'Add'} onCommit={addLabel => set({ ...value, repeat: { itemTitle: 'Row {n}', removeLabel: 'Remove', fields: [], ...value.repeat, addLabel } })}/><TextInput label="Remove row label" value={value.repeat?.removeLabel ?? 'Remove'} onCommit={removeLabel => set({ ...value, repeat: { itemTitle: 'Row {n}', addLabel: 'Add', fields: [], ...value.repeat, removeLabel } })}/><Switch label="Allow reorder" checked={Boolean(value.repeat?.reorder)} onChange={reorder => set({ ...value, repeat: { itemTitle: 'Row {n}', addLabel: 'Add', removeLabel: 'Remove', fields: [], ...value.repeat, reorder } })}/><textarea aria-label="Row controls" value={(value.repeat?.fields ?? []).map(field => `${field.key}:${field.label}:${field.control}`).join('\n')} onChange={event => set({ ...value, repeat: { itemTitle: 'Row {n}', addLabel: 'Add', removeLabel: 'Remove', ...value.repeat, fields: editRowControls(value.repeat?.fields, event.target.value) } })}/></>}
      {value.control === 'attachments' && <><TextInput label="Attachment ID" value={value.id ?? ''} onCommit={id => set({ ...value, key: undefined, id })}/><SelectMenu label="Attachment operation" value={value.attachments?.operation ?? ''} options={(flow.operations ?? []).map(item => ({ value: item.id, label: item.id }))} onChange={operation => set({ ...value, key: undefined, attachments: { sources: ['files'], accept: ['image/*'], maxFiles: 3, maxFileBytes: 1024, addLabel: 'Add', ...value.attachments, operation } })}/><TextInput label="Attachment sources" value={value.attachments?.sources.join(',') ?? 'files'} onCommit={sources => set({ ...value, key: undefined, attachments: { accept: ['image/*'], maxFiles: 3, maxFileBytes: 1024, addLabel: 'Add', operation: '', ...value.attachments, sources: sources.split(',').filter((item): item is 'photos' | 'files' => item === 'photos' || item === 'files') } })}/><TextInput label="Attachment types" value={value.attachments?.accept.join(',') ?? 'image/*'} onCommit={accept => set({ ...value, key: undefined, attachments: { sources: ['files'], maxFiles: 3, maxFileBytes: 1024, addLabel: 'Add', operation: '', ...value.attachments, accept: accept.split(',').filter(Boolean) } })}/><TextInput label="Maximum files" number value={String(value.attachments?.maxFiles ?? 3)} onCommit={maxFiles => set({ ...value, key: undefined, attachments: { sources: ['files'], accept: ['image/*'], maxFileBytes: 1024, addLabel: 'Add', operation: '', ...value.attachments, maxFiles: Number(maxFiles) } })}/><TextInput label="Maximum file bytes" number value={String(value.attachments?.maxFileBytes ?? 1024)} onCommit={maxFileBytes => set({ ...value, key: undefined, attachments: { sources: ['files'], accept: ['image/*'], maxFiles: 3, addLabel: 'Add', operation: '', ...value.attachments, maxFileBytes: Number(maxFileBytes) } })}/><TextInput label="Attachment add label" value={value.attachments?.addLabel ?? 'Add'} onCommit={addLabel => set({ ...value, key: undefined, attachments: { sources: ['files'], accept: ['image/*'], maxFiles: 3, maxFileBytes: 1024, operation: '', ...value.attachments, addLabel } })}/></>}
      <ConditionField label="Only Show When" path={[...path, 'visibleWhen']} place="show" itemName={value.label}/>
      <ConditionField label="Enable When" path={[...path, 'enabledWhen']} place="enable" itemName={value.label}/>
      {value.control === 'button' && <ActionList draft={draft} path={[...path, 'do']} actions={value.do ?? []}
        operations={flow.operations?.map(item => item.id)} steps={flow.steps.map(item => item.id)} draftKeys={flow.draft.map(item => item.key)}/>}
      {value.control === 'date-presets' && <ActionList draft={draft} path={[...path, 'also']} actions={value.also ?? []}
        operations={flow.operations?.map(item => item.id)} steps={flow.steps.map(item => item.id)} draftKeys={flow.draft.map(item => item.key)}/>}
      {value.camera && <CameraFields draft={draft} path={[...path, 'camera']} itemName={value.label} camera={value.camera}
        onChange={setCamera} onType={type => setCamera(newCamera(type, firstRun))} operations={flow.operations?.map(item => item.id)}
        steps={flow.steps.map(item => item.id)} draftKeys={flow.draft.map(item => item.key)}/>}
    </div>
  </FormFlowScopeProvider>;
}
