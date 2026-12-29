import { logicLibrarySchema } from './studio-logic/library-schema';
import { appStateSourceSchema } from './app-state';
import { MAX_RULE_CASES, operandBase, predicateBase } from './expression';
import { pipelineSourceSchema } from './pipeline/schema';
import { z } from 'zod/v4';
import { settingsKinds } from './settings';
import { identifierSchema } from '../validation';
import { localFieldSchema, localValueSchema } from './shell';
import { CLIMATE_AWAY_PROJECTION, CLIMATE_MENUS_PROJECTION, CLIMATE_TOGGLE_PROJECTION, climateMenusSchema, climateNoticeSchema, climatePropsSchema, climateSourceSchema } from './climate';
import { HUMIDIFIER_FAULT_PROJECTION, humidifierFaultBindingSchema, humidifierFaultLabelsSchema, roomDeviceControlSchema, roomDeviceSourceSchema } from './room-devices';
import { bedroomPropsSchema, bedroomSourceSchema, bedroomTileSchemas } from './bedroom';
import { APP_LAUNCH_PROJECTION, appFaceSchema, remoteControlSchema, remoteFeedbackSchema, remoteSourceSchema } from './remote';
import { vacuumControlSchema, vacuumDescriptorSchema, type VacuumControl } from './vacuum';
import { CAMERA_PREVIEW_PROJECTION, cameraInputs, cameraLabels } from './camera';
import { deviceProviderSchemas, deviceControlSchemas } from './device-providers';
import { stateStyleLibrarySchema, stateTileBindingSchema } from './state-styles';
import { callServiceSchema, enabledWhenSchema, predicateSchema, operandSchema, visibilityFields, type EnabledWhen, type WhenUnknown, type Predicate } from './expression';
import { conditional, label, navigationAction, push, read, symbol, symbolSlot, text, textValue } from './slots';
import { swipeSchema } from './tile-swipe';
import { commitPolicySchema, continuousActionSlotSchema } from './continuous-commit';
import { followPolicySchema } from './continuous-follow';
import { stateWordsSchema } from './state-words';
import { gridGroupsSchema } from './grid-groups';
import { avatarLooks, avatarPersonSchema, avatarSizes, badgeSchema, shellProfileSchema } from './profile-badges';
import {
  bedSideDialControlA11ySchema, bedSideDialControlBindingSchema, bedSideDialControlPropsSchema, dialControlPropsSchema, dialControlStopperSchema,
  humidifierDialControlBindingSchema, humidifierDialControlProblems, humidifierDialControlPropsSchema,
} from './dial-control';
import {
  humidifierBooleanBindingSchema, humidifierBooleanProblems, humidifierBooleanPropsSchema,
} from './humidifier-boolean';
import {
  HUMIDIFIER_CHOICE_PROJECTION, humidifierChoiceBindingSchema, humidifierChoiceOptionSchema, humidifierChoicePropsSchema,
  humidifierChoiceValues,
} from './humidifier-choice';
import { HUMIDIFIER_TIMER_PROJECTION, humidifierTimerBindingSchema, humidifierTimerPropsSchema } from './humidifier-timer';
import { foldSideSchema, foldSidesSchema, type FoldSide } from './fold-sides';
import { logicUseBindingsSchema } from './studio-logic/schemas';
import { HUMIDIFIER_ACTIVITIES_PROJECTION } from './humidifier-activities';
import {
  HUMIDIFIER_INFO_PROJECTION, humidifierInfoBindingSchema, humidifierInfoProblems, humidifierInfoPropsSchema,
} from './humidifier-info';
import { formFlowSchema, type FormFlow } from './form-flow';

export { badgeSchema };

const object = z.strictObject;
const id = identifierSchema;
const title = text(240);
/** A nonblank string bounded by the authored UTF-8 byte limit, with the generated editor's character guard as an additional conservative limit. */
const textUtf8 = (maximum: number) => text(maximum).superRefine((value, context) => {
  if (new TextEncoder().encode(value).byteLength <= maximum) return;
  context.addIssue({
    code: 'custom',
    message: `At most ${maximum} UTF-8 bytes`,
    params: { shCode: 'limit_exceeded' },
  });
});
const integer = (minimum: number, maximum: number) => z.number().int().min(minimum).max(maximum);
const empty = object({});
const space = z.discriminatedUnion('type', [
  object({ type: z.literal('token'), name: z.enum(['zero', 'xs', 's', 'm', 'l', 'xl', 'section-header']) }),
  object({ type: z.literal('points'), value: z.number().min(0).max(64) }),
]);
const insets = object({ top: space, leading: space, bottom: space, trailing: space });
const width = z.discriminatedUnion('type', [
  object({ type: z.literal('unbounded') }),
  object({ type: z.literal('points'), value: z.number().min(320).max(1600) }),
]);
const value = (maximum: number, blank: boolean) => z.discriminatedUnion('type', [
  object({ type: z.literal('literal'), value: text(maximum, blank) }), read,
]);
/** A color named by an entity's text, clamped to read; the fallback is required, never an implicit look (`sh.rules@1`). */
const boundColor = <T extends z.ZodType>(fallback: T) => object({ type: z.literal('bound-color'), value: operandBase, fallback });
const badgeField = { badge: badgeSchema.optional() };
const domainAction = object({
  type: z.literal('domain'), sourceId: id, intent: z.literal('power.toggle'), feedback: z.literal('policy'),
  confirmation: z.discriminatedUnion('type', [
    object({ type: z.literal('policy') }),
    object({
      type: z.literal('additional'), style: z.enum(['alert', 'dialog']), title,
      message: text(2000, true).optional(), confirmLabel: title,
      cancelLabel: z.literal('Cancel'), destructive: z.boolean(),
      /** Ask only when this holds (`sh.confirm-when@1`); a condition that cannot be answered asks. */
      when: predicateBase.optional(),
    }),
  ]),
});
const roomPowerAction = domainAction.extend({ icon: symbol.optional() });
/**
 * The navigation the app accepts on Home, weather and climate nodes: the same four actions, except that a presented modal
 * can only be rejected when already shown (`ServerUIHomeShape.homeNavigationAction`), never replaced.
 */
const homeNavigationAction = z.discriminatedUnion('type', [
  push,
  object({ type: z.literal('select-tab'), tabId: id }),
  object({ type: z.literal('present'), modalId: id, arguments: empty, ifPresented: z.literal('reject') }),
  object({ type: z.literal('dismiss-then-push'), destination: push }),
]);
export const compositionActionSchema = z.union([
  navigationAction, domainAction, callServiceSchema,
  object({ type: z.literal('back') }),
  object({ type: z.literal('dismiss'), scope: z.literal('current-modal') }),
  object({ type: z.literal('set-local'), stateId: id, value: localValueSchema }),
]);
export type CompositionAction = z.infer<typeof compositionActionSchema>;
/**
 * An action chosen by rule (`sh.action-rules@1`): the first case whose condition holds runs its action, else `otherwise` (an action or `none`).
 * One level: a case holds a plain action, never another rule.
 */
const conditionalAction = <T extends z.ZodType>(base: T) => object({
  type: z.literal('conditional'),
  cases: z.array(object({ when: predicateBase, then: base })).min(1).max(MAX_RULE_CASES),
  otherwise: z.union([base, object({ type: z.literal('none') })]),
});
/** A slot that takes an action takes the same action chosen by rule. */
const ruled = <T extends z.ZodType>(base: T) => z.union([base, conditionalAction(base)]);
const ruledAction = ruled(compositionActionSchema);
const ruledNavigation = ruled(navigationAction);
const ruledHomeNavigation = ruled(homeNavigationAction);
/** What a slot that takes an action holds: one action, or an action chosen by rule (`sh.action-rules@1`). */
export type CompositionActionSlot = z.infer<typeof ruledAction>;
const groups = z.array(object({
  id, placement: z.enum(['leading', 'trailing']),
  horizontal: z.enum(['separate-circles@1', 'shared@1']), vertical: z.enum(['shared@1', 'separate@1']),
  items: z.array(z.discriminatedUnion('type', [
    object({
      id, type: z.literal('shell-menu'), label, icon: symbol,
      visibility: z.literal('root-when-menu-available'),
    }),
    object({
      id, type: z.literal('button'), label, menuLabel: label, icon: symbol,
      visibility: z.enum(['always', 'root-only']), priority: z.enum(['required', 'normal', 'low']),
      rail: z.enum(['eligible', 'horizontal-only']), badge: badgeSchema,
      action: ruledAction,
    }),
    object({
      id, type: z.literal('shell-header'), visibility: z.enum(['always', 'root-only']),
      quickLinksAction: compositionActionSchema, profileAction: compositionActionSchema,
      /** The look and badge of the Profile button (`sh.shell-profile@1`); absent, the app draws what it draws today. */
      profile: shellProfileSchema.optional(),
    }),
  ])).max(12),
})).max(3);
const toolbar = z.discriminatedUnion('type', [
  object({ type: z.literal('inherit') }),
  object({ type: z.literal('replace'), groups }),
]);
/** A node's `layout`: its width, and (on a page's top-level components only, `sh.fold-sides@1`) the side of the hinge it sits on while the Duo is partly folded. */
const nodeLayout = object({ span: integer(1, 4).optional(), foldSide: foldSideSchema.optional() });
const node = { id, title, layout: nodeLayout, ...visibilityFields };
const infoBox = object({ ...node, type: z.literal('info-box'),
  props: object({ message: textValue(2000, true), tone: z.enum(['neutral', 'success']), unavailableText: label }) });
const climateControlCopy = { hint: text(2000, true), loadingText: title, unavailableText: title, errorText: title };
export const humidifierFaultInlineAlertSchema = object({ id, title, layout: nodeLayout, type: z.literal('inline-alert'), icon: symbol,
  binding: humidifierFaultBindingSchema, props: object({ labels: humidifierFaultLabelsSchema }) });
export const climateAwayInlineAlertSchema = object({
  ...node, type: z.literal('inline-alert'), icon: symbol,
  binding: object({ projection: z.literal(CLIMATE_AWAY_PROJECTION), sourceId: id }),
  props: object({ ...climateControlCopy, notice: climateNoticeSchema }),
});
const inlineAlert = object({
  ...node, type: z.literal('inline-alert'), icon: symbol,
  binding: object({ projection: z.enum([HUMIDIFIER_FAULT_PROJECTION, CLIMATE_AWAY_PROJECTION]), sourceId: id }),
  props: object({
    labels: humidifierFaultLabelsSchema.optional(), notice: climateNoticeSchema.optional(),
    hint: climateControlCopy.hint.optional(), loadingText: title.optional(), unavailableText: title.optional(), errorText: title.optional(),
  }),
}).superRefine((alert, context) => {
  const schema = alert.binding.projection === CLIMATE_AWAY_PROJECTION ? climateAwayInlineAlertSchema : humidifierFaultInlineAlertSchema;
  const parsed = schema.safeParse(alert);
  if (!parsed.success) for (const issue of parsed.error.issues) context.addIssue({ ...issue });
});
export type ClimateAwayInlineAlertNode = z.infer<typeof climateAwayInlineAlertSchema>;
export type HumidifierFaultInlineAlertNode = z.infer<typeof humidifierFaultInlineAlertSchema>;
export type InlineAlertNode = ClimateAwayInlineAlertNode | HumidifierFaultInlineAlertNode;
export const isClimateAwayInlineAlert = (alert: InlineAlertNode): alert is ClimateAwayInlineAlertNode =>
  alert.binding.projection === CLIMATE_AWAY_PROJECTION;
/** The six tones of a readout (`status-pill`): the stored words; the Studio says Neutral, Good, Active, Warning, Problem and Unavailable. */
export const readoutTones = ['neutral', 'ok', 'active', 'warning', 'danger', 'unavailable'] as const;
const readoutTone = z.enum(readoutTones);
const legacyStatusPillPropsSchema = object({ value: textValue(2000, true), detail: textValue(2000, true),
    /** One tone, or one chosen by rule (`sh.rules@1`): the first case that holds, each case a literal tone, else `otherwise`. */
    tone: z.union([readoutTone, conditional(readoutTone)]), unavailableText: label });
const legacyStatusPill = object({ ...node, type: z.literal('status-pill'), icon: symbol,
  props: legacyStatusPillPropsSchema });
export const humidifierInfoStatusPillNodeSchema = object({
  ...node, type: z.literal('status-pill'), icon: symbol,
  binding: humidifierInfoBindingSchema,
  props: humidifierInfoPropsSchema,
}).superRefine(({ props }, context) => {
  for (const problem of humidifierInfoProblems(props)) {
    context.addIssue({ code: 'custom', path: problem.at.split('/').slice(1), message: problem.code,
      params: { shCode: problem.code } });
  }
});
const mixedStatusPillBinding = object({
  projection: z.string().pipe(z.literal(HUMIDIFIER_INFO_PROJECTION)).optional(),
  sourceId: id.optional(),
  info: humidifierInfoBindingSchema.shape.info.optional(),
});
const mixedStatusPillProps = legacyStatusPillPropsSchema.partial().extend({
  labels: humidifierInfoPropsSchema.shape.labels.optional(),
  faultFeedback: humidifierInfoPropsSchema.shape.faultFeedback.optional(),
});
const statusPill = object({
  ...node, type: z.literal('status-pill'), icon: symbol.optional(),
  binding: mixedStatusPillBinding.optional(),
  props: mixedStatusPillProps,
}).superRefine((pill, context) => {
  const projected = pill.binding !== undefined
    || pill.props.labels !== undefined
    || pill.props.faultFeedback !== undefined;
  const parsed = (projected ? humidifierInfoStatusPillNodeSchema : legacyStatusPill).safeParse(pill);
  if (parsed.success) return;
  for (const issue of parsed.error.issues) context.addIssue({ ...issue });
});
export type LegacyStatusPillNode = z.infer<typeof legacyStatusPill>;
export type HumidifierInfoStatusPillNode = z.infer<typeof humidifierInfoStatusPillNodeSchema>;
export type StatusPillNode = LegacyStatusPillNode | HumidifierInfoStatusPillNode;
export const isHumidifierInfoStatusPillNode = (
  node: StatusPillNode,
): node is HumidifierInfoStatusPillNode =>
  'binding' in node && node.binding.projection === HUMIDIFIER_INFO_PROJECTION;
const pagedRowProps = object({ perPage: integer(1, 8), pageLabel: label, showsIndicator: z.boolean() });
const climateNode = object({ ...node, type: z.literal('climate-control'), props: climatePropsSchema, action: homeNavigationAction.optional() });
const bedroomControl = object({ ...node, type: z.literal('bedroom-control'),
  props: z.discriminatedUnion('control', [...bedroomPropsSchema.options, ...bedroomTileSchemas(navigationAction)]) });
