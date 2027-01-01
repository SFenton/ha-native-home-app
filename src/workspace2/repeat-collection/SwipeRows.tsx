import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { RepeatNode } from '../../shared/composition/schema';
import { useRows } from '../rows';
import { Switch, TextInput } from '../editors/controls';
import { SelectField } from '../../ui';
import { ActionRow } from '../editors/ActionEditor';
import { schemaAt } from '../rows';
import { clean } from './starters';

export function SwipeRows({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows(), node = valueAt(document, path) as RepeatNode;
  if (node?.type !== 'repeat' || !node.props.layout || node.props.layout !== 'list') return null;
  const swipe = node.props.swipeActions;
  const set = (next: RepeatNode['props']['swipeActions']) => onChange(replaceAt(document, [...path, 'props', 'swipeActions'], clean(next) as never), 'repeat-swipe');
  return <>{(['leading', 'trailing'] as const).map(side => <div key={side}><Switch label={`${side === 'leading' ? 'Leading' : 'Trailing'} swipe actions`} checked={Boolean(swipe?.[side])} onChange={on => set({ ...swipe, [side]: on ? { actions: [{ id: side, label: side === 'leading' ? 'Mark' : 'Remove', symbol: { type: 'sf-symbol', name: 'checkmark.circle', rendering: 'canonical', unavailable: 'fallback' }, tone: 'neutral', action: { type: 'back' } }] } : undefined })}/>
    {swipe?.[side] && <><Switch label="Full swipe" checked={Boolean(swipe[side]?.fullSwipe)} onChange={fullSwipe => set({ ...swipe, [side]: { ...swipe[side]!, fullSwipe } })}/>{swipe[side]!.actions.map((action, index) => <div key={index}><TextInput label="Action label" value={action.label} onCommit={label => set({ ...swipe, [side]: { ...swipe[side]!, actions: swipe[side]!.actions.map((entry, at) => at === index ? { ...entry, label } : entry) } })}/><SelectField label="Tone" value={action.tone} options={['neutral', 'accent', 'positive', 'caution', 'destructive'].map(value => ({ value, label: value }))} onChange={tone => set({ ...swipe, [side]: { ...swipe[side]!, actions: swipe[side]!.actions.map((entry, at) => at === index ? { ...entry, tone: tone as typeof entry.tone } : entry) } })}/><ActionRow path={[...path, 'props', 'swipeActions', side, 'actions', index, 'action']} schema={schemaAt(document, [...path, 'props', 'swipeActions', side, 'actions', index, 'action'])} optional={false} itemName={action.label} label="Action"/></div>)}</>}
  </div>)}</>;
}
