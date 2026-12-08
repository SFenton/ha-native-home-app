import { Plus } from 'lucide-react';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { FormFlow } from '../../shared/composition/form-flow';
import type { Draft } from '../editors/draft';
import { useDraftDocument } from '../editors/draft';
import { TextInput } from '../editors/controls';
import ConditionField from '../expr/ConditionField';
import { usePush } from '../kit';
import FieldPage from './FieldPage';
import { FormFlowScopeProvider } from './scope';

export default function GroupPage({ draft, flow, nodeId, path }: {
  draft: Draft; flow: FormFlow; nodeId: string; path: EditorPath;
}) {
  const push = usePush();
  const document = useDraftDocument(draft);
  const group = path.reduce<unknown>((value, key) => value !== null && typeof value === 'object'
    ? (value as Record<string | number, unknown>)[key as string | number] : undefined, document) as FormFlow['steps'][number]['groups'][number] | undefined;
  if (!group) return null;
  const set = (next: typeof group) => draft.set(replaceAt(draft.get(), path, next));
  return <FormFlowScopeProvider flow={flow} nodeId={nodeId}>
    <div className="w2-editor-section">
      <div className="w2-picker-row"><span className="w2-row-label">Title</span>
        <TextInput label="Group title" value={group.title?.type === 'literal' ? String(group.title.value ?? '') : ''} placeholder="None"
          onCommit={title => set({ ...group, title: title ? { type: 'literal', value: title } : undefined })}/></div>
      <ConditionField label="Only Show When" path={[...path, 'visibleWhen']} place="show" itemName={group.id}/>
      <h3 className="w2-group-title">Fields</h3>
      <ol className="w2-data-steps">{group.fields.map((field, index) =>
        <li key={field.id ?? field.key ?? index}><button type="button" className="w2-data-step-button" onClick={() => push?.push({
          title: field.label, body: <GroupFieldPage draft={draft} flow={flow} nodeId={nodeId} path={[...path, 'fields', index]}/>,
        })}><span className="w2-data-num">{index + 1}</span><span className="w2-data-step-text">
          <span className="w2-data-step-name">{field.label}</span><span className="w2-data-step-sum">{field.control}</span>
        </span></button></li>)}</ol>
      <button type="button" className="w2-expr-add" onClick={() => {
        const key = flow.draft[0]?.key;
        if (!key) return;
        set({ ...group, fields: [...group.fields, { key, label: 'New Field', control: 'text' }] });
      }}><Plus size={14} aria-hidden/>Add Field</button>
    </div>
  </FormFlowScopeProvider>;
}

const GroupFieldPage = FieldPage;