const [customLightControl, sprinklerControl] = deviceControlSchemas(compositionActionSchema);
const settingsLink = object({
  ...node, type: z.literal('settings-link'), icon: symbol,
  props: object({ subtitle: text(2000, true), hint: text(240).optional(), showsChevron: z.boolean() }),
  action: navigationAction,
  /** A capsule before the chevron (`sh.badge-nodes@1`). */
  ...badgeField,
});
const accountHeader = object({
  ...node, type: z.literal('account-header'),
  binding: object({ sourceId: id, projection: z.literal('profile-account@1') }),
  props: object({ fallbackName: title, loadingText: title, unavailableText: title }),
});
const bootstrapMessage = object({
  ...node, type: z.literal('bootstrap-message'), icon: symbol,
  props: object({ message: text(2000, true) }),
});
const notificationBanner = object({
  ...node, type: z.literal('notification-permission-banner'),
  props: object({ message: text(2000), enableLabel: label, dismissLabel: label }),
});
const solidFill = object({
  type: z.literal('solid-rgb'), red: integer(0, 255), green: integer(0, 255), blue: integer(0, 255),
});
const standardFill = object({ type: z.literal('standard') });
/**
 * One colour for each appearance (`sh.solid-appearance@1`): `light` when the device is in light mode, `dark` in dark mode. Both are exact colours, so
 * the Studio stays the author of the colour: there is no named family and no adaptive token. Allowed wherever a slot takes an exact colour.
 */
const solidAppearance = object({ type: z.literal('solid-appearance'), light: solidFill, dark: solidFill });
const standardOrSolid = z.discriminatedUnion('type', [standardFill, solidFill, solidAppearance]);
const solidLook = z.discriminatedUnion('type', [solidFill, solidAppearance]);
/** A fill that may follow a rule or an entity's color: standard or exact (one colour or a light and dark pair), a `conditional` of those, or a `bound-color` (`sh.rules@1`). */
const fillSlot = z.discriminatedUnion('type', [standardFill, solidFill, solidAppearance, conditional(standardOrSolid), boundColor(standardOrSolid)]);
/** The same for a slot with no standard look: an exact color or pair, a `conditional` of exact colors, or a `bound-color` whose fallback is exact. */
const solidSlot = z.discriminatedUnion('type', [solidFill, solidAppearance, conditional(solidLook), boundColor(solidLook)]);
/**
 * A Profile Icon (`sh.avatar@1`): the disc of the signed-in person, or of one `person.*` entity, as a node. `title` is the VoiceOver label (and what a
 * `large` icon draws under the disc). It may be blank, which says there is none; the compiler requires one when there is an `action`.
 */
const avatarNode = object({
  ...node, title: text(240, true), type: z.literal('avatar'),
  props: object({
    person: avatarPersonSchema, size: z.enum(avatarSizes).optional(), look: z.enum(avatarLooks).optional(),
    /** The disc's colour: the standard blue, or an exact colour that keeps white initials at 4.5 to 1. */
    fill: z.discriminatedUnion('type', [standardFill, solidFill]).optional(),
  }),
  action: navigationAction.optional(),
  ...badgeField,
});
/**
 * The text styles a node can name, the system's eleven (`sh.text-style@1`). The older six keep their spellings (`body`, `headline`, `caption1`,
 * `subheadline`, `footnote`); `section-title` is the module header look and stays beside them.
 */
export const textSizeStyles = ['large-title', 'title1', 'title2', 'title3', 'headline', 'body', 'callout', 'subheadline', 'footnote', 'caption1', 'caption2'] as const;
/** The text styles `text` accepted before `sh.text-style@1`; any other style needs the id. */
export const baseTextStyles: readonly string[] = ['body', 'headline', 'caption1', 'subheadline', 'footnote', 'section-title'];
/** An exact colour with an opacity (`sh.text-style@1`): the channels as in `solid-rgb`, and `alpha` from 0 (clear) to 1 (opaque). */
const rgbaFill = object({ type: z.literal('rgba'), red: integer(0, 255), green: integer(0, 255), blue: integer(0, 255), alpha: z.number().min(0).max(1) });
/** One colour for each appearance in a slot `sh.text-style@1` adds: each side is a `solid-rgb` or an `rgba`. */
const inkAppearance = object({
  type: z.literal('solid-appearance'),
  light: z.discriminatedUnion('type', [solidFill, rgbaFill]), dark: z.discriminatedUnion('type', [solidFill, rgbaFill]),
});
/**
 * The colour of a slot `sh.text-style@1` adds (a text's ink, a stack's fill, line and border, a shape's fill, a symbol's tint): an exact colour with or
 * without opacity, or one for each appearance. Slots that exist without it keep taking `solid-rgb` and `solid-appearance` of `solid-rgb` only.
 */
export const inkSchema = z.discriminatedUnion('type', [solidFill, rgbaFill, inkAppearance]);
/** How a text is sized and set (`sh.text-style@1`): its weight, whether digits are monospaced, and a point size that scales with Dynamic Type. */
const fontSchema = object({
  weight: z.enum(['ultra-light', 'thin', 'light', 'regular', 'medium', 'semibold', 'bold', 'heavy', 'black']).optional(),
  digits: z.enum(['proportional', 'monospaced']).optional(),
  /** A fixed point size that scales as `relativeTo` does, up to `maxPoints` (a numeral that is 76 points at the default size and never more than 96). */
  scale: object({ points: z.number().min(8).max(160), relativeTo: z.enum(textSizeStyles), maxPoints: z.number().min(8).max(240).optional() }).optional(),
});
const textOverflowModes = ['wrap', 'truncate', 'ticker'] as const;
const textNode = object({
  ...node, type: z.literal('text'),
  props: object({
    value: textValue(16384, true), style: z.enum([...textSizeStyles, 'section-title']), unavailableText: text(16384),
    /** Weight, digits and scaled size over the style (`sh.text-style@1`). */
    font: fontSchema.optional(),
    /** The colour of the words (`sh.text-style@1`). Absent: the style's own ink. */
    ink: inkSchema.optional(),
    /** The most lines, 0 for as many as it needs (`sh.text-style@1`). Absent: as many as it needs. */
    lines: integer(0, 12).optional(),
    align: z.enum(['start', 'center', 'end']).optional(),
    /** Wrap, cut with an ellipsis, or slide; `ticker-wrap` wraps when motion is reduced or at accessibility text sizes. */
    overflow: z.enum([...textOverflowModes, 'ticker-wrap']).optional(),
  }),
});
const alarmAppearance = object({ icon: symbol, fill: solidFill, text: title });
const alarmState = z.enum(['disarmed', 'armed_home', 'armed_away', 'armed_night', 'armed_vacation',
  'armed_custom_bypass', 'triggered', 'arming', 'pending', 'disarming']);
const alarmPanel = object({
  ...node, type: z.literal('alarm-panel'),
  props: object({
    sourceId: id,
    modes: z.array(object({
      state: z.enum(['disarmed', 'armed_home', 'armed_away', 'armed_night']),
      label, hint: title, icon: symbol, fill: solidFill,
    })).min(1).max(4),
    states: z.array(object({ state: alarmState, appearance: alarmAppearance })).max(10),
    fallback: alarmAppearance, subtitle: title, sincePrefix: text(80, true), separator: text(80, true),
    loadingText: title, unavailableText: title, hiddenText: title, errorText: title, pendingText: title,
    confirmation: object({ title, message: text(2000), confirmLabel: title, cancelLabel: z.literal('Cancel') }),
    triggeredWash: solidFill,
  }),
});
const doorTile = object({
  ...node, type: z.literal('door-tile'),
  props: object({
    sourceId: id, kind: z.enum(['lock', 'garage']),
    states: z.array(object({
      state: z.enum(['locked', 'unlocked', 'locking', 'unlocking', 'open', 'jammed', 'closed', 'opening', 'closing']),
      appearance: alarmAppearance, active: z.boolean(), error: z.boolean(),
    })).max(9),
    fallback: alarmAppearance, loadingText: title, unavailableText: title, hiddenText: title, errorText: title,
    sendingOpenText: title, sendingCloseText: title, openLabel: label, closeLabel: label, reverseLabel: label,
  }),
  ...badgeField,
});
const alarmNavigation = object({
  sourceId: id, projection: z.literal('alarm-navigation@1'),
  states: z.array(object({
    state: z.enum(['disarmed', 'armed_home', 'armed_away', 'armed_night', 'armed_vacation',
      'armed_custom_bypass', 'triggered', 'arming', 'pending', 'disarming']),
    appearance: alarmAppearance,
  })).max(10),
  fallback: alarmAppearance, loadingText: title, unavailableText: title, errorText: title, hiddenText: title,
});
const roomVisibility = object({ sourceId: id, states: z.array(text(160)).min(1).max(32) });
/** A title that follows the viewer: the named resident reads `ownTitle`, everyone else `otherTitle`. A viewer who is not known reads the node's own title. */
const personalizationSchema = object({ residentId: id, ownTitle: title, otherTitle: title });
const roomCardProps = object({
  kind: z.enum(['air', 'appliance', 'climate', 'contact', 'fan', 'grill', 'humidifier', 'laundry',
    'light', 'media', 'occupancy', 'power', 'vacuum', 'vent', 'wake-light']),
  showState: z.boolean(), subtitleSourceIds: z.array(id).max(16),
  activeStates: z.array(text(160)).max(32), disabledStates: z.array(text(160)).max(32),
  stateLabels: z.array(object({ state: text(160), label: title })).max(64),
  visibility: roomVisibility.optional(), action: navigationAction.optional(), power: roomPowerAction.optional(),
  alternate: object({ when: roomVisibility, sourceId: id, showState: z.boolean(), subtitleSourceIds: z.array(id).max(16) }).optional(),
  chipSources: object({ aqiSourceId: id.optional(), colorSourceId: id.optional(), alarmSourceId: id.optional(), homeAwaySourceId: id.optional(),
    awaySourceIds: z.array(id).max(16), pluralContacts: z.boolean() }).optional(),
  personalization: personalizationSchema.optional(),
  stateColors: z.array(object({ state: text(160), fill: solidSlot })).max(32).optional(),
  climateActionTone: z.boolean().optional(),
});
const roomCard = object({
  ...node, type: z.literal('room-card'), icon: symbol,
  binding: object({ sourceId: id, projection: z.literal('room-state@1') }), props: roomCardProps, ...badgeField,
});
const roomChip = object({
  ...node, type: z.literal('room-chip'), icon: symbol,
  binding: object({ sourceId: id, projection: z.literal('room-state@1') }), props: roomCardProps, ...badgeField,
});
const roomNavigationGrid = object({
  ...node, type: z.literal('room-navigation-grid'),
  binding: object({ sourceId: id, projection: z.literal('room-navigation@1') }), props: empty,
});
const roomSectionProps = object({
  arrangement: z.enum(['grid', 'lead-row', 'two-column-fill']), leadJoinsAtRegularWidth: z.boolean(),
  visibility: roomVisibility.optional(),
});
const navigationTile = object({
  ...node, type: z.literal('navigation-tile'), icon: symbol,
  props: object({
    family: z.enum(['neutral', 'lights', 'groceries', 'chore-resident-1', 'chore-resident-2', 'chore-unassigned', 'chore-home']),
    selected: z.enum(['navigation-path', 'none']), titleProviderId: id.optional(), subtitle: textValue(2000, true),
    alarm: alarmNavigation.optional(),
    roomVisibility: roomVisibility.optional(),
    presentation: object({
      layout: z.enum(['standard', 'anchored-bottom']), titleLines: integer(0, 2),
      fill: fillSlot,
      bodyHint: text(240).optional(),
    }).optional(),
  }),
  action: ruledNavigation,
  ...badgeField,
});
const actionTile = object({
  ...node, type: z.literal('action-tile'), icon: symbol,
  binding: object({ sourceId: id, projection: z.enum(['power-tile@1', APP_LAUNCH_PROJECTION]) }),
  props: object({
    family: z.enum(['neutral', 'lights', 'occupancy']).optional(), bodyActionId: z.literal('power').optional(),
    actionOrder: z.tuple([z.literal('power')]).optional(), stateText: z.literal('provider').optional(), feedback: z.literal('policy').optional(),
    powerLabels: object({ on: title, off: title }).optional(),
    appFace: appFaceSchema.optional(),
  }),
  action: domainAction.optional(),
  feedback: remoteFeedbackSchema.optional(),
  ...badgeField,
}).superRefine((tile, context) => {
  const issue = (path: string[], code: 'missing_required' | 'unknown_field') =>
    context.addIssue({ code: 'custom', path, message: code, params: { shCode: code } });
  if (tile.binding.projection === APP_LAUNCH_PROJECTION) {
    if (!tile.props.appFace) issue(['props', 'appFace'], 'missing_required');
    if (!tile.feedback) issue(['feedback'], 'missing_required');
    for (const key of ['action', 'badge'] as const) {
      if (tile[key] !== undefined) issue([key], 'unknown_field');
    }
    for (const key of ['family', 'bodyActionId', 'actionOrder', 'stateText', 'feedback', 'powerLabels'] as const) {
      if (tile.props[key] !== undefined) issue(['props', key], 'unknown_field');
    }
  } else {
    if (tile.props.appFace !== undefined) issue(['props', 'appFace'], 'unknown_field');
    if (tile.feedback !== undefined) issue(['feedback'], 'unknown_field');
    if (!tile.action) issue(['action'], 'missing_required');
    for (const key of ['family', 'bodyActionId', 'actionOrder', 'stateText', 'feedback'] as const) {
      if (tile.props[key] === undefined) issue(['props', key], 'missing_required');
    }
  }
});
/** One round button on a state tile (`sh.tile-parts@1`): its label is what VoiceOver reads and is never drawn. A `domain` action is refused by the compiler. */
const tileDisc = object({
  id,
  /** A symbol, or one chosen by a rule or an entity's text (`sh.tile-disc-rules@1`): pause while cleaning, play otherwise. */
  icon: symbolSlot,
  /** Plain words, or a text slot (`sh.tile-disc-rules@1`) that follows a rule or an expression. */
  label: z.union([label, textValue(80, false)]),
  /** The label is followed by the tile's own title for VoiceOver, so "Start" reads "Start Main Floor" (`sh.tile-disc-rules@1`). */
  namesTile: z.boolean().optional(),
  /** While the tile's state reads in progress the button shows the arc and takes no tap, however the change began (`sh.tile-body@1`). */
  holdsProgress: z.boolean().optional(),
  action: ruledAction, ...visibilityFields,
  enabledWhen: enabledWhenSchema.optional(),
});
const statusAppearance = object({ icon: symbolSlot, glyph: solidSlot.optional(), fill: fillSlot });
const statusFaceProps = {
  states: z.array(object({ state: text(80), appearance: statusAppearance, text: title.optional() })).max(32),
  fallback: statusAppearance, announcement: z.enum(['none', 'value-change']),
};
const overviewFaceProps = { ...statusFaceProps, hidesContactSubtitle: z.boolean(), powerSourceId: id.optional() };
/**
 * A tile whose look comes from a state style (`sh.state-style@1`): the entity, the library style it applies by id, its own
 * built-in style (used when the style id is unknown or the device lacks the capability) and per-layer overrides.
 */
