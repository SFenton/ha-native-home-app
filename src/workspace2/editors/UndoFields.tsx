import type { Draft } from './draft';
import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { Json } from '../../shared/types';
import JsonBlock from './JsonBlock';
import { LabeledRow, TextInput } from './controls';
import { PlainSelect } from '../../ui';

export function UndoFields({ draft, path }: { draft: Draft; path: EditorPath }) {
  const action = valueAt(draft.get(), path) as { undo?: Json };
  const undo = action.undo && typeof action.undo === 'object' && !Array.isArray(action.undo) ? action.undo : undefined;
  const message = undo?.message && typeof undo.message === 'object' && !Array.isArray(undo.message) && undo.message.type === 'literal' && typeof undo.message.value === 'string' ? undo.message.value : '';
  const set = (value: Json | undefined) => draft.set(replaceAt(draft.get(), [...path, 'undo'], value));
  return <div data-testid="action-undo"><button type="button" onClick={() => set(undo ? undefined : { message: { type: 'literal', value: 'Action completed.' }, rollback: true })}>{undo ? 'Remove Undo' : 'Add Undo'}</button>
    {undo && <><LabeledRow label="Undo Message"><TextInput label="Undo Message" value={message} maxLength={80} onCommit={value => set({ ...undo, message: { type: 'literal', value } })}/></LabeledRow>
      <LabeledRow label="Undo Label"><TextInput label="Undo Label" value={typeof undo.label === 'string' ? undo.label : 'Undo'} maxLength={24} onCommit={label => set({ ...undo, label })}/></LabeledRow>
      <LabeledRow label="Undo Duration"><TextInput label="Undo Duration" number min={3000} max={30000} value={String(typeof undo.durationMs === 'number' ? undo.durationMs : 5000)} onCommit={value => { const durationMs = Number(value); if (Number.isInteger(durationMs) && durationMs >= 3000 && durationMs <= 30000) set({ ...undo, durationMs }); }}/></LabeledRow>
      <LabeledRow label="Undo Mode"><PlainSelect label="Undo Mode" value={'rollback' in undo ? 'rollback' : 'action'} options={[{ value: 'rollback', label: 'Roll back local changes' }, { value: 'action', label: 'Run an action' }]} onChange={mode => { const { rollback: _rollback, action: _action, ...rest } = undo; set(mode === 'rollback' ? { ...rest, rollback: true } : { ...rest, action: { steps: [{ type: 'set-local', stateId: '', value: { type: 'boolean', value: true } }] } }); }}/></LabeledRow>
      <JsonBlock label="Undo" value={undo} onChange={set}/></>}
  </div>;
}
