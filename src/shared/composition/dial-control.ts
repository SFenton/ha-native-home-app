import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import { callServiceSchema, operandBase, predicateSchema, type Operand } from './expression';
import { conditional, symbol, text, textValue } from './slots';
import { DIAL_CONTROL_MAX_STEPS, DIAL_CONTROL_MAX_TICKS } from './dial-control-math';
import { bedScopeSchema } from './bedroom';
import { commitPolicySchema } from './continuous-commit';

/**
 * A dial control (`sh.dial-control@1`): the thermostat's ring made a control anyone can author. One or two stoppers sit on a ring of fixed shape (270 degrees from
 * 135 degrees), each writing a value; a rule between two says whether they may pass each other and how far they stay apart; each may have a lowest and a highest.
 * What a release sends is one call for the dial, or one call per stopper. Its arithmetic is `dial-control-math.ts`; the thermostat's own kind
 * (`climate-control` kind `dial`) is unchanged and not an alias of this.
 *
 * The schema lives here, apart from `schema.ts`, and takes the ink schema from it, so that module can use it without a cycle.
 */
const object = z.strictObject;
const id = identifierSchema;
const integer = (minimum: number, maximum: number) => z.number().int().min(minimum).max(maximum);

/** The word a stopper's id may not be: it names the reading in `center.value.shows`. */
export const READING_ID = 'reading';
/** The one token the texts of a stopper and of a failure may hold. */
export const VALUE_TOKEN = 'value';
export const DIAL_TEMPERATURE_COMMAND_CAPABILITY = 'sh.dial-temperature-command@1';
export const DIAL_SYSTEM_INK_CAPABILITY = 'sh.dial-system-ink@1';
export const DIAL_CAPTION_CONTEXT_CAPABILITY = 'sh.dial-caption-context@1';
export const DIAL_BED_SIDE_TARGET_CAPABILITY = 'sh.dial-bed-side-target@1';
export const DIAL_HUMIDIFIER_NUMBER_CAPABILITY = 'sh.dial-humidifier-number@1';

const stopperCaption = object({
  type: z.literal('stopper-values'),
  icon: symbol.optional(),
  context: object({ current: text(240), unknownCurrent: text(240), setpoints: text(240) }).optional(),
});

/** A context template inserts exactly one formatted value, never a service operand. */
export function captionTemplateProblem(value: string): 'invalid_reference' | 'invalid_value' | undefined {
  const parts = value.split('{value}');
  if (parts.some(part => /[{}]/.test(part))) return 'invalid_reference';
  if (parts.length !== 2) return 'invalid_value';
}

const systemInk = object({
  type: z.literal('system-ink'),
  role: z.literal('secondary'),
});

/** A fixed ink, or one chosen by rule (`sh.rules@1`: the first case that holds, else `otherwise`). */
const ruled = <T extends z.ZodType>(ink: T) => z.union([ink, conditional(ink)]);

/** Builds the props schema of the node over the document's ink schema. */
export function dialControlStopperSchema<Ink extends z.ZodType>(ink: Ink) {
  const dialInk = z.union([ink, systemInk]);
  const ruledInk = ruled(dialInk);
  return object({
    id,
    /** A number; missing or unreadable, the stopper is not drawn. */
    value: operandBase,
    /** What VoiceOver says for the handle: "Hall heat to". */
    label: textValue(240, false),
    /** The spoken value; `{value}` is the number. Absent, VoiceOver says the number and the unit. */
    spokenValue: text(240).optional(),
    ink: ruledInk,
    trail: z.enum(['none', 'from-start', 'to-end']).optional(), trailInk: ruledInk.optional(),
    limit: object({ min: operandBase.optional(), max: operandBase.optional() }).optional(),
    /** The per-stopper form: only this stopper's call is sent; inside it a bare `control` is this stopper's value. */
    action: callServiceSchema.optional(),
  });
}

/** Builds the legacy authored props schema of the node over the document's ink schema. */
export function dialControlPropsSchema<Ink extends z.ZodType>(ink: Ink) {
  const dialInk = z.union([ink, systemInk]);
  const ruledInk = ruled(dialInk);
  return object({
    range: object({ min: z.number(), max: z.number(), step: z.number().min(0.01) }),
    size: z.enum(['page', 'modal', 'compact']),
    stoppers: z.array(dialControlStopperSchema(ink)).min(1).max(2),
    temperatureCommand: object({ sourceId: id }).optional(),
    commit: commitPolicySchema.optional(),
    between: object({ rule: z.enum(['free', 'stop']), gap: operandBase.optional() }).optional(),
    reading: object({ value: operandBase, ink: ruledInk }).optional(),
    bands: z.array(object({ from: z.number(), to: z.number(), ink })).max(4).optional(),
    ticks: object({ every: z.number().positive() }).optional(),
    center: object({
      top: textValue(240, true).optional(),
      value: object({ shows: z.union([z.literal(READING_ID), id]), fractionDigits: integer(0, 2), unit: text(8, true) }),
      caption: z.union([z.literal('stoppers'), stopperCaption, textValue(240, true)]).optional(),
    }),
    dimmedWhen: predicateSchema.optional(),
    unavailableText: text(240), failureText: text(240),
    /** Whether a right-to-left layout flips the ring. Absent: it does not, as the thermostat does not. */
    mirrors: z.boolean().optional(),
  });
}