const stateTile = object({
  ...node, type: z.literal('state-tile'), icon: symbol.optional(), binding: stateTileBindingSchema, ...badgeField,
  /** The tile's own parts (`sh.tile-parts@1`), each optional and required only when present: a line under the title, a progress fill and up to two buttons. */
  props: object({
    subtitle: textValue(2000, true).optional(),
    glyphPlacement: z.enum(['disc', 'leading']).optional(),
    /** A number from 0 to 1 (clamped); the fill from the leading edge. Anything that is not a number draws no progress. */
    progress: operandSchema.optional(),
    discs: z.array(tileDisc).max(2).optional(),
    /** A tap on the tile itself runs this button (`sh.tile-body@1`); not with a destination. */
    bodyDiscId: id.optional(),
    /** The title the named resident reads, and the one everyone else does (`sh.tile-body@1`). */
    personalization: personalizationSchema.optional(),
    /** Swipe to adjust (`sh.tile-swipe@1`): off unless present. */
    swipe: swipeSchema.optional(),
    /** Copy owned by the native Wake face's separate provider feedback line (`sh.wake-tile-face@1`). */
    providerFeedback: object({ label: title, unavailableText: title }).optional(),
    roomFace: roomCardProps.optional(),
    overviewFace: object({ ...overviewFaceProps, action: ruledHomeNavigation.optional() }).optional(),
    words: stateWordsSchema.optional(),
    openHint: title.optional(),
  }),
  /** Where a tap on the tile goes (`sh.tile-parts@1`). */
  action: navigationAction.optional(),
  /**
   * The exact colour of the tile's icon on a face that is neither filled, an error nor unavailable (`sh.tile-ink@1`): one colour or one for each appearance
   * (`sh.solid-appearance@1`). Absent: the icon stays grey. An unavailable tile ignores it: the icon draws the default grey at 50% opacity.
   */
  glyphTint: solidLook.optional(),
  /** The same slot for the symbols of the tile's buttons on a dark face (`sh.tile-ink@1`). Absent: white. A filled face keeps its black 18% button with a white symbol. */
  discGlyphTint: solidLook.optional(),
  /** Off and unreached ground (`sh.tile-ground@1`). */
  offFill: solidLook.optional(),
  /** Disabled/unavailable ground; absent uses offFill, then the standard ground (`sh.tile-ground@1`). */
  disabledFill: solidLook.optional(),
  /**
   * How the tile sits in a taller grid cell (`sh.tile-ink@1`): `fill` (the default, and what a tile does today) stretches it to the cell; `natural` keeps its own height,
   * top-aligned, while the row stays as tall as its tallest cell (a grid with `equalRowHeights`).
   */
  cellFit: z.enum(['fill', 'natural']).optional(),
  /** Enabled while this holds (`sh.enabled-when@1`): a disabled tile is dimmed and takes no tap. */
  enabledWhen: enabledWhenSchema.optional(),
  /** Each of these, when it holds, overrides the style's class for that face (`sh.tile-look@1`); one that cannot be answered leaves the face to the style. */
  activeWhen: predicateSchema.optional(), filledWhen: predicateSchema.optional(), errorWhen: predicateSchema.optional(),
}).superRefine((tile, context) => {
  const issue = (path: PropertyKey[], code: 'missing_required' | 'unknown_field' | 'unknown_variant') => context.addIssue({
    code: 'custom', path, message: code, params: { shCode: code },
  });
  const wake = tile.binding.projection === 'wake-tile-face@1', room = tile.binding.projection === 'room-state@1';
  const overview = tile.binding.projection === 'status-overview@1';
  const camera = tile.binding.projection === CAMERA_PREVIEW_PROJECTION;
  const projected = tile.binding.projection !== undefined;
  if (projected) {
    for (const key of ['glyphPlacement', 'bodyDiscId', 'personalization'] as const) if (tile.props[key] !== undefined) issue(['props', key], 'unknown_field');
    if (tile.binding.projection === 'tile-face@1') tile.props.discs?.forEach((disc, index) => { if (disc.holdsProgress !== undefined) issue(['props', 'discs', index, 'holdsProgress'], 'unknown_field'); });
  }
  if (projected && tile.props.swipe) {
    for (const key of ['rest', 'zeroWord', 'zeroAction', 'enabledWhen', 'onDragChange', 'onRelease', 'follow'] as const) if (tile.props.swipe[key] !== undefined) issue(['props', 'swipe', key], 'unknown_field');
    if (tile.props.swipe.commit !== 'release') issue(['props', 'swipe', 'commit'], 'unknown_variant');
  }
  if ((overview || camera) && tile.icon !== undefined) issue(['icon'], 'unknown_field');
  if (!overview && !camera && tile.icon === undefined) issue(['icon'], 'missing_required');
  if (camera) {
    if (tile.props.openHint === undefined) issue(['props', 'openHint'], 'missing_required');
    if (tile.action === undefined) issue(['action'], 'missing_required');
    else if (tile.action.type !== 'present') issue(['action', 'type'], 'unknown_variant');
    else if (tile.action.ifPresented !== 'reject') issue(['action', 'ifPresented'], 'unknown_variant');
  } else if (tile.props.openHint !== undefined) issue(['props', 'openHint'], 'unknown_field');
  if (!overview && tile.props.words !== undefined) issue(['props', 'words'], 'unknown_field');
  if ((room || overview) && tile.action !== undefined) issue(['action'], 'unknown_field');
  if (room) {
    if (tile.props.roomFace === undefined) issue(['props', 'roomFace'], 'missing_required');
  } else if (tile.props.roomFace !== undefined) issue(['props', 'roomFace'], 'unknown_field');
  if (overview) {
    if (tile.props.overviewFace === undefined) issue(['props', 'overviewFace'], 'missing_required');
  } else if (tile.props.overviewFace !== undefined) issue(['props', 'overviewFace'], 'unknown_field');
  if (!wake) {
    if (tile.props.providerFeedback !== undefined) issue(['props', 'providerFeedback'], 'unknown_field');
    if (!room && !overview && !camera) return;
  } else {
    if (tile.props.providerFeedback === undefined) issue(['props', 'providerFeedback'], 'missing_required');
    if (tile.action === undefined) issue(['action'], 'missing_required');
  }
  for (const key of ['subtitle', 'progress', 'discs', 'swipe'] as const) {
    if (tile.props[key] !== undefined) issue(['props', key], 'unknown_field');
  }
  if ((wake || camera) && tile.badge !== undefined) issue(['badge'], 'unknown_field');
  for (const key of ['glyphTint', 'discGlyphTint', 'offFill', 'disabledFill', 'cellFit', 'enabledWhen',
    'activeWhen', 'filledWhen', 'errorWhen'] as const) {
    if (tile[key] !== undefined) issue([key], 'unknown_field');
  }
});
const navigationGridBinding = object({ sourceId: id, projection: z.literal('navigation-items@1') });
const gridProps = object({
  minimum: z.enum(['tile@1', 'tile-dynamic-type@1', 'section-wide@1']), maxColumns: integer(1, 4), spacing: space,
  /** The grid keeps at least this many columns, and no tile's own minimum width takes more than its share of them (`sh.grid-min-columns@1`). */
  minimumColumns: integer(2, 4).optional(),
  equalRowHeights: z.boolean(), shortRow: z.enum(['share', 'leading']), fold: z.enum(['page', 'container']),
  /** Tiles sit under a heading for the state they draw (`sh.grid-state-groups@1`). Absent: today's grid. */
  groups: gridGroupsSchema.optional(),
});
const sectionProps = object({ header: text(240, true), footer: text(2000, true), style: z.enum(['plain', 'module-list']),
  density: z.enum(['thin', 'dense']), hasGlyphs: z.boolean(), spacing: space, presentationProviderId: id.optional() });
const row = object({
  ...node, type: z.literal('row'),
  props: object({ primary: textValue(2000, false), secondary: textValue(2000, true), value: textValue(2000, true),
    icon: symbol.optional(), accessory: z.enum(['none', 'disclosure']), loadingText: title, unavailableText: title }),
  action: ruledAction.optional(),
  enabledWhen: enabledWhenSchema.optional(),
});
const localControl = object({
  ...node, type: z.literal('local-control'),
  props: object({ stateId: id, kind: z.enum(['toggle', 'stepper', 'choice', 'text-field', 'segmented-choice']), placeholder: text(240, true) }),
});
const button = object({ ...node, type: z.literal('primary-button'), props: empty, icon: symbol.optional(), action: ruledAction, enabledWhen: enabledWhenSchema.optional() });
const boundControlOption = object({ id, label, selectedWhen: predicateSchema, action: callServiceSchema });
const boundControlPropsSchema = object({
  kind: z.enum(['toggle', 'stepper', 'slider', 'choice', 'button']), surface: z.enum(['row', 'tile']).optional(),
  isOn: predicateSchema.optional(), value: operandSchema.optional(),
  range: object({ min: integer(-1_000_000, 1_000_000), max: integer(-1_000_000, 1_000_000), step: integer(1, 1_000_000) }).optional(),
  format: text(240).optional(),
  commit: commitPolicySchema.optional(),
  follow: followPolicySchema.optional(),
  options: z.array(boundControlOption).max(12).optional(),
  /**
   * A choice whose options are the items of an entity's list attribute (`sh.bound-options-read@1`); `options` stays as the fallback while the
   * list is missing, loading or holds fewer than two usable items.
   */
  optionsFrom: object({
    from: object({ type: z.literal('source'), sourceId: id, path: z.array(z.string().max(160)).min(1).max(8) }),
    /** The value the entity holds now: the option equal to it is the chosen one. */
    current: operandSchema, labels: z.enum(['as-is', 'title-case']),
    /** What choosing an option does; `control` stands for the chosen item. */
    action: callServiceSchema,
  }).optional(),
  unavailableText: title,
  // The row's own parts (`sh.bound-row-parts@1`) and its check face (`sh.check-face@1`), each optional and needed only when present.
  subtitle: textValue(2000, true).optional(), hint: text(240).optional(), metrics: z.enum(['form', 'module']).optional(), failureText: title.optional(),
  glyph: solidSlot.optional(), face: z.enum(['switch', 'check']).optional(), checkTint: z.enum(['action', 'success']).optional(),
});
const boundControl = object({
  ...node, type: z.literal('bound-control'), icon: symbol.optional(),
  props: boundControlPropsSchema,
  onAction: callServiceSchema.optional(), offAction: callServiceSchema.optional(), action: callServiceSchema.optional(),
  onDragChange: continuousActionSlotSchema.optional(), onRelease: continuousActionSlotSchema.optional(),
  enabledWhen: enabledWhenSchema.optional(),
});
const climateToggleProps = object({
  kind: z.literal('toggle'), ...climateControlCopy,
});
export const climateToggleControlNodeSchema = object({
  ...node, type: z.literal('bound-control'), icon: symbol,
  binding: object({ projection: z.literal(CLIMATE_TOGGLE_PROJECTION), sourceId: id }),
  props: climateToggleProps,
});
export type ClimateToggleControlNode = z.infer<typeof climateToggleControlNodeSchema>;
export const climateMenusControlNodeSchema = object({
  ...node, type: z.literal('bound-control'), icon: symbol,
  binding: object({ projection: z.literal(CLIMATE_MENUS_PROJECTION), sourceId: id }),
  props: object({ kind: z.literal('choice'), ...climateControlCopy, menus: climateMenusSchema }),
});
export type ClimateMenusControlNode = z.infer<typeof climateMenusControlNodeSchema>;
export const humidifierBooleanControlNodeSchema = object({
  id: node.id, title: node.title, layout: node.layout, type: z.literal('bound-control'),
  icon: z.unknown().optional(),
  binding: humidifierBooleanBindingSchema,
  props: humidifierBooleanPropsSchema,
}).superRefine(({ binding, props, icon }, context) => {
  for (const problem of humidifierBooleanProblems(binding.command, props, icon)) {
    context.addIssue({ code: 'custom', path: problem.at.split('/').slice(1), message: problem.code,
      params: { shCode: problem.code } });
  }
  if (!props.presentation && icon !== undefined) {
    const parsed = symbol.safeParse(icon);
    if (!parsed.success) for (const issue of parsed.error.issues)
      context.addIssue({ ...issue, path: ['icon', ...issue.path] });
  }
});
export type HumidifierBooleanControlNode = Omit<z.infer<typeof humidifierBooleanControlNodeSchema>, 'icon'> & { icon?: z.infer<typeof symbol> };
export const humidifierChoiceControlNodeSchema = object({
  id: node.id, title: node.title, layout: node.layout, type: z.literal('bound-control'),
  binding: humidifierChoiceBindingSchema, props: humidifierChoicePropsSchema,
}).superRefine(({ binding, props }, context) => {
  const add = (path: (string | number)[], code: 'missing_required' | 'invalid_combination') =>
    context.addIssue({ code: 'custom', path, message: code, params: { shCode: code } });
  const allowed: readonly string[] = humidifierChoiceValues[binding.command];
  const seen = new Set<string>();
  props.options.forEach((option, index) => {
    if (!allowed.includes(option.value) || seen.has(option.value))
      add(['props', 'options', index, 'value'], 'invalid_combination');
    seen.add(option.value);
  });
  if (props.faultFeedback !== 'shared') {
    for (const key of ['tankFault', 'waterFault'] as const)
      if (props.labels[key] === undefined) add(['props', 'labels', key], 'missing_required');
  }
});
export type HumidifierChoiceControlNode = z.infer<typeof humidifierChoiceControlNodeSchema>;
export const humidifierTimerControlNodeSchema = object({
  id: node.id, title: node.title, layout: node.layout, type: z.literal('bound-control'),
  binding: humidifierTimerBindingSchema, props: humidifierTimerPropsSchema,
}).superRefine(({ props }, context) => {
  if (props.faultFeedback === 'shared') return;
  for (const key of ['tankFault', 'waterFault'] as const) {
    if (props.labels[key] === undefined) context.addIssue({
      code: 'custom', path: ['props', 'labels', key], message: 'missing_required', params: { shCode: 'missing_required' },
    });
  }
});
export type HumidifierTimerControlNode = z.infer<typeof humidifierTimerControlNodeSchema>;
export type LegacyBoundControlNode = z.infer<typeof boundControl>;
export type BoundControlNode =
  | LegacyBoundControlNode
  | ClimateToggleControlNode
  | ClimateMenusControlNode
  | HumidifierBooleanControlNode
  | HumidifierChoiceControlNode
  | HumidifierTimerControlNode;
export const isClimateToggleControlNode = (node: BoundControlNode): node is ClimateToggleControlNode =>
  'binding' in node && node.binding.projection === CLIMATE_TOGGLE_PROJECTION;
export const isClimateMenusControlNode = (node: BoundControlNode): node is ClimateMenusControlNode =>
  'binding' in node && node.binding.projection === CLIMATE_MENUS_PROJECTION;
export const isHumidifierBooleanControlNode = (
  node: BoundControlNode,
): node is HumidifierBooleanControlNode =>
  'binding' in node && node.binding.projection === 'humidifier-boolean@1';
export const isHumidifierChoiceControlNode = (node: BoundControlNode): node is HumidifierChoiceControlNode =>
  'binding' in node && node.binding.projection === HUMIDIFIER_CHOICE_PROJECTION;
export const isHumidifierTimerControlNode = (node: BoundControlNode): node is HumidifierTimerControlNode =>
  'binding' in node && node.binding.projection === HUMIDIFIER_TIMER_PROJECTION;
