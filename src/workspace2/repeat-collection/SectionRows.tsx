import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { RepeatNode } from '../../shared/composition/schema';
import { useRows } from '../rows';
import { Switch, TextInput } from '../editors/controls';
import { SelectField } from '../../ui';
import { createId } from '../../shared/ids';
import { clean } from './starters';

export function SectionRows({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows(), node = valueAt(document, path) as RepeatNode;
  if (node?.type !== 'repeat' || !node.props.layout) return null;
  const sections = node.props.sections;
  const set = (next: NonNullable<RepeatNode['props']['sections']> | undefined) => {
    const props = { ...node.props, sections: next };
    if (!next) delete props.sections;
    let children = node.children;
    if (next?.header && !sections?.header) children = [...children, { id: createId('header'), title: 'Section header', type: 'text', layout: { span: 1 }, props: { value: { type: 'expr', value: { type: 'section', field: 'key' } }, style: 'section-title', unavailableText: 'Unavailable' } }];
    if (!next?.header && sections?.header) children = children.slice(0, node.props.placeholder ? 2 : 1);
    onChange(replaceAt(document, path, clean({ ...node, props, children }) as never), 'repeat-sections');
  };
  return <><Switch label="Sections" checked={Boolean(sections)} onChange={on => set(on ? { by: { type: 'item', path: ['group'] }, order: { type: 'first-seen' } } : undefined)}/>{sections && <>
    <TextInput label="Group by field" value={sections.by.type === 'item' ? sections.by.path.join('.') : ''} onCommit={value => set({ ...sections, by: { type: 'item', path: value.split('.').filter(Boolean) } })}/>
    <SelectField label="Section order" value={sections.order.type} options={['first-seen', 'declared', 'key'].map(value => ({ value, label: value === 'first-seen' ? 'First seen' : value === 'declared' ? 'Declared' : 'Key' }))} onChange={value => set({ ...sections, order: value === 'key' ? { type: 'key', kind: 'text', direction: 'ascending' } : value === 'declared' ? { type: 'declared' } : { type: 'first-seen' } })}/>
    <Switch label="Custom section header" checked={Boolean(sections.header)} onChange={header => set({ ...sections, ...(header ? { header: true } : { header: undefined }) })}/>
    <Switch label="Show count" checked={Boolean(sections.showCount)} onChange={showCount => set({ ...sections, showCount })}/>
    <TextInput label="Other section text" value={sections.noneText ?? 'Other'} onCommit={noneText => set({ ...sections, noneText })}/>
  </>}</>;
}
