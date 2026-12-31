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
          'date-presets', 'button', 'note', 'camera',
        ].map(control => ({ value: control, label: control }))} onChange={control => {
          const nextControl = control as typeof value.control;
          if (nextControl === 'camera') setCamera(value.camera ?? newCamera('detect', firstRun));
          else { const { camera: _camera, ...rest } = value; set({ ...rest, control: nextControl }); }
        }}/></div>
      {value.control !== 'button' && value.control !== 'note' && value.camera?.type !== 'photo' &&
        <div className="w2-picker-row"><span className="w2-row-label">Draft Key</span>
          <SelectMenu label="Draft Key" value={value.key ?? ''} options={flow.draft.map(item => ({ value: item.key, label: item.key }))}
            onChange={key => set({ ...value, key })}/></div>}
      <Switch label="Required" checked={Boolean(value.required)} onChange={required => set({ ...value, required })}/>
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
