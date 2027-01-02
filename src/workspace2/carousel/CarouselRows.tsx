import type { CarouselPresentation } from '../../shared/composition/carousel';
import type { CompositionNode } from '../../shared/composition/schema';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { useRows } from '../rows';
import { SegmentRow } from '../SegmentRow';
import { TextInput } from '../editors/controls';
import { createId } from '../../shared/ids';
import { duplicateNode, deleteNode, moveNodeBy } from '../nodeActions';
import ConditionField from '../expr/ConditionField';

export function CarouselRows({ path, repeat = false }: { path: EditorPath; repeat?: boolean }) {
  const { document, onChange } = useRows(), node = valueAt(document, path) as CompositionNode;
  if (node?.type !== 'carousel' && node?.type !== 'repeat') return null;
  const options = node.type === 'repeat' ? node.props.carousel : node.props;
  if (!options) return null;
  const set = (next: CarouselPresentation) => onChange(replaceAt(document, repeat ? [...path, 'props', 'carousel'] : [...path, 'props'], next), 'carousel');
  const number = (label: string, value: number | undefined, min: number, max: number, change: (value: number) => void) => <label className="w2-field-row"><span className="w2-field-label">{label}</span><TextInput label={label} value={String(value ?? '')} number min={min} max={max} onCommit={value => { const n = Number(value); if (value !== '' && Number.isInteger(n) && n >= min && n <= max) change(n); }}/></label>;
  const text = (label: string, value: string | undefined, change: (value: string) => void) => <label className="w2-field-row"><span className="w2-field-label">{label}</span><TextInput label={label} value={value ?? ''} onCommit={change}/></label>;
  const sizing = options.sizing;
  const choose = (type: string) => set({ ...options, sizing: type === 'page' ? { type: 'page' } : type === 'count' ? { type: 'count', compact: 6, regular: 9 } : { type: 'width', minItemWidth: 160, maxItemWidth: 240 } });
  return <section className="w2-group" aria-label="Carousel">
    {node.type === 'carousel' && sizing.type === 'page' && <div><h3>Pages</h3>{node.children.map((child, index) => <div key={child.id} className="w2-field-row"><span>{`Page ${index + 1}`}</span><button type="button" onClick={() => onChange(moveNodeBy(document, [...path, 'children', index], -1))} disabled={index === 0}>Up</button><button type="button" onClick={() => onChange(moveNodeBy(document, [...path, 'children', index], 1))} disabled={index === node.children.length - 1}>Down</button><button type="button" onClick={() => onChange(duplicateNode(document, [...path, 'children', index]).document)}>Duplicate</button><button type="button" disabled={node.children.length <= 1} onClick={() => onChange(deleteNode(document, [...path, 'children', index]))}>Remove</button><ConditionField label={`Page ${index + 1} visibility`} path={[...path, 'children', index, 'visibleWhen']} place="show" policy="show" itemName={`Page ${index + 1}`}/></div>)}<button type="button" onClick={() => onChange(replaceAt(document, [...path, 'children'], [...node.children, { id: createId('page'), title: `Page ${node.children.length + 1}`, type: 'stack', layout: { span: 1 }, props: { axis: 'vertical', spacing: { type: 'token', name: 'm' } }, children: [] }]))}>Add Page</button></div>}
    <SegmentRow label="Sizing" value={sizing.type} choices={[...(!repeat ? [{ value: 'page', label: 'Page' }] : []), { value: 'count', label: 'Count' }, { value: 'width', label: 'Width' }]} onPick={choose}/>
    {sizing.type === 'count' && <>{number('Compact', sizing.compact, 1, 12, compact => set({ ...options, sizing: { ...sizing, compact } }))}{number('Regular', sizing.regular, 1, 12, regular => set({ ...options, sizing: { ...sizing, regular } }))}{number('Minimum', sizing.minimum, 1, 12, minimum => set({ ...options, sizing: { ...sizing, minimum } }))}</>}
    {sizing.type === 'width' && <>{number('Minimum item width', sizing.minItemWidth, 44, 600, minItemWidth => set({ ...options, sizing: { ...sizing, minItemWidth } }))}{number('Maximum item width', sizing.maxItemWidth, 44, 600, maxItemWidth => set({ ...options, sizing: { ...sizing, maxItemWidth } }))}</>}
    {number('Rows', options.rows, 1, 3, rows => set({ ...options, rows }))}
    {number('Regular-width rows', options.regularRows, 1, 3, regularRows => set({ ...options, regularRows }))}
    {node.type === 'carousel' && <SegmentRow<string> label="Spacing" value={node.props.spacing.type === 'token' ? node.props.spacing.name : 'custom'} choices={[{ value: 'zero', label: 'None' }, { value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }, { value: 'l', label: 'Large' }]} onPick={value => onChange(replaceAt(document, [...path, 'props', 'spacing'], { type: 'token', name: value }))}/>}
    {number('Peek', options.peek, 0, 64, peek => set({ ...options, peek }))}
    <SegmentRow label="Snap" value={options.snap} choices={[{ value: 'page', label: 'Page' }, { value: 'item', label: 'Item' }]} onPick={snap => set({ ...options, snap })}/>
    <SegmentRow<string> label="Page indicator" value={options.indicator ?? 'none'} choices={[{ value: 'none', label: 'None' }, { value: 'dots', label: 'Dots' }, { value: 'pill-dots', label: 'Pills' }]} onPick={indicator => set({ ...options, indicator: indicator as 'none' | 'dots' | 'pill-dots' })}/>
    <SegmentRow label="Buttons" value={options.buttons ?? 'never'} choices={[{ value: 'never', label: 'Never' }, { value: 'regular-width', label: 'Regular' }]} onPick={buttons => { const { buttonPlacement: _placement, previousLabel: _previous, nextLabel: _next, ...rest } = options; set(buttons === 'regular-width' ? { ...options, buttons } : { ...rest, buttons }); }}/>
    <SegmentRow label="Button placement" value={options.buttonPlacement ?? 'footer'} choices={[{ value: 'footer', label: 'Footer' }, { value: 'edges', label: 'Edges' }]} onPick={buttonPlacement => set({ ...options, buttonPlacement })}/>
    {text('Spoken name', options.label, label => set({ ...options, label }))}
    {text('Previous button name', options.previousLabel, previousLabel => set({ ...options, previousLabel }))}
    {text('Next button name', options.nextLabel, nextLabel => set({ ...options, nextLabel }))}
  </section>;
}