const mixedBoundControlBinding = object({
  projection: z.string().pipe(z.enum([CLIMATE_TOGGLE_PROJECTION, CLIMATE_MENUS_PROJECTION, 'humidifier-boolean@1', HUMIDIFIER_CHOICE_PROJECTION, HUMIDIFIER_TIMER_PROJECTION])).optional(),
  sourceId: id.optional(),
  command: z.string().optional(),
}).superRefine((binding, context) => {
  const issue = (key: string) => context.addIssue({
    code: 'custom', path: [key], message: 'missing_required', params: { shCode: 'missing_required' },
  });
  if (binding.projection === undefined) issue('projection');
  if (binding.sourceId === undefined) issue('sourceId');
  if (binding.command === undefined && binding.projection !== CLIMATE_TOGGLE_PROJECTION && binding.projection !== CLIMATE_MENUS_PROJECTION) issue('command');
});
const mixedBoundControlOption = object({
  value: humidifierChoiceOptionSchema.shape.value.optional(),
  ...boundControlOption.partial({ id: true, selectedWhen: true, action: true }).shape,
});
const mixedBoundControlProps = boundControlPropsSchema.partial({ unavailableText: true }).extend({
  options: z.array(mixedBoundControlOption).max(12).optional(),
  labels: humidifierBooleanPropsSchema.shape.labels.extend({ footnote: text(2000, true).optional() }).optional(),
  presentation: humidifierBooleanPropsSchema.shape.presentation.optional(),
  faultFeedback: humidifierBooleanPropsSchema.shape.faultFeedback.optional(),
  hint: climateToggleProps.shape.hint.optional(),
  loadingText: climateToggleProps.shape.loadingText.optional(),
  errorText: climateToggleProps.shape.errorText.optional(),
  menus: climateMenusSchema.optional(),
});
const boundControlNode = object({
  ...node, type: z.literal('bound-control'), icon: symbol.optional(),
  binding: mixedBoundControlBinding.optional(),
  props: mixedBoundControlProps,
  onAction: callServiceSchema.optional(), offAction: callServiceSchema.optional(), action: callServiceSchema.optional(),
  onDragChange: continuousActionSlotSchema.optional(), onRelease: continuousActionSlotSchema.optional(),
  enabledWhen: enabledWhenSchema.optional(),
}).superRefine((control, context) => {
  const projectedClimate = control.binding?.projection === CLIMATE_TOGGLE_PROJECTION
    || (!control.binding && control.props.kind === 'toggle'
      && (control.props.loadingText !== undefined || control.props.errorText !== undefined));
  const projectedMenus = control.binding?.projection === CLIMATE_MENUS_PROJECTION
    || (!control.binding && control.props.menus !== undefined);
  const projected = control.binding !== undefined
    || projectedClimate
    || projectedMenus
    || control.props.labels !== undefined
    || control.props.presentation !== undefined
    || control.props.faultFeedback !== undefined;
  if (!projected) {
    const ordinary = boundControl.safeParse(control);
    if (!ordinary.success) for (const issue of ordinary.error.issues) {
      // The mixed shape already reports shared field limits; replay only the ordinary schema's additional issues.
      if (!context.issues.some(existing => existing.code === issue.code
        && JSON.stringify(existing.path) === JSON.stringify(issue.path))) context.addIssue({ ...issue });
    }
    return;
  }
  const schema = projectedClimate ? climateToggleControlNodeSchema : projectedMenus ? climateMenusControlNodeSchema
    : control.binding?.projection === HUMIDIFIER_TIMER_PROJECTION || (!control.binding && control.props.kind === 'stepper') ? humidifierTimerControlNodeSchema
      : control.binding?.projection === HUMIDIFIER_CHOICE_PROJECTION || (!control.binding && control.props.kind === 'choice') ? humidifierChoiceControlNodeSchema
        : humidifierBooleanControlNodeSchema;
  const parsed = schema.safeParse(control);
  if (parsed.success) return;
  for (const issue of parsed.error.issues) context.addIssue({ ...issue });
});
/** The five places an overlay child can sit (`sh.overlay@1`); `leading` and `trailing` mirror in right-to-left languages. */
export const overlayAnchors = ['top-leading', 'top-trailing', 'bottom-leading', 'bottom-trailing', 'center'] as const;
export type OverlayAnchor = typeof overlayAnchors[number];
const rowCollection = object({
  ...node, type: z.literal('row-collection'),
  props: object({
    providerId: id, loadingText: title, emptyText: title, unavailableText: title, errorText: title, staleText: title,
    projection: z.literal(HUMIDIFIER_ACTIVITIES_PROJECTION).optional(),
    // The list's own parts (`sh.list-parts@1`), each optional and required only when present: a tap on a row, pull to refresh, and a line under the empty title.
    rowAction: ruledAction.optional(), refreshable: z.boolean().optional(), emptyMessage: textValue(2000, true).optional(),
  }).superRefine((props, context) => {
    if (props.projection !== HUMIDIFIER_ACTIVITIES_PROJECTION) return;
    for (const field of ['rowAction', 'refreshable'] as const) {
      if (Object.hasOwn(props, field)) context.addIssue({
        code: 'custom', path: [field], message: 'invalid_combination', params: { shCode: 'invalid_combination' },
      });
    }
  }),
});
const collection = object({
  ...node, type: z.literal('collection'),
  props: object({ providerId: id, template: z.enum(['rows', 'todo', 'inventory', 'recipes', 'carousel']),
    loadingText: title, emptyText: title,
    /** Offers pull-to-refresh on the page. Off unless the document opts in; adds no capability beyond `sh.collection@1`. */
    pullToRefresh: z.boolean().optional(),
    /** Opt in to UIKit's environment-responsive inset-grouped list geometry (`sh.collection-list-appearance@1`). */
    listAppearance: z.literal('inset-grouped').optional(),
    bedroomLinks: z.array(object({ side: z.enum(['left', 'right']), label: title, action: navigationAction })).min(1).max(2).optional() }),
  selection: navigationAction.optional(),
});
export const providerFormProps = object({ providerId: id, saveLabel: label, selectionOnly: z.boolean(),
  fields: z.array(object({ key: id, label, control: z.enum([
    'text', 'multiline', 'number', 'toggle', 'choice', 'date', 'time', 'weekdays', 'attachment', 'options', 'percent', 'segmented', 'scan-camera', 'schedule-date-time',
  ]) })).min(1).max(32),
  /** Native-owned presentation of provider-authored form copy (`sh.form-presentation@1`); an omitted object preserves the existing renderer. */
  presentation: object({
    initialFocus: id.optional(),
    sectionHeader: title.optional(),
    sectionFooter: textUtf8(500).optional(),
    subtitle: title.optional(),
    submitOnReturn: z.literal(true).optional(),
  }).refine(value => Object.keys(value).length > 0, 'Add at least one presentation setting').optional(),
});
/** A single strict shape that keeps the two authored form variants' diagnostic pointers stable. */
export type ProviderFormProps = z.infer<typeof providerFormProps>;
export type FlowFormProps = { flow: FormFlow; fallback?: ProviderFormProps };
// Symbol-only sentinels make the exclusive props JSON-compatible without admitting the opposite variant's values.
declare const incompatibleFormProp: unique symbol;
type IncompatibleFormProp = { readonly [incompatibleFormProp]: true };
type ExclusiveFlowFormProps = FlowFormProps & {
  providerId?: IncompatibleFormProp; saveLabel?: IncompatibleFormProp; selectionOnly?: IncompatibleFormProp;
  fields?: IncompatibleFormProp; presentation?: IncompatibleFormProp;
};
export type FormProps =
  | (ProviderFormProps & { flow?: IncompatibleFormProp; fallback?: IncompatibleFormProp })
  | ExclusiveFlowFormProps;
export function isFlowFormProps(props: FormProps): props is ExclusiveFlowFormProps {
  return props.flow !== undefined;
}
export function providerFormPropsOf(props: FormProps): ProviderFormProps | undefined {
  return isFlowFormProps(props) ? props.fallback : props;
}
/** Provider keys a form without a `flow` must author; the outer form props leave them optional so a flow form can omit them. */
const providerFormRequired = new Set(Object.entries(providerFormProps.shape)
  .filter(([, field]) => !field.safeParse(undefined).success).map(([name]) => name));
/** The form props of `node` with whether they carry a `flow`, or undefined for any node but a form. */
function formShape(node: unknown): { flow: boolean } | undefined {
  if (!isPlainRecord(node)) return undefined;
  const { type, props } = node as { type?: unknown; props?: unknown };
  return type === 'form' ? { flow: isPlainRecord(props) && (props as { flow?: unknown }).flow !== undefined } : undefined;
}
/** Whether the editor marks `name` required on the props of `node`: a provider key of a form that has no `flow`. */
export function providerFormPropRequired(node: unknown, name: string): boolean {
  return providerFormRequired.has(name) && formShape(node)?.flow === false;
}
const flowFormOwnKeys = new Set(['flow', 'fallback']);
/** Whether the editor leaves `name` off the props of `node`: a form is a provider form or a flow form, never both, so neither offers the other's keys. */
export function formPropExcluded(node: unknown, name: string): boolean {
  const form = formShape(node);
  return form !== undefined && form.flow !== flowFormOwnKeys.has(name);
}
/** Outer keys whose present values the outer shape validates with the same schema as `providerFormProps`. */
const OUTER_CHECKED = new Set(['providerId', 'saveLabel', 'selectionOnly', 'presentation']);
/** Outer keys `providerFormProps` does not have, so the outer shape never reports them as unknown. */
const OUTER_ONLY = new Set(['flow', 'fallback']);
/**
 * The outer form props' `fallback`: any value, so a provider-only form refuses it as an unknown key alone. The editor draws it as
 * `providerFormProps` (`composition-editor.ts`), and the refinement below checks it against that schema beside a `flow`.
 */
export const formFallbackField = z.unknown();
/**
 * The outer form props' `fields`: any value, so the provider refinement below reports a malformed list exactly as before flows
 * existed. The editor draws it as `providerFormProps.shape.fields` (`composition-editor.ts`).
 */
