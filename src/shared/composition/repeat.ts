import type { CompositionIssue } from './json';
import type { RepeatNode } from './schema';
import { repeatChildCount } from './repeat-collection';

/**
 * The rules of the `repeat` node (`sh.repeat@1`) that need only the node itself: its paging against its axis and its counts, and its placeholder against its
 * children. What needs the document (the flow it names, the records' shape for `item` paths, nesting) is the compiler's `repeat`. Pointers are absolute
 * (they start at `at`, the node's own pointer).
 */
export const REPEAT_CAPABILITY_NAME = 'repeat';
export const REPEAT_PAGING_OPTIONS = 'repeat-paging-options';
export const REPEAT_PRESENTATION = 'repeat-presentation';
export const usesRepeatPagingOptions = (paging: NonNullable<RepeatNode['props']['paging']>) =>
  paging.sizing !== undefined || paging.buttonPlacement !== undefined || paging.previousLabel !== undefined || paging.nextLabel !== undefined;
export const usesRepeatPresentation = (props: RepeatNode['props']) =>
  props.placeholder?.presentation !== undefined || props.cellMinHeight !== undefined || props.messageMinHeight !== undefined ||
  props.messageStyle !== undefined || props.stalePresentation !== undefined;

/**
 * Checks a repeat's own fields.
 * - `paging` is for a horizontal repeat: a vertical one is not paged (`invalid_combination` at `paging`).
 * - `paging.minimum` is at most `compact` and at most `regular` (`invalid_value`): it is the fewest items a page may shrink to.
 * - `paging.scaleByTextSize` never grows with the text size: each factor is at most the one before (`invalid_value`).
 * - `paging.buttons` of `regular-width` and a `label` are about paging only, so they need `paging` (they sit inside it).
 * - `placeholder` is drawn from the second child: both or neither (`missing_required` at `children` when the count is set and the child is not;
 *   `invalid_combination` at the child when the child has no count).
 */
