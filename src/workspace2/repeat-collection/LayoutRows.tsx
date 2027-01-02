import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import type { RepeatNode } from '../../shared/composition/schema';
import { useRows } from '../rows';
import { SelectField } from '../../ui';
import { flowById } from '../data/flow';
import { elementOf } from '../../shared/composition/pipeline';
import { clean } from './starters';
import { CarouselRows } from '../carousel/CarouselRows';

export function LayoutRows({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows(), node = valueAt(document, path) as RepeatNode;
  if (node?.type !== 'repeat') return null;
  return <><SelectField label="Layout" value={node.props.layout ?? ''} options={[{ value: '', label: 'Stack' }, { value: 'list', label: 'List' }, { value: 'grid', label: 'Grid' }, { value: 'horizontal-carousel', label: 'Carousel' }]} onChange={value => {
    const { layout: _layout, list: _list, grid: _grid, carousel: _carousel, recordSet: _record, ...rest } = node.props;
    const layout = value === 'list' || value === 'grid' || value === 'horizontal-carousel' ? value : undefined;
    const shape = flowById(document, node.props.providerId)?.inputs.schema, item = shape ? elementOf(shape) : undefined;
    const guessed = item?.kind === 'object' ? ['id', 'key', 'entityId'].find(name => item.fields[name] && ['string', 'number', 'boolean'].includes(item.fields[name].shape.kind)) : undefined;
    const props = { ...rest, ...(layout && (node.props.key || guessed) ? { key: node.props.key ?? [guessed!] } : {}), axis: layout === 'horizontal-carousel' ? 'horizontal' : layout ? 'vertical' : node.props.axis, ...(layout ? { layout } : {}), ...(layout === 'list' ? { list: { style: 'plain' } } : layout === 'grid' ? { grid: { minItemWidth: 160, maxColumns: 4 } } : layout === 'horizontal-carousel' ? { carousel: { sizing: { type: 'width', minItemWidth: 160, maxItemWidth: 240 }, snap: 'page' } } : {}) };
    if (layout === 'grid') delete props.swipeActions;
    if (layout === 'horizontal-carousel') for (const key of ['sections', 'checkable', 'swipeActions', 'pullToRefresh', 'loadMore'] as const) delete props[key];
    if (!layout) for (const key of ['key', 'where', 'order', 'sections', 'search', 'filters', 'sort', 'noMatchText', 'resetLabel', 'swipeActions', 'checkable', 'pullToRefresh'] as const) delete props[key];
    if (!layout && (props.limit ?? 0) > (props.loadMore ? 200 : 100)) props.limit = props.loadMore ? 200 : 100;
    const children = !layout && node.props.sections?.header ? node.children.slice(0, node.props.placeholder ? 2 : 1) : node.children;
    onChange(replaceAt(document, path, clean({ ...node, props, children }) as never), 'repeat-layout');
  }}/>{node.props.layout === 'horizontal-carousel' && <CarouselRows path={path} repeat/>}</>;
}