const literalTextValue = object({ type: z.literal('literal'), value: text(240) });
/** The exact provider-owned binding a Bed target projects onto a generic dial. */
export const bedSideDialControlBindingSchema = object({
  projection: z.literal('bed-side-target@1'), sourceId: id,
});
/** The closed set of copy a Bed target dial owns; provider reads supply range, value, state and release behavior. */
export const bedSideDialControlPropsSchema = object({
  size: z.enum(['page', 'modal', 'compact']),
  stoppers: z.tuple([object({ id: z.literal('target'), label: literalTextValue })]),
  scope: bedScopeSchema,
  unavailableText: text(240),
  failureText: text(240),
});
/** The projected dial's spoken readout is an authored literal only. */
export const bedSideDialControlA11ySchema = object({ label: literalTextValue });
export const humidifierDialControlCommandSchema = z.string().pipe(z.enum(['mist', 'target-humidity']));
export type HumidifierDialControlCommand = z.infer<typeof humidifierDialControlCommandSchema>;
/** The exact Humidifier provider owned by a numeric dial projection. */
export const humidifierDialControlBindingSchema = object({
  projection: z.literal('humidifier-number@1'), sourceId: id, command: humidifierDialControlCommandSchema,
});
/** The copy a Humidifier dial consumes. Command-specific fields are checked with the binding command. */
export const humidifierDialControlLabelsSchema = object({
  action: text(240), loading: text(240), unavailable: text(240), failed: text(240),
  off: text(240).optional(), sleep: text(240).optional(),
  invalidTarget: text(240).optional(), highTarget: text(240).optional(),
  tankFault: text(240).optional(), waterFault: text(240).optional(),
  footnote: text(2000).optional(),
});
/** A Humidifier dial's closed, provider-owned props. The provider supplies range, value, ink and behavior. */
export const humidifierDialControlPropsSchema = object({
  labels: humidifierDialControlLabelsSchema,
  faultFeedback: z.literal('shared').optional(),
  presentation: object({ type: z.enum(['section-heading', 'capsule']) }).optional(),
});
export interface HumidifierDialControlProblem {
  code: 'missing_required' | 'unknown_field' | 'invalid_combination';
  at: string;
}
/** The command-specific copy and opt-ins shared by the schema and legacy Humidifier atoms. */
export function humidifierDialControlProblems(
  command: HumidifierDialControlCommand,
  props: z.infer<typeof humidifierDialControlPropsSchema>,
): HumidifierDialControlProblem[] {
  const out: HumidifierDialControlProblem[] = [];
  const labels = props.labels;
  const required = command === 'mist'
    ? ['off', 'sleep'] as const
    : ['invalidTarget', 'highTarget'] as const;
  const other = command === 'mist'
    ? ['invalidTarget', 'highTarget'] as const
    : ['off', 'sleep'] as const;
  for (const key of required) if (labels[key] === undefined) out.push({ code: 'missing_required', at: `/props/labels/${key}` });
  for (const key of other) if (labels[key] !== undefined) out.push({ code: 'unknown_field', at: `/props/labels/${key}` });
  if (props.faultFeedback !== 'shared') {
    for (const key of ['tankFault', 'waterFault'] as const)
      if (labels[key] === undefined) out.push({ code: 'missing_required', at: `/props/labels/${key}` });
  }
  if (props.presentation && (command !== 'target-humidity' || props.presentation.type !== 'section-heading'))
    out.push({ code: 'invalid_combination', at: '/props/presentation/type' });
  return out;
}
/** A structural problem and where it is, relative to the node (`/props/range/max`). */
export interface DialControlProblem { code: 'invalid_value' | 'limit_exceeded' | 'duplicate_id' | 'missing_required' | 'invalid_combination' | 'invalid_reference'; at: string }

const literalNumber = (operand: Operand | undefined): number | undefined =>
  operand?.type === 'literal' && typeof operand.value === 'number' ? operand.value : undefined;
/** The tokens of a text in braces other than `{value}`, or a brace that does not close: the rule a stopper's spoken value and the failure text follow. */
export function tokenProblem(value: string): 'invalid_reference' | 'invalid_value' | undefined {
  let rest = value;
  for (let open = rest.indexOf('{'); open >= 0; open = rest.indexOf('{')) {
    const close = rest.indexOf('}', open);
    if (close < 0) return 'invalid_value';
    if (rest.slice(open + 1, close) !== VALUE_TOKEN) return 'invalid_reference';
    rest = rest.slice(close + 1);
  }
  return rest.includes('}') ? 'invalid_value' : undefined;
}

