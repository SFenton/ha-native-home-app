import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { PickerRow } from '../pickers/PickerField';
import { useRows } from '../rowsContext';
import { useWorkspaceData } from '../pickers/WorkspaceData';
import { starterRecordsFlow } from '../add/repeat';
import { useDataActions } from './dataActions';
import { flowById, flowSources } from './flow';
import { type RepeatNode, type RepeatProps } from '../../shared/composition/schema';

/**
 * "Repeat over": the source whose records a repeat draws, a Records flow or a named set from Weather.
 */
export function RecordsFromRow({ path, label }: { path: EditorPath; label: string }) {
  const { document, onChange } = useRows();
  const { openFlow } = useDataActions();
  const { entities } = useWorkspaceData();
  const node = valueAt(document, path) as RepeatNode | undefined;
  if (!node) return null;
  const id = node.props?.providerId ?? '';
  const flows = flowSources(document).filter(source => source.inputs.output.kind === 'records');
  const flow = flowById(document, id);
  const propsFor = (providerId: string): RepeatProps => ({ ...node.props, providerId });
  const set = (value: string) => onChange(replaceAt(document, [...path, 'props'], propsFor(value)));
  const second = flow ? `Data Flow · ${flow.inputs.output.kind === 'records' ? `${flow.inputs.output.max} records at most` : 'Output is not Records'}` : undefined;
  const primary = flow?.inputs.title ?? <span className="w2-placeholder">Choose</span>;
  return <>
    <PickerRow label={label} title={label} path="props/providerId" stacked primary={primary} secondary={second}>
      {close => <div className="w2-picker-page">
        {flows.length > 0 && <section aria-label="Data Flows"><h3 className="w2-group-title">Data Flows</h3><ul className="w2-list">{flows.map(source =>
          <li key={source.id}><button type="button" className="w2-list-row" aria-pressed={source.id === id} onClick={() => { set(source.id); close(); }}>{source.inputs.title}</button></li>)}</ul></section>}
        <button type="button" className="w2-list-row" onClick={() => {
          const made = starterRecordsFlow(entities[0]?.entityId);
          onChange(replaceAt({ ...document, dataSources: [...document.dataSources, made] }, [...path, 'props'], propsFor(made.id))); close();
        }}>New Data Flow…</button>
      </div>}
    </PickerRow>
    {flow && <div className="w2-list-edit"><button type="button" onClick={() => openFlow(flow.id)}>Edit Data Flow</button></div>}
  </>;
}