export const formFieldsField = z.unknown();
function isPlainRecord(value: unknown): value is object {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** Reports one `providerFormProps` issue in the composition vocabulary, at its own path below the form props `root`. */
function replayProviderIssue(context: z.core.$RefinementCtx, issue: z.core.$ZodIssue, root: unknown): void {
  if (issue.code === 'custom') {
    context.addIssue({ code: 'custom', path: issue.path, message: issue.message, params: issue.params });
  } else if (issue.code === 'unrecognized_keys') {
    issue.keys.forEach(key => context.addIssue({
      code: 'custom', path: [...issue.path, key], message: 'unknown_field', params: { shCode: 'unknown_field' },
    }));
  } else {
    let value = root;
    for (const part of issue.path) value = value !== null && typeof value === 'object' ? Reflect.get(value, part) : undefined;
    const code = value === undefined ? 'missing_required'
      : issue.code === 'too_big' || issue.code === 'too_small' ? 'limit_exceeded'
        : issue.code === 'invalid_union' || issue.code === 'invalid_value' ? 'unknown_variant' : 'invalid_value';
    context.addIssue({ code: 'custom', path: issue.path, message: code, params: { shCode: code } });
  }
}
const formProps = object({
  providerId: id.optional(), saveLabel: label.optional(), selectionOnly: z.boolean().optional(),
  fields: formFieldsField.optional(),
  presentation: providerFormProps.shape.presentation.optional(),
  // `fallback` is checked only beside a `flow` (below); without one it stays an unknown key, exactly as before flows existed.
  flow: formFlowSchema.optional(), fallback: formFallbackField.optional(),
}).superRefine((props, context) => {
  // A flow's fallback reports at its own pointers whatever else failed, as an outer `providerFormProps` field would.
  const parsed = providerFormProps.safeParse(props.fallback);
  if (!parsed.success) parsed.error.issues.forEach(issue =>
    replayProviderIssue(context, { ...issue, path: ['fallback', ...issue.path] }, props));
}, { when: payload => isPlainRecord(payload.value) && Reflect.get(payload.value, 'flow') !== undefined
  && Reflect.get(payload.value, 'fallback') !== undefined,
}).superRefine((props, context) => {
  const providerFields = props.providerId !== undefined || props.saveLabel !== undefined || props.selectionOnly !== undefined || props.fields !== undefined;
  if (providerFields)
    context.addIssue({ code: 'custom', path: ['flow'], message: 'invalid_combination', params: { shCode: 'invalid_combination' } });
  if (props.presentation !== undefined)
    context.addIssue({ code: 'custom', path: ['presentation'], message: 'invalid_combination', params: { shCode: 'invalid_combination' } });
}, {
  // A flow document refines only a well-formed outer shape, fallback included.
  when: payload => isPlainRecord(payload.value) && Reflect.get(payload.value, 'flow') !== undefined && payload.issues.length === 0,
}).superRefine((props, context) => {
  const parsed = providerFormProps.safeParse(props);
  if (parsed.success) return;
  parsed.error.issues.forEach(issue => {
    // The outer shape already reported its own failures for these present keys and for keys it does not know, exactly as
    // here; `fallback` (and `flow`) are outer keys a provider-only form must still refuse as unknown.
    const top = issue.path[0];
    if (issue.code === 'unrecognized_keys' && issue.path.length === 0) {
      issue.keys.filter(key => OUTER_ONLY.has(key)).forEach(key => context.addIssue({
        code: 'custom', path: [key], message: 'unknown_field', params: { shCode: 'unknown_field' },
      }));
      return;
    }
    if (typeof top === 'string' && OUTER_CHECKED.has(top) && Reflect.get(props, top) !== undefined) return;
    const field = issue.path[0] === 'fields' && typeof issue.path[1] === 'number'
      && Array.isArray(props.fields) ? props.fields[issue.path[1]] : undefined;
    const control = field !== null && typeof field === 'object' ? Reflect.get(field, 'control') : undefined;
    if (issue.path.at(-1) === 'control' && (control === 'barcode-scanner' || control === 'photo-capture')) {
      context.addIssue({ code: 'custom', path: issue.path, message: 'invalid_combination', params: { shCode: 'invalid_combination' } });
    } else replayProviderIssue(context, issue, props);
  });
}, {
  // A document without `flow` must report every provider-form diagnostic it did before flows existed, even when an outer
  // key also failed.
  when: payload => isPlainRecord(payload.value) && Reflect.get(payload.value, 'flow') === undefined,
}) as z.ZodType<FormProps>;
const recordForm = object({
  ...node, type: z.literal('form'), props: formProps,
  success: compositionActionSchema.optional(),
});
const recipePart = object({
  ...node, type: z.literal('recipe-part'),
  props: object({ providerId: id, part: z.enum(['hero', 'general', 'ingredients', 'instructions']) }),
});
const pinnedActions = object({
  ...node, type: z.literal('pinned-actions'),
  props: object({ searchProviderId: id.optional(), searchPrompt: label, style: z.enum(['floating', 'form']).optional(),
    items: z.array(object({ id, title: label, icon: symbol, prominent: z.boolean(), showsTitle: z.boolean(),
      action: compositionActionSchema, role: z.enum(['sort', 'filter', 'create']).optional(), stateProviderId: id.optional() })).max(4) }),
});
const statusChip = object({ ...node, type: z.literal('status-chip'), props: object({ sourceId: id, ...statusFaceProps }), action: ruledHomeNavigation.optional(), ...badgeField });
const roomOverviewTile = object({
  ...node, type: z.literal('room-overview-tile'),
  props: object({ sourceId: id, ...overviewFaceProps, /** The words for its states (`sh.state-words@1`). */ words: stateWordsSchema.optional() }), action: ruledHomeNavigation.optional(), ...badgeField,
});
const weatherMode = z.enum(['condition', 'precipitation', 'wind']);
const weatherPanel = object({
  ...node, type: z.literal('weather-panel'),
  props: object({
    sourceId: id, panel: z.enum(['summary', 'hero', 'briefing', 'hourly', 'daily', 'highlights']),
    modes: z.array(weatherMode).min(1).max(3), initialMode: weatherMode,
    highlights: z.array(z.enum(['aqi', 'precipitation', 'accumulation', 'humidity', 'cloud',
      'feels', 'uv', 'wind', 'sun', 'visibility', 'pressure'])).max(11),
    compactHours: integer(1, 12), regularHours: integer(1, 12),
    labels: object({ loading: title, empty: title, stale: title, error: title, open: title }),
  }), action: homeNavigationAction.optional(),
});
const remoteNode = object({
  ...node, type: z.literal('remote-control'), binding: object({ sourceId: id }), props: remoteControlSchema,
  feedback: remoteFeedbackSchema,
});
const cameraTile = object({
  ...node, type: z.literal('camera-tile'),
  props: object({ sourceId: id, openHint: title }),
  action: object({ type: z.literal('present'), modalId: id, arguments: empty, ifPresented: z.literal('reject') }),
});
const cameraVideo = object({ ...node, type: z.literal('camera-video'), props: object({ sourceId: id }) });
const cameraButtons = z.array(object({
  intent: z.enum(['snapshot', 'sound', 'record']), title, activeTitle: title, busyTitle: title, failureTitle: title,
  icon: symbol, activeIcon: symbol, failureIcon: symbol, tint: z.enum(['action', 'danger']),
})).min(1).max(3);
const cameraControls = object({
  ...node, type: z.literal('camera-controls'),
  props: object({ sourceId: id, controls: cameraButtons }),
});
const cameraViewer = object({ ...node, type: z.literal('camera-viewer'), props: cameraControls.shape.props });
const videoNode = object({
  ...node, type: z.literal('video'), binding: object({ sourceId: id, projection: z.literal('camera-live@1') }),
  props: object({ controls: cameraButtons.optional() }),
});
export type VideoNode = z.infer<typeof videoNode>;
const settingsControl = object({
  ...node, type: z.literal('settings-control'), icon: symbol,
  props: object({ sourceId: id, kind: z.enum(settingsKinds), item: text(160, true),
    subtitle: text(2000, true), destination: navigationAction.optional() }),
});
// MARK: Stack, shape and symbol parts
/** The radius of a stack's fill: the tile's own, or points. */
const surfaceRadius = z.discriminatedUnion('type', [
  object({ type: z.literal('token'), name: z.literal('tile') }),
  object({ type: z.literal('points'), value: z.number().min(0).max(64) }),
]);
/** A line: its colour and width in points (`sh.stack@1`). */
const lineSchema = object({ ink: inkSchema, width: z.number().min(0.5).max(4) });
/**
 * What a stack sits on (`sh.stack@1`): the module surface the app draws under a card (`thin` or `dense`), or its own fill with an optional border and radius.
 */
const stackSurface = z.discriminatedUnion('type', [
  object({ type: z.literal('module'), density: z.enum(['thin', 'dense']) }),
  object({ type: z.literal('fill'), fill: inkSchema, border: lineSchema.optional(), radius: surfaceRadius.optional() }),
]);
/**
 * One group of a stack's children (`sh.stack@1`): the children it holds, by id, laid out along the stack's other axis. `grow` makes the group take the
 * room the others leave. `spacing` defaults to the stack's; `align` (across the group's own axis) to `start`; `distribution` to `natural`.
 */
const stackGroup = object({
  children: z.array(id).min(1).max(16), spacing: space.optional(),
  distribution: z.enum(['natural', 'spread']).optional(), align: z.enum(['start', 'center', 'end']).optional(), grow: z.boolean().optional(),
});
/**
 * When a horizontal stack lays itself out vertically instead (`sh.stack@1`): at an accessibility text size, and/or when the children that must fit do not
 * (`overflow`, measured over `fits`; see `stack-layout.ts`). A collapsed stack may use other `spacing` and other `groups`.
 */
const stackCollapse = object({
  to: z.literal('vertical'), when: z.array(z.enum(['accessibility-size', 'overflow'])).min(1).max(2),
  fits: z.array(id).max(16).optional(), spacing: space.optional(), groups: z.array(stackGroup).max(16).optional(),
});
const stackProps = object({
  axis: z.enum(['horizontal', 'vertical']), spacing: space, padding: insets.optional(),
  /** Where children sit across the axis (`start` is the leading or top edge). Absent: `start`. */
  align: z.enum(['start', 'center', 'end']).optional(),
  distribution: z.enum(['natural', 'spread']).optional(),
  groups: z.array(stackGroup).max(16).optional(), collapse: stackCollapse.optional(),
  /** A line between neighbours, with the stack's spacing on each side of it. */
  dividers: lineSchema.optional(), surface: stackSurface.optional(),
  actionScope: z.literal('background').optional(),
});
/**
 * What an assistive technology makes of a stack (`sh.stack@1`): `group` is one element named by `label` (and `value`, `hint`), `children` leaves the
 * children as they are, `hidden` removes the stack and its children. `role` is `button` for a stack with an action.
 */
const stackA11y = object({
  element: z.enum(['group', 'children', 'hidden']), role: z.enum(['button', 'header', 'text']).optional(),
  label: textValue(240, false).optional(), value: textValue(240, true).optional(), hint: text(240).optional(),
});
/** A container that lays its children in a row or a column, with optional spacing, padding, lines between, a surface, a tap and one accessibility element (`sh.stack@1`). */
export type StackProps = z.infer<typeof stackProps>;
export type StackGroup = z.infer<typeof stackGroup>;
export type StackA11y = z.infer<typeof stackA11y>;
export type InkValue = z.infer<typeof inkSchema>;
export type FontProps = z.infer<typeof fontSchema>;
/** A plain shape: a capsule, a rectangle or a circle of one colour (`sh.stack@1`). It is decoration: assistive technologies skip it. */
const shapeNode = object({
  ...node, type: z.literal('shape'),
  props: object({ form: z.enum(['capsule', 'rect', 'circle']), width: z.number().min(1).max(1024), height: z.number().min(1).max(1024), fill: inkSchema }),
});
/**
 * One symbol drawn on its own (`sh.symbol-part@1`): a symbol, or one chosen by a rule or an entity's text, with a size that scales with Dynamic Type, a
 * rendering, a tint for a monochrome one, the trim of its leading ink and a turn in degrees. `a11y` says whether it is an image with a label or hidden.
 */
const symbolPart = object({
  ...node, type: z.literal('symbol'),
  props: object({
    name: symbolSlot,
    size: object({ points: z.number().min(8).max(160), relativeTo: z.enum(textSizeStyles).optional(), maxScale: z.number().min(1).max(4).optional() }),
    rendering: z.enum(['multicolor', 'monochrome']), tint: inkSchema.optional(), trim: z.enum(['none', 'leading']).optional(),
    /** A number of degrees (clockwise) the symbol is turned by; anything else draws it upright. */
    rotate: operandSchema.optional(),
  }),
  a11y: z.discriminatedUnion('element', [object({ element: z.literal('hidden') }), object({ element: z.literal('image'), label: textValue(240, false) })]),
});
export type SymbolPartNode = z.infer<typeof symbolPart>;
export type ShapeNode = z.infer<typeof shapeNode>;

// MARK: Repeat (`sh.repeat@1`)

/**
 * How a horizontal repeat is cut into pages (`sh.repeat@1`): how many items a page holds in a compact and in a regular-width window (at most 12), the factor
 * the count is scaled by at each of four text sizes (default, large, extra large and the accessibility sizes, each no larger than the one before) down to
 * `minimum` items, whether a page indicator and previous and next buttons show (buttons only in a regular-width window), and the name VoiceOver gives the pager.
 */
const repeatPaging = object({
  compact: integer(1, 12), regular: integer(1, 12),
  scaleByTextSize: z.array(z.number().gt(0).max(1)).length(4).optional(),
  minimum: integer(1, 12).optional(), indicator: z.boolean().optional(), buttons: z.enum(['never', 'regular-width']).optional(), label: title.optional(),
  sizing: z.literal('window-class').optional(), buttonPlacement: z.literal('edges').optional(),
  previousLabel: title.optional(), nextLabel: title.optional(),
});
/**
 * A list drawn from a flow or a model record set (`sh.repeat@1`): one copy of its first child for every record from `providerId`, up to `limit`. Inside that child
 * `item` reads a field of the record and `index` its position, checked against the provider's schema. The optional second child is drawn `placeholder.count`
 * times while the flow has not answered; it has no record, so only `index` is allowed in it. The five words say what shows with no list: loading, nothing in
 * it, no data, a failed first load, and a kept list that is out of date.
 */
export const weatherRecordSetKinds = ['weather-briefing', 'weather-hourly'] as const;
const repeatProps = object({
  providerId: id, axis: z.enum(['horizontal', 'vertical']), spacing: space, limit: integer(1, 100).optional(),
  recordSet: z.enum(weatherRecordSetKinds).optional(),
  paging: repeatPaging.optional(), placeholder: object({ count: integer(1, 24), presentation: z.enum(['decorative']).optional() }).optional(),
  cellMinHeight: integer(1, 320).optional(), messageMinHeight: integer(1, 320).optional(),
  messageStyle: z.enum(['leading-footnote']).optional(), stalePresentation: z.enum(['hidden']).optional(),
  loadingText: title, emptyText: title, unavailableText: title, errorText: title, staleText: title,
});
export type RepeatProps = z.infer<typeof repeatProps>;
export type RepeatNode = {
  id: string; title: string; type: 'repeat'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown; props: RepeatProps; children: CompositionNode[];
};
export type RepeatPaging = z.infer<typeof repeatPaging>;

// MARK: Chart and linear gauge (`sh.chart@1`, `sh.linear-gauge@1`)
/** One point of an inline series: the label under it and its value, which is `null` where it is not known. */
const chartPoint = object({ label: text(40, true), value: z.number().min(-1e9).max(1e9).nullable() });
/**
 * The one series a chart draws. `literal`: the points written in the document, for a corpus or a preview. `source`: the records of a Data Flow (or, with no
 * `providerId`, of the list the chart sits in), `limit` of them from the first, each with the label operand `x.label` and the number operand `y` read from the
 * item. A `source` series compiles only once records flows exist (see `chart-source.ts`).
 */
const chartSeries = z.discriminatedUnion('type', [
  object({ type: z.literal('literal'), points: z.array(chartPoint).min(1).max(100) }),
  object({ type: z.literal('source'), providerId: id.optional(), limit: integer(1, 100), x: object({ label: operandBase }), y: operandBase }),
]);
/**
 * The scale of a chart's value axis. `ceiling`: the highest value rounded up to the next `step`, at least `min` and at most `max`, from 0. `fixed`: from `min`
 * to `max`. `two-step`: two equal "nice" steps (a factor times a power of ten, from `factors`) up to a top at least the highest value, no step below
 * `minimumStep`, no label with more than `maximumFractionDigits` places (default 3).
 */
const chartDomain = z.discriminatedUnion('type', [
  object({ type: z.literal('ceiling'), step: z.number().min(0.000001).max(1e9), min: z.number().min(0).max(1e9), max: z.number().min(0).max(1e9) }),
  object({ type: z.literal('fixed'), min: z.number().min(-1e9).max(1e9), max: z.number().min(-1e9).max(1e9) }),
  object({ type: z.literal('two-step'), minimumStep: operandBase, maximumFractionDigits: integer(0, 6).optional(), factors: z.array(z.number().min(0.000001).max(10)).min(2).max(16).optional() }),
]);
/** The labels beside the plot and the lines across it: `levels` of each, evenly from the top of the axis to its base. */
const chartAxis = object({
  levels: integer(2, 6), label: object({ pattern: text(40), digits: integer(0, 6).optional() }).optional(),
  gridInk: inkSchema.optional(), labelInk: inkSchema.optional(),
});
/** What a bar looks like: the space between bars, the corner radius, the least height of a bar above zero and of an unknown one, and the ink of an unknown one. */
const chartBar = object({
  gap: z.number().min(0).max(16).optional(), radius: z.number().min(0).max(16).optional(), minimum: z.number().min(0).max(8).optional(), unknownInk: inkSchema.optional(),
});
/** What a line, or the edge of an area, looks like: its width in points and whether each known value gets a dot. */
const chartLine = object({ width: z.number().min(0.5).max(8).optional(), dots: z.boolean().optional() });
/**
 * A chart of one series (`sh.chart@1`): bars, a line, or a line over a filled area, in one `tint`, on an axis with thinned labels. It is one accessibility
 * element named by `a11y.label` whose value is the series read out ("Now 94%, 7 PM 40%"); the axis, the marks and the labels are not read separately.
 */
const chartNode = object({
  ...node, type: z.literal('chart'),
  props: object({
    mark: z.enum(['bar', 'line', 'area']), series: chartSeries, domain: chartDomain, tint: inkSchema,
    axis: chartAxis.optional(), bar: chartBar.optional(), line: chartLine.optional(),
    /** The plot's height in points. Absent: 76. */
    height: integer(40, 320).optional(),
    /** Which labels under the plot show: `fit` thins them to the width, `all` shows every one, `none` shows none. Absent: `fit`. */
    labels: z.enum(['fit', 'all', 'none']).optional(),
    /** What is drawn where there is no series or no value is known. */
    emptyText: text(240),
  }),
  a11y: object({ label: textValue(240, false), value: z.literal('series').optional() }),
});
const gaugeStop = object({ at: z.number().min(0).max(1), ink: inkSchema });
/**
 * A rail (`sh.linear-gauge@1`): a track, an optional span and an optional marker. The `value` and the span's `start` and `size` are operands from 0 to 1
 * (`scale` `unit`, the default) or 0 to 100 (`percent`); no value hides the marker. `fill` says whether the `stops` gradient colours the whole track
 * (`scale`) or only the span (`span`).
 */
const gaugeNode = object({
  ...node, type: z.literal('linear-gauge'),
  props: object({
    value: operandBase.optional(), scale: z.enum(['unit', 'percent']).optional(),
    span: object({ start: operandBase, size: operandBase }).optional(),
    fill: z.enum(['scale', 'span']), stops: z.array(gaugeStop).max(8), track: inkSchema,
    marker: object({ size: z.number().min(6).max(32), ink: inkSchema, border: object({ ink: inkSchema, width: z.number().min(0.5).max(4) }).optional() }).optional(),
    /** The rail's height in points. Absent: 12. */
    height: z.number().min(4).max(32).optional(),
    /** Whether a change glides (unless Reduce Motion is on). Absent: it does. */
    animates: z.boolean().optional(),
  }),
  a11y: z.discriminatedUnion('element', [
    object({ element: z.literal('hidden') }),
    object({ element: z.literal('value'), label: textValue(240, false), value: textValue(240, true).optional() }),
  ]),
});
export type ChartNode = z.infer<typeof chartNode>;
export type ChartSeries = z.infer<typeof chartSeries>;
export type ChartDomain = z.infer<typeof chartDomain>;
export type LinearGaugeNode = z.infer<typeof gaugeNode>;

/**
 * A use of a saved component (`sh.component-ref@1`): the library entry `componentId` stands where this node sits. Its only own fields are its id, the
 * entry it names, its width and the argument of each parameter the entry declares. It has no title, rule, props or children: the entry's body is all of them.
 */
const componentRef = object({
  id, type: z.literal('component-ref'), componentId: id, layout: nodeLayout,
  /** One argument per declared parameter, by parameter name (up to 16): the value each bound field takes in this use. */
  args: z.record(z.string().max(80), text(240)).optional(),
  /**
   * One JSON value per `value` parameter the use sets itself (`sh.component-values@1`), by parameter name (up to 16, each at most 8,192 bytes of canonical
   * JSON): the value each field bound to that parameter takes. A parameter with no entry keeps the body's value; `null` removes the field in this use.
   * `args` is unchanged and still holds the strings of the seven other kinds.
   */
  values: z.record(z.string().max(80), z.json()).optional(),
});
export type ComponentRefNode = z.infer<typeof componentRef>;

// MARK: Dial and arc track (`sh.dial@1`, `sh.arc-track@1`)
const dialShare = z.number().min(0).max(1);
/**
 * How a pointer's value is read: a share of the sweep from 0 to 1 (`unit`, the default), from 0 to 100 (`percent`), or degrees of a full turn (`degrees`, which
 * needs a sweep of 360). A share outside the sweep is held at its end; on a full turn it wraps round. No value hides the pointer.
 */
const dialScale = z.enum(['unit', 'percent', 'degrees']);
/** One ring of tick marks: how many, where the ring starts and ends as a share of the radius, how thick, and every second tick's own inner end. */
const dialTicks = object({
  count: integer(2, 120), inner: dialShare, outer: dialShare, width: z.number().min(0.5).max(6), ink: inkSchema,
  /** The inner end of the odd ticks (0 is the first), for a ring of long and short ticks. */
  alternate: object({ inner: dialShare }).optional(),
  /** Tick indexes that are not drawn, because something else stands there (a flag). */
  skip: z.array(integer(0, 119)).max(8).optional(),
});
/**
 * What points at the value: `tick` lights one tick across the ring, between `inner` and `outer` (shares of the radius); `needle` is the one closed needle style,
 * a head, a tail and a dot, in three inks, that turns to the value and, on a full turn, the short way round (unless Reduce Motion is on, or `animates` is false).
 */
const dialPointer = z.discriminatedUnion('kind', [
  object({ kind: z.literal('tick'), value: operandBase, inner: dialShare, outer: dialShare, width: z.number().min(0.5).max(8), ink: inkSchema }),
  object({ kind: z.literal('needle'), value: operandBase, ink: inkSchema, tailInk: inkSchema, dotInk: inkSchema, animates: z.boolean().optional() }),
]);
/**
 * A circular gauge (`sh.dial@1`): ticks along a sweep, letters round the rim, a flag, a pointer at a value, and up to three lines of text in the middle. The
 * dial is as wide as `size` (scaled with the text size) or the room it has, up to `maxWidth`, and `aspect` wide to 1 tall; the centre sits `centerY` down.
 * It is read as one meter when its `a11y` names it, else hidden; the text in the middle and the letters are not read on their own.
 */
const dialNode = object({
  ...node, type: z.literal('dial'),
  props: object({
    sweep: object({ start: z.number().min(-360).max(360), length: z.number().min(1).max(360) }),
    scale: dialScale.optional(),
    aspect: z.number().min(0.5).max(2).optional(), centerY: z.number().min(0).max(1).optional(),
    size: object({ points: z.number().min(16).max(512), relativeTo: z.enum(textSizeStyles).optional(), maxPoints: z.number().min(16).max(1024).optional() }).optional(),
    maxWidth: z.number().min(16).max(1024).optional(),
    ticks: dialTicks.optional(), pointer: dialPointer.optional(),
    labels: object({ ink: inkSchema, items: z.array(object({ at: z.number().min(0).max(1), text: text(8), needsValue: z.boolean().optional() })).min(1).max(12) }).optional(),
    flag: object({ at: z.number().min(0).max(1), ink: inkSchema }).optional(),
    /** Text drawn in the middle, a line each, from the top: the same props as a `text`. */
    center: z.array(textNode.shape.props.extend({ overflow: z.enum(textOverflowModes).optional() })).min(1).max(3).optional(),
    /**
     * Where the block of lines in the middle stands (`sh.dial-text-place@1`): its centre is `share` of the dial's height down (absent: the ring's `centerY`), plus
     * `offset` points (absent: 0; plain points, not scaled with the text size). A dial that states neither draws as `sh.dial@1` does. At least one is stated.
     */
    textAt: object({ share: dialShare.optional(), offset: z.number().min(-64).max(64).optional() }).optional(),
    /** Whether a right-to-left layout flips the sweep. Absent: it does not (a dial is an instrument in space). */
    mirrors: z.boolean().optional(),
  }),
  a11y: z.discriminatedUnion('element', [
    object({ element: z.literal('hidden') }),
    object({ element: z.literal('value'), label: textValue(240, false), value: textValue(240, true).optional() }),
  ]),
});
/**
 * A dial control (`sh.dial-control@1`): one or two stoppers on the thermostat's ring, each writing a value, with a rule between them and an optional lowest and
 * highest each. A release sends the dial's one `action` (reading each stopper as `control` with a `stopper`) or each stopper's own. The readout is one element, its
 * `a11y`; each drawn stopper is its own adjustable element. See `dial-control.ts` and `dial-control-math.ts`.
 */
const legacyDialControlProps = dialControlPropsSchema(inkSchema);
const legacyDialControlStopper = dialControlStopperSchema(inkSchema);
const legacyDialControlA11y = object({ label: textValue(240, false), value: textValue(240, true).optional() });
const legacyDialControlNodeSchema = object({
  ...node, type: z.literal('dial-control'),
  props: legacyDialControlProps,
  action: callServiceSchema.optional(),
  onDragChange: continuousActionSlotSchema.optional(), onRelease: continuousActionSlotSchema.optional(),
  enabledWhen: enabledWhenSchema.optional(),
  a11y: legacyDialControlA11y,
});
const bedSideDialControlNodeSchema = object({
  ...node, type: z.literal('dial-control'),
  binding: bedSideDialControlBindingSchema,
  props: bedSideDialControlPropsSchema,
  a11y: bedSideDialControlA11ySchema,
});
export const humidifierDialControlNodeSchema = object({
  id: node.id, title: node.title, layout: node.layout, type: z.literal('dial-control'),
  binding: humidifierDialControlBindingSchema,
  props: humidifierDialControlPropsSchema,
}).superRefine(({ binding, props }, context) => {
  for (const problem of humidifierDialControlProblems(binding.command, props)) {
    context.addIssue({ code: 'custom', path: problem.at.split('/').slice(1), message: problem.code,
      params: { shCode: problem.code } });
  }
});
export type DialControlNode =
  | z.infer<typeof legacyDialControlNodeSchema>
  | z.infer<typeof bedSideDialControlNodeSchema>
  | z.infer<typeof humidifierDialControlNodeSchema>;
export const isBedSideDialControlNode = (
  node: DialControlNode,
): node is z.infer<typeof bedSideDialControlNodeSchema> =>
  'binding' in node && node.binding.projection === 'bed-side-target@1';
export const isHumidifierDialControlNode = (
  node: DialControlNode,
): node is z.infer<typeof humidifierDialControlNodeSchema> =>
  'binding' in node && node.binding.projection === 'humidifier-number@1';
const mixedDialControlStopper = legacyDialControlStopper.extend({
  value: legacyDialControlStopper.shape.value.optional(),
  ink: legacyDialControlStopper.shape.ink.optional(),
});
const mixedDialControlProps = legacyDialControlProps.partial().extend({
  stoppers: z.array(mixedDialControlStopper).min(1).max(2).optional(),
  scope: bedSideDialControlPropsSchema.shape.scope.optional(),
  labels: humidifierDialControlPropsSchema.shape.labels.optional(),
  faultFeedback: humidifierDialControlPropsSchema.shape.faultFeedback.optional(),
  presentation: humidifierDialControlPropsSchema.shape.presentation.optional(),
});
const mixedDialControlBinding = object({
  projection: z.string().pipe(z.enum(['bed-side-target@1', 'humidifier-number@1'])).optional(),
  sourceId: id.optional(),
  command: humidifierDialControlBindingSchema.shape.command.optional(),
}).superRefine((binding, context) => {
  const issue = (key: string, code: 'missing_required' | 'unknown_field') => context.addIssue({
    code: 'custom', path: [key], message: code, params: { shCode: code },
  });
  if (binding.projection === undefined) issue('projection', 'missing_required');
  if (binding.projection !== 'humidifier-number@1' && binding.sourceId === undefined) issue('sourceId', 'missing_required');
  if (binding.projection === 'bed-side-target@1' && binding.command !== undefined) issue('command', 'unknown_field');
});
const dialControlRuntimeSchema = object({
  ...node, type: z.literal('dial-control'),
  binding: mixedDialControlBinding.optional(),
  props: mixedDialControlProps,
  action: callServiceSchema.optional(),
  onDragChange: continuousActionSlotSchema.optional(), onRelease: continuousActionSlotSchema.optional(),
  enabledWhen: enabledWhenSchema.optional(),
  a11y: legacyDialControlA11y.optional(),
}).superRefine((dial, context) => {
  const issue = (path: PropertyKey[], code: 'missing_required' | 'unknown_field' | 'invalid_value' | 'unknown_variant' | 'invalid_combination') =>
    context.addIssue({ code: 'custom', path, message: code, params: { shCode: code } });
  if (dial.binding === undefined) {
    for (const key of ['scope', 'labels', 'faultFeedback', 'presentation'] as const)
      if (dial.props[key] !== undefined) issue(['props', key], 'unknown_field');
    if (dial.props.range === undefined) issue(['props', 'range'], 'missing_required');
    if (dial.props.size === undefined) issue(['props', 'size'], 'missing_required');
    if (dial.props.stoppers === undefined) issue(['props', 'stoppers'], 'missing_required');
    if (dial.props.center === undefined) issue(['props', 'center'], 'missing_required');
    if (dial.props.unavailableText === undefined) issue(['props', 'unavailableText'], 'missing_required');
    if (dial.props.failureText === undefined) issue(['props', 'failureText'], 'missing_required');
    if (dial.a11y === undefined) issue(['a11y'], 'missing_required');
    dial.props.stoppers?.forEach((stopper, index) => {
      if (stopper.value === undefined) issue(['props', 'stoppers', index, 'value'], 'missing_required');
      if (stopper.ink === undefined) issue(['props', 'stoppers', index, 'ink'], 'missing_required');
    });
    return;
  }
  for (const key of ['onDragChange', 'onRelease'] as const) if (dial[key] !== undefined) issue([key], 'unknown_field');
  if (dial.props.commit !== undefined) issue(['props', 'commit'], 'unknown_field');
  if (dial.binding.projection === 'humidifier-number@1') {
    const projected = humidifierDialControlNodeSchema.safeParse(dial);
    if (!projected.success) for (const problem of projected.error.issues) context.addIssue({ ...problem });
    return;
  }
  if (dial.binding.projection !== 'bed-side-target@1') return;
  for (const key of ['range', 'temperatureCommand', 'between', 'reading', 'bands', 'ticks', 'center', 'dimmedWhen', 'mirrors'] as const)
    if (dial.props[key] !== undefined) issue(['props', key], 'unknown_field');
  for (const key of ['labels', 'faultFeedback', 'presentation'] as const)
    if (dial.props[key] !== undefined) issue(['props', key], 'unknown_field');
  if (dial.props.size === undefined) issue(['props', 'size'], 'missing_required');
  if (dial.props.stoppers === undefined) issue(['props', 'stoppers'], 'missing_required');
  if (dial.props.scope === undefined) issue(['props', 'scope'], 'missing_required');
  if (dial.props.unavailableText === undefined) issue(['props', 'unavailableText'], 'missing_required');
  if (dial.props.failureText === undefined) issue(['props', 'failureText'], 'missing_required');
  if (dial.a11y === undefined) issue(['a11y'], 'missing_required');
  if (dial.props.stoppers && dial.props.stoppers.length !== 1) issue(['props', 'stoppers'], 'invalid_value');
  dial.props.stoppers?.forEach((stopper, index) => {
    if (stopper.id !== 'target') issue(['props', 'stoppers', index, 'id'], 'invalid_value');
    if (stopper.label.type !== 'literal') issue(['props', 'stoppers', index, 'label', 'type'], 'unknown_variant');
    for (const key of ['value', 'spokenValue', 'ink', 'trail', 'trailInk', 'limit', 'action'] as const)
      if (stopper[key] !== undefined) issue(['props', 'stoppers', index, key], 'unknown_field');
  });
  if (dial.action !== undefined) issue(['action'], 'unknown_field');
  if (dial.enabledWhen !== undefined) issue(['enabledWhen'], 'unknown_field');
  if (dial.a11y?.value !== undefined) issue(['a11y', 'value'], 'unknown_field');
  if (dial.a11y && dial.a11y.label.type !== 'literal') issue(['a11y', 'label', 'type'], 'unknown_variant');
});
const dialControlNode = dialControlRuntimeSchema;
const arcPoint = z.tuple([z.number().min(0).max(1000), z.number().min(0).max(1000)]);
/**
 * An arc with a marker (`sh.arc-track@1`): a curve (a quadratic Bezier from `from` to `to`, bent toward `control`) in a `box` whose shape sets the height, an
 * optional horizon line, and a marker at `progress` along the curve. It is as wide as the room allows up to `maxWidth`. Line widths, dashes and the marker are
 * points and do not scale. No progress hides the marker. Read as one meter when its `a11y` names it, else hidden.
 */
const arcTrackNode = object({
  ...node, type: z.literal('arc-track'),
  props: object({
    curve: object({ from: arcPoint, control: arcPoint, to: arcPoint }),
    box: z.tuple([z.number().min(1).max(1000), z.number().min(1).max(1000)]),
    maxWidth: z.number().min(16).max(1024).optional(),
    ink: inkSchema, width: z.number().min(0.5).max(8), dash: z.tuple([z.number().min(0.5).max(32), z.number().min(0.5).max(32)]).optional(),
    horizon: object({ from: arcPoint, to: arcPoint, ink: inkSchema, width: z.number().min(0.5).max(8) }).optional(),
    progress: operandBase.optional(), scale: z.enum(['unit', 'percent']).optional(),
    marker: object({ size: z.number().min(6).max(32), ink: inkSchema }).optional(),
    /** Whether a right-to-left layout mirrors the arc, so progress still runs from the reading start. Absent: it does. */
    mirrors: z.boolean().optional(),
  }),
  a11y: z.discriminatedUnion('element', [
    object({ element: z.literal('hidden') }),
    object({ element: z.literal('value'), label: textValue(240, false), value: textValue(240, true).optional() }),
  ]),
});
export type DialNode = z.infer<typeof dialNode>;
export type ArcTrackNode = z.infer<typeof arcTrackNode>;
/** Where a tab container's bar sits and how it labels its tabs (`sh.tab-bar@1`). `pinned: true` keeps meaning bottom with automatic labels. */
export type TabBar = { placement: 'bottom' | 'top'; labels: 'by-size' | 'icons' | 'titles' | 'icons-and-titles' };
/** One area of a tab container (`sh.tab-blocks@1`): children drawn once for `tabs` (every tab, or the listed ones), in order with the other areas. */
export type TabBlock = { id: string; tabs: 'all' | string[]; visibleWhen?: Predicate; whenUnknown?: WhenUnknown; children: CompositionNode[] };
export type CompositionNode = ComponentRefNode | VideoNode | z.infer<typeof settingsControl> | z.infer<typeof customLightControl> | z.infer<typeof sprinklerControl>
 | z.infer<typeof infoBox> | InlineAlertNode | StatusPillNode | z.infer<typeof textNode> | z.infer<typeof collection> | z.infer<typeof recordForm>
 | z.infer<typeof recipePart> | (z.infer<typeof pinnedActions> & { children?: CompositionNode[] }) | z.infer<typeof navigationTile> | z.infer<typeof actionTile> | z.infer<typeof stateTile> | z.infer<typeof row> | z.infer<typeof localControl> | BoundControlNode | z.infer<typeof button> | z.infer<typeof rowCollection> | z.infer<typeof statusChip> | z.infer<typeof roomOverviewTile> | z.infer<typeof weatherPanel> | z.infer<typeof alarmPanel> | z.infer<typeof doorTile> | z.infer<typeof climateNode> | z.infer<typeof settingsLink> | z.infer<typeof roomCard> | z.infer<typeof roomChip> | z.infer<typeof roomNavigationGrid> | z.infer<typeof roomDeviceControlSchema> | z.infer<typeof bedroomControl> | z.infer<typeof remoteNode> | VacuumControl | z.infer<typeof accountHeader> | z.infer<typeof cameraTile> | z.infer<typeof cameraVideo> | z.infer<typeof cameraControls> | z.infer<typeof cameraViewer> | z.infer<typeof bootstrapMessage> | z.infer<typeof notificationBanner> | {
  id: string; title: string; type: 'tile-grid'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown;
  binding?: z.infer<typeof navigationGridBinding>; props: z.infer<typeof gridProps>; children: CompositionNode[];
} | {
  id: string; title: string; type: 'section'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown;
  props: z.infer<typeof sectionProps>; children: CompositionNode[];
} | {
  id: string; title: string; type: 'paged-row'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown;
  props: z.infer<typeof pagedRowProps>; children: CompositionNode[];
} | {
  id: string; title: string; type: 'local-tabs'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown;
  props: { stateId: string; transition: 'canonical-swap@1'; resetOnPresentation?: boolean; pinned?: boolean;
    scopeProviderId?: string; showsSelector?: boolean; retainsAutomaticSelection?: boolean;
    automatic?: { tabId: string; selectedWhen: Predicate }[]; fallbackTabId?: string; tabBar?: TabBar };
  tabs: { id: string; label: string; children: CompositionNode[]; icon?: z.infer<typeof symbol>; centerWhenFits?: boolean; visibleWhen?: Predicate; whenUnknown?: WhenUnknown }[];
  /** The areas, in draw order (`sh.tab-blocks@1`); when present every tab's own `children` is empty. */
  blocks?: TabBlock[];
} | {
  id: string; title: string; type: 'overlay'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown;
  props: { anchors: { childId: string; anchor: OverlayAnchor; inset: z.infer<typeof space> }[] }; children: CompositionNode[];
} | {
  id: string; title: string; type: 'status-rail'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown; props: Record<string, never>; children: CompositionNode[];
} | {
  id: string; title: string; type: 'room-section'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown;
  props: z.infer<typeof roomSectionProps>; children: CompositionNode[];
} | {
  id: string; title: string; type: 'stack'; layout: { span?: number; foldSide?: FoldSide }; visibleWhen?: Predicate; whenUnknown?: WhenUnknown;
  props: StackProps; action?: CompositionActionSlot; a11y?: StackA11y; children: CompositionNode[];
} | z.infer<typeof shapeNode> | z.infer<typeof symbolPart> | RepeatNode
 | z.infer<typeof chartNode> | z.infer<typeof gaugeNode>
 | z.infer<typeof dialNode> | z.infer<typeof arcTrackNode> | z.infer<typeof avatarNode> | DialControlNode;
export const compositionNodeSchema = z.lazy(() => z.discriminatedUnion('type', [
  customLightControl, sprinklerControl, videoNode,
  textNode, navigationTile, actionTile, stateTile, statusChip, roomOverviewTile, weatherPanel, alarmPanel, doorTile, settingsLink, roomCard, roomChip, roomNavigationGrid, roomDeviceControlSchema, bedroomControl, remoteNode, vacuumControlSchema, cameraTile, cameraVideo, cameraControls, cameraViewer,
  object({ ...node, type: z.literal('tile-grid'), binding: navigationGridBinding.optional(), props: gridProps, children: z.array(compositionNodeSchema).max(100) }),
  row, localControl, boundControlNode, button, rowCollection, collection, recordForm, recipePart,
  pinnedActions.extend({ children: z.array(compositionNodeSchema).max(1).optional() }),
  infoBox, inlineAlert, statusPill,
  object({ ...node, type: z.literal('paged-row'), props: pagedRowProps, children: z.array(compositionNodeSchema).max(100) }),
  object({ ...node, type: z.literal('section'), props: sectionProps, children: z.array(compositionNodeSchema).max(100) }),
  object({ ...node, type: z.literal('local-tabs'), props: object({ stateId: id, transition: z.literal('canonical-swap@1'), resetOnPresentation: z.boolean().optional(), pinned: z.boolean().optional(),
    scopeProviderId: id.optional(), showsSelector: z.boolean().optional(), retainsAutomaticSelection: z.boolean().optional(),
    automatic: z.array(object({ tabId: id, selectedWhen: predicateSchema })).max(5).optional(),
    /** The tab to open when the one the container would choose cannot be shown (`sh.tab-fallback@1`); absent means the first tab. */
    fallbackTabId: id.optional(),
    /** Where the bar sits and how it labels its tabs (`sh.tab-bar@1`). */
    tabBar: object({ placement: z.enum(['bottom', 'top']), labels: z.enum(['by-size', 'icons', 'titles', 'icons-and-titles']) }).optional() }),
    tabs: z.array(object({ id, label, children: z.array(compositionNodeSchema).max(100), icon: symbol.optional(), centerWhenFits: z.boolean().optional(), ...visibilityFields })).min(2).max(5),
    blocks: z.array(object({ id, tabs: z.union([z.literal('all'), z.array(id).min(1).max(5)]), ...visibilityFields, children: z.array(compositionNodeSchema).max(100) })).max(40).optional() }),
  object({ ...node, type: z.literal('overlay'), props: object({ anchors: z.array(object({ childId: id, anchor: z.enum(overlayAnchors), inset: space })).max(4) }),
    children: z.array(compositionNodeSchema).max(5) }),
  object({ ...node, type: z.literal('status-rail'), props: empty, children: z.array(compositionNodeSchema).max(20) }),
  climateNode,
  object({ ...node, type: z.literal('room-section'), props: roomSectionProps, children: z.array(compositionNodeSchema).max(100) }),
  accountHeader, settingsControl,
  bootstrapMessage, notificationBanner,
  componentRef,
  object({ ...node, type: z.literal('stack'), props: stackProps, action: ruledAction.optional(), a11y: stackA11y.optional(), children: z.array(compositionNodeSchema).max(100) }),
  shapeNode, symbolPart,
  object({ ...node, type: z.literal('repeat'), props: repeatProps, children: z.array(compositionNodeSchema).min(1).max(2) }),
  chartNode, gaugeNode,
  dialNode, arcTrackNode, avatarNode, dialControlNode,
])) as unknown as z.ZodType<CompositionNode>;
export function compositionChildren(node: CompositionNode): CompositionNode[] {
  return node.type === 'tile-grid' || node.type === 'overlay' || node.type === 'stack' || node.type === 'repeat' || node.type === 'section' || node.type === 'status-rail' || node.type === 'room-section' || node.type === 'paged-row' ? node.children
    : node.type === 'local-tabs' ? [...node.tabs.flatMap(tab => tab.children), ...(node.blocks ?? []).flatMap(block => block.children)]
      : node.type === 'pinned-actions' ? node.children ?? [] : [];
}
/**
 * What a parameter of a saved component takes: an identifier of a data source, a page, a sheet or a local state field, a Home Assistant entity id
 * (`domain.object`), a plain string, or an SF Symbol name.
 */
export const componentStringKinds = ['source-id', 'page-id', 'modal-id', 'entity-id', 'state-id', 'text', 'symbol'] as const;
/** The kinds whose argument is one string, kept in a use's `args`. */
export type ComponentStringKind = typeof componentStringKinds[number];
/** Every kind a parameter takes: the seven string kinds, and `value` (`sh.component-values@1`), whose argument is any JSON in a use's `values`. */
export const componentParamKinds = [...componentStringKinds, 'value'] as const;
export type ComponentParamKind = typeof componentParamKinds[number];
/**
 * The most parameters, bindings and private sources one saved component declares, and (`sh.component-values@1`) the most entries a use's `values`
 * holds and the most bytes of canonical JSON one value takes.
 */
export const COMPONENT_ENTRY_LIMITS = { params: 16, bindings: 128, sources: 8, flows: 8, values: 16, valueBytes: 8192 } as const;
/**
 * One saved component of the document's library (`sh.component-ref@1`). `node` is one node and everything inside it, written once and used by
 * reference. `params` name the per-use settings (each with an optional `label` the Studio shows instead of the name), and `bindings` say which field
 * each one fills: of an inner node, by the node's id and a slash path under it (`props/sourceId`), or of one of the entry's own `sources`, by the
 * source's id and a path under it (`entityId/value`). The field's value in the body or source is the parameter's default.
 *
 * `sources` are data sources the component owns: every use gets its own copy with the id `<reference id>~<source id>`, and a `sourceId` in the
 * body that names one is rewritten to it. `flows` (`sh.repeat@1`) are Data Flows it owns, copied and renamed the same way, which a `repeat` in the body reads. `origin` records which kit the entry was copied from; the app ignores it.
 */
export const componentEntrySchema = object({
  id,
  name: label.refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)),
  origin: object({ id, version: integer(1, 9999) }).optional(),
  params: z.array(object({ name: id, kind: z.enum(componentParamKinds), label: label.refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)).optional() }))
    .max(COMPONENT_ENTRY_LIMITS.params).optional(),
  sources: z.array(object({ id, kind: z.literal('ha-entity'), entityId: object({ type: z.literal('literal'), value: text(160) }) }))
    .max(COMPONENT_ENTRY_LIMITS.sources).optional(),
  /** Data Flows the component owns (`sh.repeat@1`): each use gets its own copy, named like an owned source, and a `providerId` or `sourceId` in the body that names one is rewritten to it. */
  flows: z.array(pipelineSourceSchema).max(COMPONENT_ENTRY_LIMITS.flows).optional(),
  bindings: z.array(object({ param: id, nodeId: id.optional(), sourceId: id.optional(), field: text(160) }))
    .max(COMPONENT_ENTRY_LIMITS.bindings).optional(),
  node: compositionNodeSchema,
});
export type ComponentEntry = z.infer<typeof componentEntrySchema>;
const surface = {
  id, title, icon: symbol, parameters: empty, toolbar, titleSourceId: id.optional(),
  layout: object({
    type: z.literal('column'), padding: insets, spacing: space, maxWidth: width,
    scroll: z.literal('content-fit@1'), chrome: z.literal('canonical-page@1'), ground: z.literal('host'),
  }),
  components: z.array(compositionNodeSchema).max(100),
};
const surfaceGround = z.union([
  z.literal('host'),
  object({
    type: z.literal('scene'), preset: z.literal('weather-atmosphere@1'), sourceId: id,
  }),
]);
/** A page's column, with the switch that lays its sections out in two sides while the Duo is partly folded (`sh.fold-sides@1`). A sheet has no such switch. */
const pageLayout = object({
  type: z.literal('column'), padding: insets, spacing: space, maxWidth: width,
  scroll: z.literal('content-fit@1'), chrome: z.literal('canonical-page@1'), ground: z.literal('host'),
  foldSides: foldSidesSchema.optional(),
});
/**
 * What a page hides of the app's chrome while it is the top page (`sh.page-chrome-hide@1`): the tab bar, and the `button` and `shell-header` items of the app's
 * header groups named by id. Hiding is the only direction. The shell menu cannot be hidden and a page that replaces the toolbar has no inherited items to drop.
 */
