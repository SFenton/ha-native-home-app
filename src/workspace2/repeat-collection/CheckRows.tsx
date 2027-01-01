import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { RepeatNode } from '../../shared/composition/schema';
import { useRows } from '../rows';
import { Switch } from '../editors/controls';
import { ActionRow } from '../editors/ActionEditor';
import { schemaAt } from '../rows';
import { removeWithUndo } from './starters';

export function CheckRows({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows(), node = valueAt(document, path) as RepeatNode;
  if (node?.type !== 'repeat' || node.props.layout !== 'list') return null;
  const check = node.props.checkable;
  const set = (next: RepeatNode['props']['checkable']) => onChange(replaceAt(document, [...path, 'props', 'checkable'], next as never), 'repeat-check');
  return <><Switch label="Check off" checked={Boolean(check)} onChange={on => set(on ? { checked: { type: 'compare', op: 'eq', left: { type: 'item', path: ['checked'] }, right: { type: 'literal', value: true } }, label: { type: 'item', path: ['title'] }, action: { type: 'back' } } : undefined)}/>
    {check && <><button type="button" onClick={() => set(removeWithUndo(node.props.providerId))}>Remove with Undo</button><ActionRow path={[...path, 'props', 'checkable', 'action']} schema={schemaAt(document, [...path, 'props', 'checkable', 'action'])} optional={false} itemName={node.title} label="Mark done"/><ActionRow path={[...path, 'props', 'checkable', 'uncheck']} schema={schemaAt(document, [...path, 'props', 'checkable', 'uncheck'])} optional itemName={node.title} label="Uncheck action"/></>}
  </>;
}