/**
 * The rules of a dial control that need no walk of operands. The range is a range and holds at most {@link DIAL_CONTROL_MAX_STEPS} steps; stopper ids are unique
 * and are not `reading`; two stoppers have a `between` and one has none; a gap is only for `stop`, and a literal one is 0 or more and under the range; the call is
 * one for the dial or one on each stopper, never a mix and never none; a limit says a side and a literal pair is in order; the dots are at most
 * {@link DIAL_CONTROL_MAX_TICKS}; a band is a stretch of the range; the middle shows the reading (if there is one) or a stopper of the node; and the tokens are
 * `{value}`. The ring's sweep is not authored, so there is nothing to refuse.
 */
export function dialControlProblems(shape: { props: unknown; action?: unknown }, spoken: { at: string; text: string }[] = []): DialControlProblem[] {
  const out: DialControlProblem[] = [];
  const add = (code: DialControlProblem['code'], at: string) => out.push({ code, at });
  const props = shape.props as {
    range: { min: number; max: number; step: number };
    stoppers: { id: string; value: Operand; action?: unknown; limit?: { min?: Operand; max?: Operand } }[];
    between?: { rule: 'free' | 'stop'; gap?: Operand };
    temperatureCommand?: { sourceId: string };
    reading?: unknown; bands?: { from: number; to: number }[]; ticks?: { every: number }; center: { value: { shows: string; unit: string } };
  };
  const { min, max, step } = props.range, span = max - min;
  if (max <= min) add('invalid_value', '/props/range/max');
  else if (span / step > DIAL_CONTROL_MAX_STEPS + 1e-9) add('limit_exceeded', '/props/range/step');
  const seen = new Set<string>();
  props.stoppers.forEach((stopper, index) => {
    if (stopper.id === READING_ID) add('invalid_value', `/props/stoppers/${index}/id`);
    if (seen.has(stopper.id)) add('duplicate_id', `/props/stoppers/${index}/id`);
    seen.add(stopper.id);
    const limit = stopper.limit;
    if (limit && limit.min === undefined && limit.max === undefined) add('invalid_value', `/props/stoppers/${index}/limit`);
    const lowest = literalNumber(limit?.min), highest = literalNumber(limit?.max);
    if (lowest !== undefined && highest !== undefined && lowest >= highest) add('invalid_value', `/props/stoppers/${index}/limit/max`);
  });
  const two = props.stoppers.length === 2;
  if (two && !props.between) add('missing_required', '/props/between');
  if (!two && props.between) add('invalid_combination', '/props/between');
  if (props.between?.gap !== undefined) {
    if (props.between.rule !== 'stop') add('invalid_combination', '/props/between/gap');
    const gap = literalNumber(props.between.gap);
    if (gap !== undefined && (gap < 0 || gap >= span)) add('invalid_value', '/props/between/gap');
  }
  const own = shape.action !== undefined;
  const given = props.stoppers.filter(stopper => stopper.action !== undefined).length;
  if (props.temperatureCommand) {
    if (own) add('invalid_combination', '/action');
    props.stoppers.forEach(({ action, value }, index) => {
      const at = `/props/stoppers/${index}`;
      if (action !== undefined) add('invalid_combination', `${at}/action`);
      if (value.type !== 'read' || value.from.sourceId !== props.temperatureCommand?.sourceId
          || value.from.path.length !== 1 || value.from.path[0] !== (index === 0 ? 'dialSetpoint' : 'dialHigh') || value.as !== 'number') {
        add('invalid_combination', `${at}/value`);
      }
    });
    if (two && props.between && props.between.rule !== 'stop') add('invalid_combination', '/props/between/rule');
    if (!['°F', '°C'].includes(props.center.value.unit)) add('invalid_combination', '/props/center/value/unit');
  } else if (own) props.stoppers.forEach((stopper, index) => { if (stopper.action !== undefined) add('invalid_combination', `/props/stoppers/${index}/action`); });
  else if (given === 0) add('missing_required', '/action');
  else props.stoppers.forEach((stopper, index) => { if (stopper.action === undefined) add('missing_required', `/props/stoppers/${index}/action`); });
  if (props.ticks && Math.floor(span / props.ticks.every + 1e-9) + 1 > DIAL_CONTROL_MAX_TICKS) add('limit_exceeded', '/props/ticks/every');
  props.bands?.forEach((band, index) => {
    if (band.from >= band.to) add('invalid_value', `/props/bands/${index}/to`);
    if (band.from < min) add('invalid_value', `/props/bands/${index}/from`);
    if (band.to > max) add('invalid_value', `/props/bands/${index}/to`);
  });
  const shows = props.center.value.shows;
  if (shows === READING_ID) { if (!props.reading) add('invalid_combination', '/props/center/value/shows'); }
  else if (!seen.has(shows)) add('invalid_reference', '/props/center/value/shows');
  for (const entry of spoken) { const problem = tokenProblem(entry.text); if (problem) add(problem, entry.at); }
  return out;
}