const pageHides = object({ tabs: z.boolean().optional(), items: z.array(id).max(32).optional() });
/** How a page opens in a window wide enough for two columns (`sh.page-wide-open@1`): beside the page it came from, the whole window, or by the columns' own rule. */
export const wideOpenValues = ['automatic', 'full', 'beside'] as const;
const page = object({ ...surface, layout: pageLayout, hides: pageHides.optional(), wideOpen: z.enum(wideOpenValues).optional(), navigation: z.discriminatedUnion('type', [
  object({ type: z.literal('stack') }),
  object({ type: z.literal('navigation-columns'), placeholder: title, standalone: z.boolean(), onDemand: z.boolean().optional() }),
]) });
/**
 * A surface a sheet's `push` reaches without leaving the sheet (`sh.sheet-levels@1`). It is a surface with no route style, no presentation and none of the
 * page-only fields: no tab, route, `initialPageId` or `present` names it, and a `push` to it is valid only from a sheet or another level.
 */
const level = object({ ...surface });
const modal = object({
  ...surface,
  layout: object({
    type: z.literal('column'), padding: insets, spacing: space, maxWidth: width,
    scroll: z.literal('content-fit@1'), chrome: z.literal('canonical-page@1'), ground: surfaceGround,
  }),
  presentation: object({
    type: z.literal('sheet'), width: z.enum(['form', 'page']),
    adaptive: z.boolean().optional(),
    fullScreen: z.boolean().optional(),
    /** Fade the root content as one group after the system sheet presentation. */
    reveal: z.literal('grouped').optional(),
    /** Start Weather panels at their authored modes for a fresh presentation, then share one mode per source across its sheet levels. */
    weatherModeScope: z.literal('presentation').optional(),
    /** Text in the system navigation subtitle on the modal root; pushed levels do not inherit it. */
    subtitle: textValue(240, true).optional(),
    height: z.discriminatedUnion('type', [
      object({ type: z.literal('full') }),
      object({ type: z.literal('fitted'), follows: z.enum(['root', 'top-page']), firstOpen: z.literal('canonical@1') }),
    ]),
    appearance: z.enum(['system', 'dark']), placement: z.literal('canonical-sheet@1'),
    grabber: z.literal('canonical'), navigation: z.literal('local-stack@1'),
    close: object({
      type: z.literal('close'), visibility: z.enum(['root-only', 'all-depths']),
      placement: z.literal('trailing'), rail: z.enum(['automatic', 'keep-horizontal-when-allowed']),
      guard: object({ type: z.literal('none') }),
    }),
  }),
});
/**
 * One record page of todo lists: the definition the app used to read from house configuration's `chores.pages`. A `collection`
 * node with the `todo` template names this source's id as its provider; its forms are `<id>-add` and `<id>-edit`.
 * A list's `visibleWhen` accepts only a viewer rule naming user ids, hidden until the user is known (a list is read where
 * only the user id is known).
 */