export function checkRepeat(node: RepeatNode, at: string): { issues: CompositionIssue[] } {
  const issues: CompositionIssue[] = [];
  const add = (code: CompositionIssue['code'], pointer: string) => issues.push({ code, pointer });
  const { paging, placeholder, layout } = node.props;
  const fields = ['key', 'list', 'grid', 'carousel', 'where', 'order', 'sections', 'search', 'filters', 'sort', 'noMatchText', 'resetLabel', 'swipeActions', 'checkable', 'pullToRefresh'] as const;
  if (!layout) for (const field of fields) if (node.props[field] !== undefined) add('invalid_combination', `${at}/props/${field}`);
  if (layout) {
    if (node.props.recordSet) add('invalid_combination', `${at}/props/recordSet`);
    if (paging) add('invalid_combination', `${at}/props/paging`);
    if (node.props.axis !== (layout === 'horizontal-carousel' ? 'horizontal' : 'vertical')) add('invalid_combination', `${at}/props/axis`);
    for (const field of ['list', 'grid', 'carousel'] as const) if (node.props[field] && field !== (layout === 'horizontal-carousel' ? 'carousel' : layout)) add('invalid_combination', `${at}/props/${field}`);
    if (layout === 'grid' && !node.props.grid) add('missing_required', `${at}/props/grid`);
    if (layout === 'horizontal-carousel' && !node.props.carousel) add('missing_required', `${at}/props/carousel`);
    if (node.props.list?.style === 'cards' && node.props.list.separators !== undefined) add('invalid_combination', `${at}/props/list/separators`);
    if (node.props.grid && (node.props.grid.minColumns ?? 1) > node.props.grid.maxColumns) add('invalid_value', `${at}/props/grid/minColumns`);
    if (node.props.carousel) {
      const carousel = node.props.carousel;
      if (carousel.minItemWidth > carousel.maxItemWidth) add('invalid_value', `${at}/props/carousel/minItemWidth`);
      if (carousel.snap === 'item') for (const field of ['rows', 'regularRows'] as const) if ((carousel[field] ?? 1) > 1) add('invalid_combination', `${at}/props/carousel/${field}`);
      if (carousel.buttons !== 'regular-width') for (const field of ['previousLabel', 'nextLabel'] as const) if (carousel[field] !== undefined) add('invalid_combination', `${at}/props/carousel/${field}`);
    }
    if (!node.props.key && (node.props.checkable || node.props.swipeActions || node.props.sections || node.props.loadMore || (node.props.limit ?? 0) > 100)) add('missing_required', `${at}/props/key`);
    if (layout === 'horizontal-carousel') for (const field of ['sections', 'checkable', 'swipeActions', 'pullToRefresh', 'loadMore'] as const) if (node.props[field]) add('invalid_combination', `${at}/props/${field}`);
    if (layout === 'grid' && node.props.swipeActions) add('invalid_combination', `${at}/props/swipeActions`);
    if (node.props.swipeActions) {
      const { leading, trailing } = node.props.swipeActions, seen = new Set<string>();
      if (!leading && !trailing) add('missing_required', `${at}/props/swipeActions`);
      for (const field of ['leading', 'trailing'] as const) node.props.swipeActions[field]?.actions.forEach((action, index) => {
        if (seen.has(action.id)) add('duplicate_id', `${at}/props/swipeActions/${field}/actions/${index}/id`); seen.add(action.id);
      });
    }
    if (node.props.sections) {
      const sections = node.props.sections;
      if ((sections.order.type === 'declared' || sections.showEmpty) && !sections.values) add('missing_required', `${at}/props/sections/values`);
      if (sections.header && (sections.showCount !== undefined || sections.label !== undefined)) add('invalid_combination', `${at}/props/sections/${sections.showCount !== undefined ? 'showCount' : 'label'}`);
      const seen = new Set<string>();
      sections.values?.forEach((value, index) => { const key = typeof value.key === 'string' ? `s:${value.key.normalize('NFC')}` : `${typeof value.key}:${value.key}`; if (seen.has(key)) add('invalid_value', `${at}/props/sections/values/${index}/key`); seen.add(key); });
    }
    if (node.props.sort?.reverse && !node.props.sort.orders) add('invalid_combination', `${at}/props/sort/reverse`);
    const hasControls = Boolean(node.props.search || node.props.filters || node.props.sort);
    if (hasControls && !node.props.noMatchText) add('missing_required', `${at}/props/noMatchText`);
    if (!hasControls) for (const field of ['noMatchText', 'resetLabel'] as const) if (node.props[field] !== undefined) add('invalid_combination', `${at}/props/${field}`);
  } else {
    if (node.props.loadMore && node.props.axis !== 'vertical') add('invalid_combination',`${at}/props/loadMore`);
    if ((node.props.limit ?? 100) > (node.props.loadMore ? 200 : 100)) add('limit_exceeded',`${at}/props/limit`);
  }
  if (paging) {
    if (node.props.axis !== 'horizontal') add('invalid_combination', `${at}/props/paging`);
    if (paging.minimum !== undefined && (paging.minimum > paging.compact || paging.minimum > paging.regular)) add('invalid_value', `${at}/props/paging/minimum`);
    const scale = paging.scaleByTextSize;
    if (scale && scale.some((factor, index) => index > 0 && factor > scale[index - 1])) add('invalid_value', `${at}/props/paging/scaleByTextSize`);
    if (paging.buttons !== 'regular-width') for (const key of ['buttonPlacement', 'previousLabel', 'nextLabel'] as const) {
      if (paging[key] !== undefined) add('invalid_combination', `${at}/props/paging/${key}`);
    }
  }
  if (node.children.length < repeatChildCount(node.props)) add('missing_required', `${at}/children`);
  else if (node.children.length > repeatChildCount(node.props)) add(layout || node.children.length > 2 ? 'limit_exceeded' : 'invalid_combination', layout || node.children.length > 2 ? `${at}/children` : `${at}/children/1`);
  return { issues };
}
