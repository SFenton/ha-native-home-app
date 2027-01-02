import { z } from 'zod/v4';
import { text } from './slots';
import type { CompositionIssue } from './json';

const integer = (min: number, max: number) => z.number().int().min(min).max(max);
const factor = z.number().gt(0).lte(1);
export const carouselSizingSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('page') }),
  z.strictObject({ type: z.literal('count'), compact: integer(1, 12), regular: integer(1, 12), minimum: integer(1, 12).optional(), scaleByTextSize: z.tuple([factor, factor, factor, factor]).optional() }),
  z.strictObject({ type: z.literal('width'), minItemWidth: integer(44, 600), maxItemWidth: integer(44, 600) }),
]);
export const carouselPresentationFields = {
  sizing: carouselSizingSchema, rows: integer(1, 3).optional(), regularRows: integer(1, 3).optional(),
  snap: z.enum(['item', 'page']), peek: integer(0, 64).optional(), indicator: z.enum(['none', 'dots', 'pill-dots']).optional(),
  buttons: z.enum(['never', 'regular-width']).optional(), buttonPlacement: z.enum(['footer', 'edges']).optional(),
  label: text(240).optional(), previousLabel: text(240).optional(), nextLabel: text(240).optional(),
};
export const carouselPresentationSchema = z.strictObject(carouselPresentationFields);
export type CarouselPresentation = z.infer<typeof carouselPresentationSchema>;
export type CarouselSizing = z.infer<typeof carouselSizingSchema>;

export function checkCarouselOptions(options: CarouselPresentation, at: string, repeat = false): CompositionIssue[] {
  const issues: CompositionIssue[] = [], add = (code: CompositionIssue['code'], path: string) => issues.push({ code, pointer: `${at}/${path}` });
  const { sizing, snap } = options;
  if (sizing.type === 'page') {
    if (repeat) add('invalid_combination', 'sizing/type');
    if (snap !== 'page') add('invalid_combination', 'snap');
    for (const field of ['rows', 'regularRows'] as const) if (options[field] !== undefined) add('invalid_combination', field);
  } else if (sizing.type === 'count') {
    if (sizing.minimum !== undefined && (sizing.minimum > sizing.compact || sizing.minimum > sizing.regular)) add('invalid_value', 'sizing/minimum');
    if (sizing.scaleByTextSize?.some((factor, index, all) => index > 0 && factor > all[index - 1])) add('invalid_value', 'sizing/scaleByTextSize');
  } else if (sizing.minItemWidth > sizing.maxItemWidth) add('invalid_value', 'sizing/minItemWidth');
  if (snap === 'item') for (const field of ['rows', 'regularRows'] as const) if ((options[field] ?? 1) > 1 && !(sizing.type === 'page' && options[field] !== undefined)) add('invalid_combination', field);
  if (options.buttons !== 'regular-width') for (const field of ['buttonPlacement', 'previousLabel', 'nextLabel'] as const) if (options[field] !== undefined) add('invalid_combination', field);
  return issues;
}