const todoEntity = object({ type: z.literal('literal'), value: text(160) });
export const todoCollectionSource = object({
  id, kind: z.literal('model'), model: z.literal('todo-collection@1'),
  inputs: object({
    title,
    lists: z.array(object({
      title: label, entityId: todoEntity, completionScript: todoEntity.optional(),
      hideCompleted: z.boolean(), hideWhenNoOpenItems: z.boolean(), ...visibilityFields,
    })).min(1).max(32),
    addAction: z.discriminatedUnion('type', [
      object({ type: z.literal('task'), defaultAssignee: text(160, true) }),
      object({ type: z.literal('grocery'), entityId: todoEntity }),
      object({ type: z.literal('admin'), entityId: todoEntity }),
    ]),
    hideListHeaders: z.boolean(), hiddenByVacation: z.boolean(),
    empty: object({ title, description: text(2000, true) }),
    personalization: object({ residentId: id, ownTitle: title, otherTitle: title, ownEmptyDescription: text(2000, true).optional() }).optional(),
  }),
});
const source = z.discriminatedUnion('kind', [
  object({ id, kind: z.literal('ha-entity'), entityId: value(160, false) }),
  z.discriminatedUnion('model', [
    object({ id, kind: z.literal('model'), model: z.literal('settings-provider@1'),
      inputs: object({ providerId: id, domain: z.enum(['household', 'away', 'preferences', 'feedback', 'profile', 'performance']) }) }),
    object({
      id, kind: z.literal('model'), model: z.literal('home-status@1'),
      inputs: object({
        projection: z.enum(['lights', 'climate', 'occupancy', 'contacts', 'air-quality', 'entity']),
        format: z.enum(['summary', 'room', 'item', 'detail']),
        entityIds: z.array(object({ type: z.literal('literal'), value: text(160) })).max(128),
        rangeEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        secondaryEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        alarmEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        awayEntityIds: z.array(object({ type: z.literal('literal'), value: text(160) })).max(16),
        colorEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        members: z.array(object({
          entityId: object({ type: z.literal('literal'), value: text(160) }), title,
          contactCount: integer(1, 128), contactKind: z.enum(['door', 'window']),
        })).max(128).optional(),
      }),
      labels: object({
        idle: title, active: title, countSuffix: text(80, true),
        loading: title, unavailable: title, empty: title, hidden: title,
      }),
    }),
    object({
      id, kind: z.literal('model'), model: z.literal('home-weather@1'),
      inputs: object({
        weatherEntityId: object({ type: z.literal('literal'), value: text(160) }),
        sunEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        airQualityEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        units: z.literal('source@1'),
      }),
    }),
    object({ id, kind: z.literal('model'), model: z.literal('home-light@1'),
      inputs: object({ entityId: object({ type: z.literal('literal'), value: text(160) }),
        memberEntityIds: z.array(object({ type: z.literal('literal'), value: text(160) })).max(64).optional() }) }),
    ...roomDeviceSourceSchema.options,
    ...deviceProviderSchemas,
    bedroomSourceSchema,
    remoteSourceSchema,
    object({ id, kind: z.literal('model'), model: z.literal('vacuum@1'), inputs: vacuumDescriptorSchema }),
    object({ id, kind: z.literal('model'), model: z.literal('profile-account@1') }),
    object({ id, kind: z.literal('model'), model: z.literal('camera-stream@1'), inputs: cameraInputs, labels: cameraLabels }),
    object({ id, kind: z.literal('model'), model: z.literal('power-toggle@1'), inputs: object({ entityId: value(160, false) }) }),
    object({ id, kind: z.literal('model'), model: z.literal('alarm-mode@1'),
      inputs: object({ entityId: object({ type: z.literal('literal'), value: text(160) }) }) }),
    object({ id, kind: z.literal('model'), model: z.literal('security-door@1'),
      inputs: object({ entityId: object({ type: z.literal('literal'), value: text(160) }), kind: z.enum(['lock', 'garage']) }) }),
    object({ id, kind: z.literal('model'), model: z.literal('sprinkler-state@1'),
      inputs: object({
        title, lowBatteryPercent: z.number().min(0).max(100),
        stateEntityId: object({ type: z.literal('literal'), value: text(160) }),
        modeEntityId: object({ type: z.literal('literal'), value: text(160) }),
        batteryEntityId: object({ type: z.literal('literal'), value: text(160) }),
        faultEntityId: object({ type: z.literal('literal'), value: text(160) }),
        nextWateringEntityId: object({ type: z.literal('literal'), value: text(160) }),
        hubConnectedEntityId: object({ type: z.literal('literal'), value: text(160) }),
        rainDelayEntityId: object({ type: z.literal('literal'), value: text(160) }),
        smartWateringEntityId: object({ type: z.literal('literal'), value: text(160) }),
        zones: z.array(object({
          valveEntityId: object({ type: z.literal('literal'), value: text(160) }),
          programEntityId: object({ type: z.literal('literal'), value: text(160) }),
          historyEntityId: object({ type: z.literal('literal'), value: text(160) }),
        })).min(1).max(32),
      }) }),
    object({ id, kind: z.literal('model'), model: z.literal('household-away-status@1'),
      inputs: object({ entityId: object({ type: z.literal('literal'), value: text(160) }) }) }),
    object({
      id, kind: z.literal('model'), model: z.literal('inventory-summary@1'),
      inputs: object({
        totalEntityId: object({ type: z.literal('literal'), value: text(160) }),
        expiringEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        expiringLocation: text(80).optional(),
        spaceEntityIds: z.array(object({ type: z.literal('literal'), value: text(160) })).min(1).max(64),
      }),
      labels: object({
        singular: label, plural: label, expiringSuffix: label, separator: text(80, true),
        loadingText: title, unavailableText: title,
      }),
    }),
    object({
      id, kind: z.literal('model'), model: z.literal('room-navigation@1'),
      ranking: z.enum(['configured', 'visits-descending-configured-ties@1']),
      visitScriptEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
      items: z.array(object({
        id, title, icon: symbol, fill: solidFill,
        counterEntityId: object({ type: z.literal('literal'), value: text(160) }).optional(),
        visibility: roomVisibility.optional(), visitKey: label.optional(), action: navigationAction, bodyHint: title,
      })).max(64),
    }),
    climateSourceSchema,
    object({
      id, kind: z.literal('model'), model: z.literal('todo-counts@1'),
      inputs: object({
        lists: z.array(object({ entityId: object({ type: z.literal('literal'), value: text(160) }), overdue: z.boolean() })).min(1).max(64),
      }),
      labels: object({
        openSuffix: label, overdueSuffix: label, separator: text(80, true),
        zeroText: title, loadingText: title, unavailableText: title,
      }),
    }),
    object({ id, kind: z.literal('model'), model: z.literal('inventory-list@1'),
      inputs: object({ space: z.enum(['all-food', 'pantry', 'fridge', 'freezer', 'spice-rack', 'cabinet']) }) }),
    todoCollectionSource,
    pipelineSourceSchema,
    appStateSourceSchema,
  ]),
]);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const asset = object({
  id, role: z.enum(['backdrop', 'content-image']),
  source: object({ type: z.literal('publisher'), path: text(100) }),
  sha256: hash, mimeType: z.enum(['image/png', 'image/jpeg']), byteLength: integer(1, 8388608),
  pixelWidth: integer(1, 8192), pixelHeight: integer(1, 8192),
});
const background = z.discriminatedUnion('type', [
  object({ type: z.literal('solid'), token: z.literal('shell-base@1') }),
  object({
    type: z.literal('downloaded'), assetId: id, recipe: z.literal('house-r3@1'),
    blur: z.discriminatedUnion('type', [
      object({ type: z.literal('fixed'), percent: integer(0, 100) }),
      object({ type: z.literal('preference'), key: z.literal('backdrop-blur'), initialPercent: integer(0, 100) }),
    ]),
    scrim: z.discriminatedUnion('type', [
      object({ type: z.literal('canonical@1') }),
      object({
        type: z.literal('gradient'), increasedContrastBoost: z.number().min(0).max(0.1),
        stops: z.array(object({ location: z.number().min(0).max(1), opacity: z.number().min(0).max(0.9) })).min(2).max(8),
      }),
    ]),
    motion: z.literal('stationary@1'), reducedTransparency: z.literal('canonical-base@1'),
  }),
]);

