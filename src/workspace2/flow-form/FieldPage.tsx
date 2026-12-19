import type { FormFlow } from '../../shared/composition/form-flow';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { Draft } from '../editors/draft';
import { useDraftDocument } from '../editors/draft';
import { TextInput, Switch } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';
import ConditionField from '../expr/ConditionField';
import { FormFlowScopeProvider } from './scope';
import ActionList from './ActionList';

const symbologies = ['ean-13', 'ean-8', 'upc-e', 'upc-a', 'code-128', 'code-39', 'qr', 'data-matrix'] as const;

type FlowField = FormFlow['steps'][number]['groups'][number]['fields'][number];

export default function FieldPage({ draft, flow, nodeId, path }: {
  draft: Draft; flow: FormFlow; nodeId: string; path: EditorPath;
}) {
  const document = useDraftDocument(draft);
  const field = path.reduce<unknown>((value, key) => value !== null && typeof value === 'object'
    ? (value as Record<string | number, unknown>)[key as string | number] : undefined, document);
  const value = field as FlowField | undefined;
  if (!value) return null;
  const set = (next: typeof value) => draft.set(replaceAt(draft.get(), path, next));
  const nextFieldId = (prefix: string) => {
    const used = new Set(flow.steps.flatMap(step => step.groups.flatMap(group => group.fields)).map(item => item.id ?? item.key));
    let number = typeof path.at(-1) === 'number' ? Number(path.at(-1)) + 1 : 1, id = `${prefix}${number}`;
    while (used.has(id)) id = `${prefix}${++number}`;
    return id;
  };
  const operationIds = flow.operations?.map(item => item.id) ?? [];
  const stepIds = flow.steps.map(item => item.id);
  const draftKeys = flow.draft.map(item => item.key);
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
          const { scanner, capture, do: actions, role, value: fieldValue, presets, also, ...common } = value;
          if (nextControl === 'barcode-scanner') {
            set({ ...common, key: value.key || flow.draft[0].key, control: nextControl, scanner: scanner ?? {
              symbologies: ['ean-13'], cooldownMs: 800,
              onValue: [{ type: 'run', operation: flow.operations?.[0]?.id ?? flow.submit.operation }],
            } });
          } else if (nextControl === 'photo-capture') {
            const { key: _key, ...withoutKey } = common;
            set({ ...withoutKey, id: value.id?.trim() ? value.id : nextFieldId('photo'), control: nextControl, capture: capture ?? {
              maxSide: 1600, quality: 0.8, shutterLabel: 'Capture',
              onCapture: [{ type: 'run', operation: flow.operations?.[0]?.id ?? flow.submit.operation }],
            } });
          } else if (nextControl === 'button') {
            const { key: _key, ...withoutKey } = common;
            set({ ...withoutKey, id: value.id?.trim() ? value.id : nextFieldId('button'), control: nextControl,
              role: role ?? 'default', do: actions?.length ? actions : [{ type: 'submit' }] });
          } else if (nextControl === 'note') {
            const { key: _key, ...withoutKey } = common;
            set({ ...withoutKey, id: value.id?.trim() ? value.id : nextFieldId('note'), control: nextControl,
              value: fieldValue ?? { type: 'literal', value: value.label } });
          } else if (nextControl === 'date-presets') {
            set({ ...common, key: value.key || flow.draft[0].key, control: nextControl,
              presets: presets ?? [{ label: 'Today', add: { days: 0 } }], also: also ?? [] });
          } else set({ ...common, key: value.key || flow.draft[0].key, control: nextControl });
        }}/></div>
      {value.control !== 'button' && value.control !== 'note' && value.control !== 'photo-capture' &&
        <div className="w2-picker-row"><span className="w2-row-label">Draft Key</span>
          <SelectMenu label="Draft Key" value={value.key ?? ''} options={flow.draft.map(item => ({ value: item.key, label: item.key }))}
            onChange={key => set({ ...value, key })}/></div>}
      <Switch label="Required" checked={Boolean(value.required)} onChange={required => set({ ...value, required })}/>
      <ConditionField label="Only Show When" path={[...path, 'visibleWhen']} place="show" itemName={value.label}/>
      <ConditionField label="Enable When" path={[...path, 'enabledWhen']} place="enable" itemName={value.label}/>
      {value.control === 'button' && <>
        <div className="w2-picker-row"><span className="w2-row-label">Role</span>
          <SelectMenu label="Role" value={value.role ?? 'default'}
            options={[{ value: 'default', label: 'Default' }, { value: 'destructive', label: 'Destructive' }]}
            onChange={role => set({ ...value, role: role as 'default' | 'destructive' })}/></div>
        <ActionList draft={draft} path={[...path, 'do']} actions={value.do ?? []}
          operations={operationIds} steps={stepIds} draftKeys={draftKeys} draftDefs={flow.draft} allowBack/>
      </>}
      {value.control === 'date-presets' && <ActionList draft={draft} path={[...path, 'also']} actions={value.also ?? []}
        operations={operationIds} steps={stepIds} draftKeys={draftKeys} draftDefs={flow.draft} allowBack/>}
      {value.control === 'barcode-scanner' && <>
        <div className="w2-picker-row"><span className="w2-row-label">Cooldown (ms)</span>
          <TextInput label="Scanner cooldown" number value={String(value.scanner?.cooldownMs ?? 800)}
            onCommit={raw => {
              const cooldownMs = Number(raw);
              if (Number.isFinite(cooldownMs) && value.scanner) set({ ...value, scanner: { ...value.scanner, cooldownMs } });
            }}/></div>
        <section className="w2-group" aria-label="Symbologies">
          <h3 className="w2-group-title">Symbologies</h3>
          {symbologies.map(symbology => <Switch key={symbology} label={symbology}
            checked={value.scanner?.symbologies.includes(symbology) ?? false} onChange={checked => {
              if (!value.scanner) return;
              const current = value.scanner.symbologies;
              if (!checked && current.length === 1) return;
              const next = checked ? [...new Set([...current, symbology])] : current.filter(item => item !== symbology);
              set({ ...value, scanner: { ...value.scanner, symbologies: next } });
            }}/>)}</section>
        <ConditionField label="Armed When" path={[...path, 'scanner', 'armedWhen']} place="enable" itemName={value.label}/>
        <ActionList draft={draft} path={[...path, 'scanner', 'onValue']}
          actions={value.scanner?.onValue ?? []} operations={operationIds} steps={stepIds}
          draftKeys={draftKeys} draftDefs={flow.draft} allowBack/>
      </>}
      {value.control === 'photo-capture' && <>
        <div className="w2-picker-row"><span className="w2-row-label">Shutter Label</span>
          <TextInput label="Shutter Label" value={value.capture?.shutterLabel ?? ''} maxLength={40}
            onCommit={shutterLabel => value.capture && set({ ...value, capture: { ...value.capture, shutterLabel } })}/></div>
        <ActionList draft={draft} path={[...path, 'capture', 'onCapture']} actions={value.capture?.onCapture ?? []}
          operations={operationIds} steps={stepIds} draftKeys={draftKeys} draftDefs={flow.draft} allowBack/>
      </>}
    </div>
  </FormFlowScopeProvider>;
}
