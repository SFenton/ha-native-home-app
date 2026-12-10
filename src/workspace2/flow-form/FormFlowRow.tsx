import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { isFlowFormProps, type CompositionNode } from '../../shared/composition/schema';
import EditorRow from '../editors/EditorRow';
import { useRows } from '../rowsContext';
import FlowPages from './FlowPages';
import { convertProviderForm } from './flowModel';

export function FormFlowRow({ nodePath, fieldPath, label }: { nodePath: EditorPath; fieldPath: EditorPath; label: string }) {
  const { document, onChange } = useRows();
  const node = valueAt(document, nodePath) as Extract<CompositionNode, { type: 'form' }>;
  if (!isFlowFormProps(node.props)) return <button type="button" className="w2-disclosure-head" data-field-path={fieldPath.join('/')}
    onClick={() => onChange(convertProviderForm(document, nodePath))}>
    <span className="w2-row-label">{label}</span><span className="w2-summary">Make It a Flow</span>
  </button>;
  const flow = node.props.flow;
  const fallback = node.props.fallback;
  return <>
    <EditorRow label={label} title="Flow" summary={`${flow.steps.length} steps · ${(flow.operations ?? []).length} operations`}
      itemName={node.title} document={document} onApply={onChange} path={fieldPath.join('/')}>
      {draft => <FlowPages draft={draft} nodePath={nodePath}/>}
    </EditorRow>
    {!fallback && <button type="button" className="w2-add-row" aria-label="Add Fallback"
      data-field-path={[...fieldPath.slice(0, -1), 'fallback'].join('/')} onClick={() => {
        const fields = flow.steps.flatMap(step => step.groups.flatMap(group => group.fields))
          .filter(field => field.key).slice(0, 32).map(field => ({
            key: field.key!, label: field.label,
            control: ['number', 'toggle', 'date', 'time', 'multiline'].includes(field.control) ? field.control : 'text',
          }));
        onChange(replaceAt(document, [...fieldPath.slice(0, -1), 'fallback'], {
          providerId: 'form-flow-fallback', saveLabel: 'Save', selectionOnly: false, fields: fields.length ? fields
            : [{ key: 'value', label: 'Value', control: 'text' }],
        }));
      }}><span className="w2-row-label">Fallback</span><span className="w2-summary">Add</span></button>}
  </>;
}

export function FormFlowFallbackRow({ nodePath, label }: { nodePath: EditorPath; fieldPath: EditorPath; label: string }) {
  const { document, onChange } = useRows();
  const node = valueAt(document, nodePath) as Extract<CompositionNode, { type: 'form' }>;
  if (!isFlowFormProps(node.props)) return undefined;
  const fallback = node.props.fallback;
  if (!fallback) return undefined;
  return <div className="w2-disclosure-head">
    <span className="w2-row-label">{label}</span>
    <span className="w2-summary">{fallback.fields.length} fields · {fallback.providerId}</span>
    <button type="button" className="w2-link" onClick={() => {
      const props = { ...node.props } as Record<string, unknown>;
      delete props.fallback;
      onChange(replaceAt(document, [...nodePath, 'props'], props));
    }}>Remove Fallback</button>
  </div>;
}
