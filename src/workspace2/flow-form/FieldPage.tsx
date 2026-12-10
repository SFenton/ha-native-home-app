import type { FormFlow } from '../../shared/composition/form-flow';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { Draft } from '../editors/draft';
import { useDraftDocument } from '../editors/draft';
import { TextInput, Switch } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';
import ConditionField from '../expr/ConditionField';
import { FormFlowScopeProvider } from './scope';
import ActionList from './ActionList';

export default function FieldPage({ draft, flow, nodeId, path }: {
  draft: Draft; flow: FormFlow; nodeId: string; path: EditorPath;
}) {
  const document = useDraftDocument(draft);
  const field = path.reduce<unknown>((value, key) => value !== null && typeof value === 'object'
    ? (value as Record<string | number, unknown>)[key as string | number] : undefined, document);
  const value = field as FormFlow['steps'][number]['groups'][number]['fields'][number] | undefined;
  if (!value) return null;
  const set = (next: typeof value) => draft.set(replaceAt(draft.get(), path, next));
  return <FormFlowScopeProvider flow={flow} nodeId={nodeId}>
    <div className="w2-editor-section" data-testid="form-flow-field-page">
      <div className="w2-picker-row"><span className="w2-row-label">Label</span>
        <TextInput label="Label" value={value.label} onCommit={label => set({ ...value, label })}/></div>
      <div className="w2-picker-row"><span className="w2-row-label">Control</span>
        <SelectMenu label="Control" value={value.control} options={[
          'text', 'multiline', 'number', 'toggle', 'choice', 'date', 'time', 'percent', 'segmented',
          'date-presets', 'button', 'note', 'barcode-scanner', 'photo-capture',
        ].map(control => ({ value: control, label: control }))} onChange={control => {
          const nextControl = control as typeof value.control;
          if (nextControl === 'barcode-scanner') set({
            ...value, control: nextControl, scanner: value.scanner ?? {
              symbologies: ['ean-13'], cooldownMs: 800,
              onValue: flow.operations?.[0] ? [{ type: 'run', operation: flow.operations[0].id }] : [],
            },
          });
          else if (nextControl === 'photo-capture') {
            const { key: _key, ...withoutKey } = value;
            set({ ...withoutKey, id: value.id ?? 'photo', control: nextControl, capture: value.capture ?? {
              maxSide: 1600, quality: 0.8, shutterLabel: 'Capture',
              onCapture: flow.operations?.[0] ? [{ type: 'run', operation: flow.operations[0].id }] : [],
            } });
          } else set({ ...value, control: nextControl });
        }}/></div>
      {value.control !== 'button' && value.control !== 'note' && value.control !== 'photo-capture' &&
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
      {value.control === 'barcode-scanner' && <div className="w2-picker-row"><span className="w2-row-label">Cooldown (ms)</span>
        <TextInput label="Scanner cooldown" number value={String(value.scanner?.cooldownMs ?? 800)}
          onCommit={raw => { const cooldownMs = Number(raw); if (Number.isFinite(cooldownMs)) set({ ...value, scanner: { symbologies: value.scanner?.symbologies ?? ['ean-13'], cooldownMs, onValue: value.scanner?.onValue ?? [] } }); }}/></div>}
      {value.control === 'barcode-scanner' && <ActionList draft={draft} path={[...path, 'scanner', 'onValue']}
        actions={value.scanner?.onValue ?? []} operations={flow.operations?.map(item => item.id)}
        steps={flow.steps.map(item => item.id)} draftKeys={flow.draft.map(item => item.key)}/>}
    </div>
  </FormFlowScopeProvider>;
}
