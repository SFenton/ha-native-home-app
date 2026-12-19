import { Plus } from 'lucide-react';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { FormFlow } from '../../shared/composition/form-flow';
import type { Draft } from '../editors/draft';
import { useDraftDocument } from '../editors/draft';
import { TextInput } from '../editors/controls';
import ConditionField from '../expr/ConditionField';
import ValueField from '../expr/ValueField';
import { usePush } from '../kit';
import ActionList from './ActionList';
import GroupPage from './GroupPage';
import { FormFlowScopeProvider } from './scope';

export default function StepPage({ draft, flow, nodeId, path }: {
  draft: Draft; flow: FormFlow; nodeId: string; path: EditorPath;
}) {
  const push = usePush();
  const document = useDraftDocument(draft);
  const step = path.reduce<unknown>((value, key) => value !== null && typeof value === 'object'
    ? (value as Record<string | number, unknown>)[key as string | number] : undefined, document) as FormFlow['steps'][number] | undefined;
  if (!step) return null;
  const set = (next: typeof step) => draft.set(replaceAt(draft.get(), path, next));
  const ids = flow.steps.map(item => item.id), keys = flow.draft.map(item => item.key), ops = flow.operations?.map(item => item.id) ?? [];
  return <FormFlowScopeProvider flow={flow} nodeId={nodeId}>
    <div className="w2-editor-section" data-testid="form-flow-step-page">
      <div className="w2-picker-row"><span className="w2-row-label">Title</span>
        <TextInput label="Step title" value={step.title ?? ''} placeholder={step.id} onCommit={title => set({ ...step, title })}/></div>
      <section className="w2-data-section"><h3 className="w2-group-title">Groups</h3>
        <ol className="w2-data-steps">{step.groups.map((group, index) =>
          <li key={group.id}><button type="button" className="w2-data-step-button" onClick={() => push?.push({
            title: group.title?.type === 'literal' ? String(group.title.value) : group.id,
            body: <GroupPage draft={draft} flow={flow} nodeId={nodeId} path={[...path, 'groups', index]}/>,
          })}><span className="w2-data-num">{index + 1}</span><span className="w2-data-step-text">
            <span className="w2-data-step-name">{group.title?.type === 'literal' ? String(group.title.value) : group.id}</span>
            <span className="w2-data-step-sum">{group.fields.length} fields</span></span></button></li>)}</ol>
        <button type="button" className="w2-expr-add" disabled={step.groups.length >= 8} onClick={() => {
          let number = step.groups.length + 1, id = `group${number}`;
          while (step.groups.some(group => group.id === id)) id = `group${++number}`;
          set({ ...step, groups: [...step.groups, { id, fields: [{ key: keys[0], label: 'New Field', control: 'text' }] }] });
        }}><Plus size={14} aria-hidden/>Add Group</button>
      </section>
      <h3 className="w2-group-title">Primary Action</h3>
      <ValueField label="Primary Label" path={[...path, 'primary', 'label']} kind="text" itemName={step.title ?? step.id}/>
      <ConditionField label="Primary Enable When" path={[...path, 'primary', 'enabledWhen']} place="enable" itemName={step.title ?? step.id}/>
      <ActionList draft={draft} path={[...path, 'primary', 'do']} actions={step.primary.do} stepAction operations={ops} steps={ids}
        draftKeys={keys} draftDefs={flow.draft}/>
      {step.secondary
        ? <><h3 className="w2-group-title">Secondary Action</h3>
            <ValueField label="Secondary Label" path={[...path, 'secondary', 'label']} kind="text" itemName={step.title ?? step.id}/>
            <ConditionField label="Secondary Enable When" path={[...path, 'secondary', 'enabledWhen']} place="enable" itemName={step.title ?? step.id}/>
            <ActionList draft={draft} path={[...path, 'secondary', 'do']} actions={step.secondary.do} stepAction allowBack
              operations={ops} steps={ids} draftKeys={keys} draftDefs={flow.draft}/>
            <button type="button" className="w2-danger" onClick={() => {
              const { secondary: _secondary, ...withoutSecondary } = step; set(withoutSecondary);
            }}>Remove Secondary Action</button></>
        : <button type="button" className="w2-link" onClick={() => {
          const stepIndex = flow.steps.findIndex(item => item.id === step.id);
          const secondary: NonNullable<FormFlow['steps'][number]['secondary']> = stepIndex > 0
            ? { label: { type: 'literal', value: 'Back' }, do: [{ type: 'goto', step: flow.steps[stepIndex - 1].id }] }
            : flow.steps.length > 1
              ? { label: { type: 'literal', value: 'Skip' }, do: [{ type: 'next' }] }
              : { label: { type: 'literal', value: 'Continue' }, do: [{ type: 'submit' }] };
          set({ ...step, secondary });
        }}>Add Secondary Action</button>}
    </div>
  </FormFlowScopeProvider>;
}
