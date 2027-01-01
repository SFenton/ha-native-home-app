import { z } from 'zod/v4';
import { MAX_RULE_CASES, operandBase, predicateBase } from './expression';
import { symbol, text } from './slots';
import { identifierSchema } from '../validation';
import { compositionActionSchema } from './schema';

const id = identifierSchema, object = z.strictObject, title = text(240);
const integer = (minimum: number, maximum: number) => z.number().int().min(minimum).max(maximum);
const ruledAction = z.lazy(() => z.union([compositionActionSchema, object({ type: z.literal('conditional'), cases: z.array(object({ when: predicateBase, then: compositionActionSchema })).min(1).max(MAX_RULE_CASES), otherwise: z.union([compositionActionSchema, object({ type: z.literal('none') })]) })]));

const sortKind = z.enum(['text', 'number', 'date']);
const direction = z.enum(['ascending', 'descending']);
const sortKey = object({ value: operandBase, kind: sortKind, direction });
const scalar = z.union([z.string().min(1).max(80), z.number().finite(), z.boolean()]);
const swipeAction = object({ id, label: title, symbol, tone: z.enum(['neutral', 'accent', 'positive', 'caution', 'destructive']), when: predicateBase.optional(), action: ruledAction });
const swipeSide = object({ fullSwipe: z.boolean().optional(), actions: z.array(swipeAction).min(1).max(3) });
export const repeatCollectionProps = {
  layout: z.enum(['list', 'grid', 'horizontal-carousel']).optional(),
  key: z.array(z.string().min(1).max(64)).min(1).max(8).optional(),
  list: object({ style: z.enum(['plain', 'inset-grouped', 'cards']), separators: z.boolean().optional() }).optional(),
  grid: object({ minItemWidth: integer(80, 600), minColumns: integer(1, 4).optional(), maxColumns: integer(1, 8), itemAspectRatio: z.number().min(0.25).max(4).optional() }).optional(),
  carousel: object({ minItemWidth: integer(80, 600), maxItemWidth: integer(80, 600), rows: integer(1, 3).optional(), regularRows: integer(1, 3).optional(), snap: z.enum(['item', 'page']), peek: integer(0, 64).optional(), indicator: z.enum(['none', 'dots', 'pill-dots']).optional(), buttons: z.enum(['never', 'regular-width']).optional(), label: title.optional(), previousLabel: title.optional(), nextLabel: title.optional() }).optional(),
  where: predicateBase.optional(), order: z.array(sortKey).min(1).max(4).optional(),
  sections: object({ by: operandBase, order: z.discriminatedUnion('type', [object({ type: z.literal('first-seen') }), object({ type: z.literal('declared') }), object({ type: z.literal('key'), kind: sortKind, direction })]), values: z.array(object({ key: scalar, title })).min(1).max(32).optional(), showEmpty: z.literal(true).optional(), label: operandBase.optional(), noneText: title.optional(), showCount: z.boolean().optional(), header: z.literal(true).optional() }).optional(),
  search: object({ stateId: id, placeholder: title, clearLabel: title.optional() }).optional(),
  filters: z.array(object({ stateId: id, label: title })).min(1).max(4).optional(),
  sort: object({ stateId: id, label: title, orders: z.array(object({ option: id, keys: z.array(sortKey).min(1).max(4) })).max(12).optional(), reverse: object({ stateId: id, label: title }).optional() }).optional(),
  noMatchText: title.optional(), resetLabel: title.optional(), swipeActions: object({ leading: swipeSide.optional(), trailing: swipeSide.optional() }).optional(),
  checkable: object({ checked: predicateBase, label: operandBase, action: ruledAction, uncheck: ruledAction.optional(), enabledWhen: predicateBase.optional() }).optional(),
  pullToRefresh: z.literal(true).optional(),
};
export type RepeatCollectionProps = { [K in keyof typeof repeatCollectionProps]: z.infer<(typeof repeatCollectionProps)[K]> };
export const repeatChildRole = (props: { placeholder?: unknown; sections?: { header?: true } }, index: number): 'cell' | 'placeholder' | 'header' | undefined =>
  index === 0 ? 'cell' : props.placeholder ? index === 1 ? 'placeholder' : index === 2 && props.sections?.header ? 'header' : undefined : index === 1 && props.sections?.header ? 'header' : undefined;
export const repeatChildCount = (props: { placeholder?: unknown; sections?: { header?: true } }) => 1 + (props.placeholder ? 1 : 0) + (props.sections?.header ? 1 : 0);
export type RepeatHost = 'page' | 'inline' | 'strip';
export function repeatHost(surface: { children?: readonly unknown[] }, node: { props: { layout?: string; key?: unknown[] }; layout?: { foldSide?: unknown } }): RepeatHost {
  if (node.props.layout === 'horizontal-carousel') return 'strip';
  const children = surface.children ?? [];
  const scrolling = children.filter(child => child && typeof child === 'object' && 'type' in child && (child.type === 'collection' || child.type === 'repeat' && 'props' in child && child.props && typeof child.props === 'object' && 'layout' in child.props && (child.props.layout === 'list' || child.props.layout === 'grid')) && 'layout' in child && (!child.layout || typeof child.layout !== 'object' || !('foldSide' in child.layout) || !child.layout.foldSide));
  return scrolling.length === 1 && scrolling[0] === node && !node.layout?.foldSide ? 'page' : 'inline';
}