/** Delivery changes appearance only. The engine retains every state, control and update decision. */
export const activityPresentationSchema = object({
  id, jobId: id, type: z.literal('activity-presentation@1'),
  title: text(32).refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)),
  glyph: z.enum(['fan', 'dishwasher', 'dryer', 'washer', 'vacuum', 'hot_flash', 'generic']),
  tint: z.enum(['engine', 'neutral', 'air', 'cleaning', 'water', 'cooling']),
  source: z.literal('activity-engine@1'), privacy: z.literal('system-sensitive@1'),
  updates: z.literal('engine@1'), intents: z.literal('engine-safe@1'),
});
/** A plain route path: lower-case, hyphenated. Aliases and link prefixes follow the same rule as `path`. */
const routePath = text(80).regex(/^[a-z][a-z0-9-]{0,79}$/);
export const extensionPresentationSchema = object({
  type: z.literal('native-extensions@1'), watch: z.literal('stub@1'),
  routes: z.array(object({
    id, path: text(80).regex(/^[a-z][a-z0-9-]{0,79}$/), pageId: id,
    title: label.refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)),
    summary: title.refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)),
    icon: text(80).regex(/^[a-z0-9][a-z0-9.-]{0,79}$/),
    tabId: id.optional(), anchors: z.array(object({ fragment: id, modalId: id })).max(32).optional(),
    /** Other paths that open the route (older links); unique across every route path and alias. */
    aliases: z.array(routePath).max(8).optional(),
    /** Words that find the route in Spotlight and Siri besides its title. */
    keywords: z.array(text(40).refine(value => !/[\p{Cc}\p{Cf}]/u.test(value))).max(12).optional(),
    /** Whether Siri and Shortcuts suggest the route by name. Every route can still be named in a phrase. */
    siri: z.boolean().optional(),
    /** Viewer predicates only: the catalog is built without entity state. The compiler rejects anything else. */
    visibleWhen: predicateSchema.optional(),
  })).max(64),
  /** The first path segments that mark a link as the dashboard's. The app reads three legacy slugs while this is absent. */
  linkPrefixes: z.array(routePath).min(1).max(8).optional(),
  cameras: z.array(object({
    entityId: text(160).regex(/^camera\.[a-z0-9_]+$/),
    title: label.refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)),
    liveLabel: text(40).refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)),
    unavailableLabel: label.refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)),
  })).max(32),
}).refine(value => new TextEncoder().encode(JSON.stringify(value)).byteLength <= 32_768);

/** Closed first-slice grammar. Semantic compilation and native preparation remain separate gates. */
export const compositionDocumentSchema = object({
  schemaVersion: z.literal('2.0'), id, name: title,
  theme: object({ appearance: z.literal('dark'), tokens: z.literal('canonical@1'), typography: z.literal('dynamic-type@1'), background }),
  navigation: object({
    initialPageId: id, initialTabId: id.nullable(), initialArguments: empty,
    tabs: z.array(object({ id, label, icon: symbol, pageId: id, arguments: empty, ...visibilityFields, ...badgeField })).max(8),
    policy: object({
      type: z.literal('canonical-shell@1'), tabSwitch: z.literal('preserve-cut@1'), reselect: z.literal('pop-root-then-scroll@1'),
      stackMotion: z.literal('canonical-stack@1'), restoration: z.literal('scene@1'), selectionWhileModal: z.literal('reject'),
    }),
    chrome: object({ groups }),
    /** Whether the tab bar shows on every page or on a root page only (`sh.tabs-visibility@1`). Absent means `always`. */
    tabsVisibility: z.enum(['always', 'root-only']).optional(),
  }),
  pages: z.array(page).min(1).max(256), modals: z.array(modal).max(256),
  /** The surfaces a sheet's `push` reaches inside the sheet (`sh.sheet-levels@1`). Absent means none. */
  levels: z.array(level).max(256).optional(),
  dataSources: z.array(source).max(1000), variables: empty, assets: z.array(asset).max(100),
  localState: z.array(localFieldSchema).max(100).optional(),
  liveActivities: z.array(activityPresentationSchema).max(16),
  extensions: extensionPresentationSchema.optional(),
  /** The style library `state-tile` nodes apply by id (`sh.state-style@1`). */
  stateStyles: stateStyleLibrarySchema.optional(),
  /** The saved components `component-ref` nodes use by id (`sh.component-ref@1`). Absent means none. */
  componentLibrary: z.array(componentEntrySchema).max(100).optional(),
  /** Reusable named logic, in a draft only (`logic-library.ts`): worked out into plain operands and conditions before compiling, and refused in a publication. */
  logicLibrary: logicLibrarySchema.optional(),
  studioCanvas: z.json().optional(),
  logicUseBindings: logicUseBindingsSchema.optional(),
  bootstrap: object({
    type: z.literal('native-bootstrap@1'), arrivalAnnouncement: title,
    /** Never read or offered: the app words its own recovery. Accepted only so a layout saved before the field was retired still opens. */
    recovery: object({ loadingTitle: title, unavailableTitle: title, unavailableMessage: text(2000), retryLabel: label }).optional(),
    setup: z.array(object({
      permission: z.enum(['notifications', 'time-sensitive', 'location']), explanation: text(2000).optional(),
    })).length(3),
  }).optional(),
});
const compositionPublicationDocumentSchema = compositionDocumentSchema.superRefine((document, context) => {
  const inspectNode = (node: CompositionNode, path: (string | number)[]): void => {
    if (node.type === 'form' && node.props.flow !== undefined && node.props.fallback !== undefined) context.addIssue({
      code: 'custom', path: [...path, 'props', 'fallback'], message: 'unknown_field', params: { shCode: 'unknown_field' },
    });
    if (node.type === 'local-tabs') {
      node.tabs.forEach((tab, tabIndex) => tab.children.forEach((child, index) => inspectNode(child, [...path, 'tabs', tabIndex, 'children', index])));
      node.blocks?.forEach((block, blockIndex) => block.children.forEach((child, index) => inspectNode(child, [...path, 'blocks', blockIndex, 'children', index])));
    } else if ('children' in node && node.children) node.children.forEach((child, index) =>
      inspectNode(child, [...path, 'children', index]));
  };
  document.pages.forEach((page, index) => page.components.forEach((node, offset) =>
    inspectNode(node, ['pages', index, 'components', offset])));
  document.modals.forEach((modal, index) => modal.components.forEach((node, offset) =>
    inspectNode(node, ['modals', index, 'components', offset])));
  document.levels?.forEach((level, index) => level.components.forEach((node, offset) =>
    inspectNode(node, ['levels', index, 'components', offset])));
  document.componentLibrary?.forEach((entry, index) => inspectNode(entry.node, ['componentLibrary', index, 'node']));
});
export const compositionPublicationSchema = object({
  envelopeVersion: z.literal('2.0'), publisherId: id, revision: integer(1, Number.MAX_SAFE_INTEGER),
  updatedAt: text(40), publishedAt: text(40), capabilities: z.array(text(160)).max(1000),
  assetManifestSha256: hash, document: compositionPublicationDocumentSchema,
});
export const compositionDraftPublicationSchema = compositionPublicationSchema.omit({ document: true }).extend({ document: compositionDocumentSchema });
export type CompositionDocument = z.infer<typeof compositionDocumentSchema>;
export type CompositionPublication = z.infer<typeof compositionPublicationSchema>;
export { type Operand, type Predicate, type CallService } from './expression';
export type CompositionGroups = z.infer<typeof groups>;
export type CompositionRead = z.infer<typeof read>;
export type CompositionValue = z.infer<ReturnType<typeof value>> | z.infer<ReturnType<typeof textValue>>;
