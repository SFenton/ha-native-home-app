import { z } from 'zod/v4';
import { BOUND_INPUT_CAPABILITY, boundControlActions, boundControlProps, boundControlRequiredActions, boundControlRequiredProps, kindDependentActions, kindDependentProps } from './bound-control';
import { settingsDomain, settingsDestination, settingsItem, settingsFixedItems, type SettingsKind } from './settings';
import { CLIMATE_AWAY_CAPABILITY, CLIMATE_MENUS_CAPABILITY, CLIMATE_MENUS_PROJECTION, CLIMATE_TOGGLE_CAPABILITY, CLIMATE_TOGGLE_PROJECTION, climateCapabilities, climateCapability, validateClimateControl, validateClimateInputs, type ClimateProps } from './climate';
import { bodyCount, bodyHeight, checkedBody, childLists, COMPONENT_LIMITS, COMPONENT_REF_CAPABILITY, COMPONENT_VALUES_CAPABILITY, derivedId, fieldsOverlap, expandDocument, expandRef, expandSources, fieldKind, findNode, findNodePath, isSourceKey, ownedSources, readField,
  type DocumentSource } from './components';
import { baseTextStyles, compositionChildren, compositionDocumentSchema, type CompositionAction, type CompositionDocument, type CompositionGroups,
  climateMenusControlNodeSchema, climateToggleControlNodeSchema, isBedSideDialControlNode,
  isClimateMenusControlNode, isClimateToggleControlNode, isFlowFormProps, type CompositionActionSlot,
  type CompositionNode, type ComponentEntry, type ComponentRefNode,
  type CompositionRead, type CompositionValue, type LegacyBoundControlNode, type RepeatNode } from './schema';
import type { Shape } from './pipeline/shape';
import { shapeAt } from './pipeline/shape';
import { assertCompositionBounds, canonicalOfBounded, CompositionValidationError, MAX_COMPOSITION_BYTES,
  pointer, reject, type CompositionIssue } from './json';
import { acceptsLocalValue, initialLocalValue } from './shell';
import { deviceControlModel, isRoomDeviceSource, validateDeviceControl, validateDeviceSource, type RoomDeviceControl } from './room-devices';
import { bedScopeProblems, bedroomCapabilities, bedroomProviders, bedroomWeekdays } from './bedroom';
import { appLaunchCapability, APP_LAUNCH_PROJECTION, remoteCapabilities, remoteControlIssues } from './remote';
import { deviceProviderCapabilities, isDeviceProvider, deviceProviderIssues, remoteUsesSpeakerTargets } from './device-providers';
import { callServiceSchema, checkCallService, checkOperand, checkPredicate, operandKind, operandSchema, predicateSchema, type BudgetAccountingObserver, type CallService, type EnabledWhen, type ExpressionFacts, type ItemScope, type Operand, type Predicate, type WhenUnknown } from './expression';
import { checkStateStyleLibrary, checkStateTileBinding, isStateTileFaceBinding, isStateTileWakeFaceBinding, usesFillInk, usesGlyphTint, usesStateFills } from './state-styles';
import { identifierSchema } from '../validation';
import { APP_STATE_CAPABILITY } from './app-state';
import {
  checkModelRead, isWeatherSource, modelReadFields, readsWeatherForecast, weatherForecastReadScope, weatherRecordSets,
  WEATHER_BRIEFING_READS_CAPABILITY, WEATHER_CURRENT_READS_CAPABILITY, WEATHER_FORECAST_READS_CAPABILITY,
  WEATHER_HOURLY_RECORDS_CAPABILITY, WEATHER_SUMMARY_READS_CAPABILITY,
} from './model-reads';
import { pendingCompositionCapabilities } from './pending';
import { navigationGridSourceId, navigationItemsGridCapability } from './navigation-grid';
import { CAMERA_PREVIEW_PROJECTION, cameraTileFaceCapability, videoCameraSourceCapability } from './camera';
import { cameraVideoSources } from './camera-tile-edit';
import { checkPipelineProvider, checkPipelineRead, checkPipelineSource, checkRepeatProvider } from './pipeline/compile';
import { checkRepeat, REPEAT_PAGING_OPTIONS, REPEAT_PRESENTATION, usesRepeatPagingOptions, usesRepeatPresentation } from './repeat';
import { repeatChildRole, repeatHost } from './repeat-collection';
import { checkChartOperandKind, checkChartSource } from './chart-source';
import { tileInkDefault } from './tile-ink-gate';
import { expandBounded, expandLogic, logicSampleArguments, remapLogicIssues, type LogicEntry } from './logic-library';
import { badgeNodeKinds, expandBadgeSettings, initialsReadable, MAX_BADGE_TEXT, remapBadgeIssues } from './profile-badges';
import { swipeProblems, type SwipeTile, type TileSwipe } from './tile-swipe';
import { CONTINUOUS_COMMIT_CAPABILITY, type CommitPolicy, type ContinuousActionSlot } from './continuous-commit';
import { ACTION_LIMITS, ACTION_SEQUENCE_CAPABILITY, ACTION_UNDO_CAPABILITY, OPTIMISTIC_TARGETS_CAPABILITY, localOperand, localScalar, visitActionSteps, type ActionStep, type SequenceAction } from './action-schema';
import { CONTINUOUS_FOLLOW_CAPABILITY, type FollowPolicy } from './continuous-follow';
import { overviewWordKeys, wordKeysFor, wordProblems, type StateWords } from './state-words';
import { isOverviewPowerPair } from './overview-tile-edit';
import { groupProblems } from './grid-groups';
import { lateSpans, type FoldSide } from './fold-sides';
import { PIPELINE_LIMITS, pipelineSourceSchema, type PipelineSource } from './pipeline/schema';
import {
  DIAL_BED_SIDE_TARGET_CAPABILITY, DIAL_CAPTION_CONTEXT_CAPABILITY, DIAL_SYSTEM_INK_CAPABILITY,
  DIAL_TEMPERATURE_COMMAND_CAPABILITY, captionTemplateProblem, dialControlProblems, tokenProblem,
} from './dial-control';
import { vacuumCapabilities, vacuumPrimitiveCapabilities, validateVacuumControl, validateVacuumDescriptor, type VacuumControl } from './vacuum';
import { CompositionReferences, type CompositionDependencies } from './dependencies';
import { emitSchemaAccounting, expandSchemaIssues, isAccountingObserverFailure, observeSchemaRefusal, rethrowAccountingObserverFailure, withSchemaAccounting } from './studio-logic/accounting';
import { readStudioCanvas, type DraftCanvasLayout } from './studio-logic/layout';
import { WEATHER_MODE_SCOPE_CAPABILITY } from './weather-mode-scope';
import { SHEET_REVEAL_CAPABILITY, supportsSheetReveal } from './sheet-reveal';
import { FORM_PRESENTATION_CAPABILITY } from './form-presentation';
import { checkFormFlow, FORM_CAMERA_CAPABILITY, FORM_FLOW_CAPABILITY, FORM_FLOW_FIELDS_CAPABILITY, FORM_ATTACHMENTS_CAPABILITY, formFlowCapabilities } from './form-flow';
import { SHEET_SUBTITLE_CAPABILITY } from './sheet-subtitle';
import { COLLECTION_LIST_APPEARANCE_CAPABILITY } from './collection-list-appearance';
import { SHEET_MODAL_PUSH_CAPABILITY } from './global-chrome';
import { checkScheduleEditor, SCHEDULE_EDITOR_CAPABILITY, SCHEDULE_MODES_CAPABILITY, scheduleAutoEnableBlocker, scheduleLegacyBlockerKey, scheduleUsesModes } from './schedule-editor';
import { isValidSteppedRange, onGrid } from './number-grid';
import { checkStructuredRead } from './structured-read';
import { HTTP_REQUEST_CAPABILITY, REMOTE_IMAGE_CAPABILITY, httpBindingTarget } from './http-request';
import { httpDocumentIssues } from './http-request-compile';
import { fitsParameter, parameterProblems, parameterShape } from './present-action';
import { isAssignable } from './pipeline/shape';
import { newFacts, typeOperand } from './pipeline/typing';
export { SHEET_MODAL_PUSH_CAPABILITY } from './global-chrome';

const referenceCache = new WeakMap<object, CompositionDependencies>();

/** Reuse the native shape without its lenient semantic pass; adapters run the scoped checker once. */
export const compositionCallShape = callServiceSchema.clone({ ...callServiceSchema.def, checks: [] });

export function absorbCompositionExpressionCapabilities(facts: ExpressionFacts, into: Set<string>, kind: 'expression' | 'call' = 'expression'): void {
  if (facts.usedOperands) into.add('sh.operands@1');
  for (const need of facts.needs) into.add(`sh.${need}@1`);
  if (facts.references.length || facts.optimisticReferences.length) into.add('sh.bindings@1');
  if (kind === 'call') into.add('sh.call-service@1');
}

export function compositionDependencyIssues(dependencies: readonly { from: string; to: string; path: string }[]): CompositionIssue[] {
  const issues: CompositionIssue[] = [];
  for (const edge of dependencies) {
    const pending = [edge.to], seen = new Set<string>();
    while (pending.length) {
      const id = pending.pop()!;
      if (id === edge.from) { issues.push({ code: 'invalid_combination', pointer: edge.path }); break; }
      if (!seen.has(id)) { seen.add(id); pending.push(...dependencies.filter(item => item.from === id).map(item => item.to)); }
    }
  }
  return issues;
}

/** A source needs its binding envelope as well as the pipeline's local requirements. */
export function checkCompositionPipelineSource(source: PipelineSource, at: string, ordinal = 1, accountingObserver?: BudgetAccountingObserver): ReturnType<typeof checkPipelineSource> {
  const facts = accountingObserver ? checkObservedPipelineSource(source, at, accountingObserver) : checkPipelineSource(source, at);
  if (ordinal > PIPELINE_LIMITS.pipelines) facts.issues.push({ code: 'limit_exceeded', pointer: at });
  return { ...facts, capabilities: [...new Set(['sh.bindings@1', ...facts.capabilities])].sort() };
}

function checkObservedPipelineSource(source: PipelineSource, at: string, observer: BudgetAccountingObserver): ReturnType<typeof checkPipelineSource> {
  try { return checkPipelineSource(source, at, observer); }
  catch (error) { rethrowAccountingObserverFailure(error); }
}

/** Fragment checking permits external reads; a consuming document additionally resolves those reads. */
export function checkCompositionPipelineBundle(sources: readonly PipelineSource[], at = '/dataSources', accountingObserver?: BudgetAccountingObserver): ReturnType<typeof checkPipelineSource> & { sources: ReturnType<typeof checkPipelineSource>[] } {
  const facts = sources.map((source, index): ReturnType<typeof checkPipelineSource> => {
    let parsed: PipelineSource;
    try { parsed = parseCompositionShape(pipelineSourceSchema, source, accountingObserver, `${at}/${index}`); }
    catch (error) {
      if (!(error instanceof CompositionValidationError) || isAccountingObserverFailure(error)) throw error;
      return { issues: error.issues.map(issue => ({ ...issue, pointer: `${at}/${index}${issue.pointer}` })), entities: [], reads: [], dependencies: [], capabilities: [] };
    }
    return checkCompositionPipelineSource(parsed, `${at}/${index}`, index + 1, accountingObserver);
  });
  const dependencies = facts.flatMap(fact => fact.dependencies);
  const issues = [...facts.flatMap(fact => fact.issues), ...compositionDependencyIssues(dependencies)];
  return {
    sources: facts, issues: issues.length ? new CompositionValidationError(issues).issues : [],
    entities: facts.flatMap(fact => fact.entities), reads: facts.flatMap(fact => fact.reads), dependencies,
    capabilities: [...new Set(facts.flatMap(fact => fact.capabilities))].sort(),
  };
}

export const firstSliceCapabilities = [
  'sh.actions.navigation@1', 'sh.assets.publisher@1', 'sh.backdrop@1', 'sh.bindings@1', 'sh.chrome@1',
  'sh.composition@1', 'sh.grid@1', 'sh.page@1', 'sh.power-toggle@1', 'sh.sheet@1', 'sh.shell@1',
  'sh.symbols@1', 'sh.text@1', 'sh.tiles@1',
] as const;
/**
 * `sh.tile-ink-default@1`: a capability with no field. While the gate {@link tileInkDefault} is on, every document the Studio compiles declares it, because the Studio's tiles draw the primary ink
 * (white on a page and in a dark sheet) for an icon with no colour of its own and for the state line; an app that predates it draws the muted grey.
 * The native app ships the id, so the shared default is on (`src/shared/composition/tile-ink-gate.ts`).
 * A publication made before it lists no such id: {@link legacyManifest} is what that manifest looked like (`build/design/sim-fidelity-contract.md`, section 1).
 */
export const INK_DEFAULT_CAPABILITY = 'sh.tile-ink-default@1';
export const TILE_SWIPE_OPTIONS_CAPABILITY = 'sh.tile-swipe-options@2';
export const TILE_LAYOUT_OPTIONS_CAPABILITY = 'sh.tile-layout-options@2';
/** A state tile whose body runs one of its buttons, whose button holds the in-progress look, or whose title follows the viewer. */
export const TILE_BODY_CAPABILITY = 'sh.tile-body@1';
/** A compiled manifest as it was before {@link INK_DEFAULT_CAPABILITY}: the same list without that id. */
export const legacyManifest = (capabilities: readonly string[]): string[] => capabilities.filter(name => name !== INK_DEFAULT_CAPABILITY);
export const supportedCompositionCapabilities: readonly string[] = [
  'sh.repeat-collection@1',
  ACTION_SEQUENCE_CAPABILITY, OPTIMISTIC_TARGETS_CAPABILITY, ACTION_UNDO_CAPABILITY,
  ...firstSliceCapabilities, 'sh.grid-dynamic-type@1', 'sh.sheet-fit@1', 'sh.tile-presentation@1',
  'sh.inventory-summary@1', ...climateCapabilities, 'sh.todo-counts@1',
  'sh.settings-link@1', 'sh.settings-controls@1', 'sh.room-navigation@1', 'sh.room-card@1',
  'sh.room-chip@1', 'sh.room-power-icon@1', 'sh.room-section@1', 'sh.room-visibility@1',
  ...bedroomCapabilities, 'sh.sprinkler-state@1', ...vacuumCapabilities,
  'sh.inventory-list@1', 'sh.household-away-status@1', 'sh.profile-account@1',
  'sh.bootstrap-policy@1', 'sh.bootstrap-message@1', 'sh.bootstrap-notifications@1',
  'sh.section@1', 'sh.rows@1', 'sh.local-tabs@1', 'sh.local-state@1',
  'sh.local-controls@1', 'sh.primary-button@1', 'sh.row-collection@1',
  'sh.text-ops@1','sh.collection-ops@1','sh.calendar-ops@1','sh.route-arguments@1','sh.local-state-read@1','sh.pipeline-dynamic-entity@1','sh.pipeline-registry@1','sh.pipeline-debounce@1','sh.pipeline-cursor@1','sh.pipeline-interval@1',
  'sh.collection@1', 'sh.form@1', 'sh.recipe-part@1', 'sh.pinned-actions@1',
  'sh.modal-handoff@1', 'sh.bedroom-collection-links@1',
  'sh.navigation-columns@1',
  'sh.adaptive-presentation@1',
  'sh.pinned-tabs@1', 'sh.supporting-text-styles@1', 'sh.section-title@1', 'sh.surface-title-source@1',
  'sh.shell-header@1',
  'sh.collection-navigation@1',
  'sh.info-box@1', 'sh.status-pill@1', 'sh.paged-row@1',
  'sh.schedule-date-fields@1', SCHEDULE_EDITOR_CAPABILITY,
  'sh.presentation-providers@1', 'sh.pinned-form-actions@1', 'sh.section-grid@1', 'sh.full-screen-modal@1', 'sh.module-settings-rows@1',
  'sh.home-status@1', 'sh.status-chip@1', 'sh.status-rail@1', 'sh.room-overview-tile@1',
  'sh.home-light@1', 'sh.room-light-power@1', 'sh.power-labels@1', 'sh.home-weather@1', 'sh.weather-panel@1',
  'sh.bathroom-fan@1', 'sh.grill@1',
  ...remoteCapabilities,
  ...deviceProviderCapabilities,
  'sh.remote-speaker-targets@1',
  'sh.camera-stream@1', 'sh.camera-tile@1', 'sh.camera-video@1', 'sh.camera-controls@1', 'sh.camera-viewer@1',
  'sh.activity-presentation@1', 'sh.native-extensions@1', 'sh.route-links@1',
  'sh.call-service@1', 'sh.bound-control@1', 'sh.visible-when@1', 'sh.selected-when@1', 'sh.operands@1',
  'sh.todo-collection@1', 'sh.state-style@1',
  // Shipped by the app (native-ingest L0 to L3, NT1 and L1b); they stay listed here so the Studio compiles them.
  'sh.action-rules@1', 'sh.app-state@1', 'sh.badges@1', 'sh.component-ref@1', 'sh.conditions@1', 'sh.confirm-when@1', 'sh.enabled-when@1',
  'sh.home-status-counts@1', 'sh.overlay@1', 'sh.rules@1', 'sh.tab-bar@1', 'sh.tab-blocks@1', 'sh.tab-fallback@1', 'sh.tile-look@1', 'sh.tile-parts@1',
  'sh.list-read@1', 'sh.raw-state@1', 'sh.state-style-fills@1',
  'sh.bound-options-read@1', 'sh.tile-disc-rules@1', 'sh.grid-min-columns@1', 'sh.bound-row-parts@1', 'sh.check-face@1',
  'sh.pipeline@1', 'sh.pipeline-operands@1', 'sh.list-parts@1', 'sh.text-case-words@1', 'sh.solid-appearance@1', 'sh.tile-ink@1', 'sh.tile-ground@1', TILE_BODY_CAPABILITY,
  // Shipped at native-home ios/v2611.18.09.
  'sh.arc-track@1', 'sh.chart@1', 'sh.choice-icons@1', 'sh.count@1', 'sh.countdown@1', 'sh.dial@1',
  'sh.duration-format@1', 'sh.entity-time@1', 'sh.flow-extras@1', 'sh.grid-state-groups@1', 'sh.linear-gauge@1',
  'sh.math-truncate@1', 'sh.repeat@1', 'sh.stack@1', 'sh.state-words@1', 'sh.surface-controls@1',
  'sh.surface-orientation@1', 'sh.symbol-part@1', 'sh.text-style@1', 'sh.tile-swipe@1',
  // Shipped: the app build that lists them is out.
  'sh.flow-average@1', 'sh.fold-sides@1', 'sh.state-style-glyph-tint@1', 'sh.text-keep@1',
  INK_DEFAULT_CAPABILITY,
  // Required by the parity layout and supported by native-home ios/v2611.29.01.
  appLaunchCapability, 'sh.bed-scope-context@1', 'sh.bedside-power-disc@1', 'sh.bedside-tile-face@1',
  CLIMATE_MENUS_CAPABILITY, CLIMATE_TOGGLE_CAPABILITY, cameraTileFaceCapability,
  DIAL_BED_SIDE_TARGET_CAPABILITY, DIAL_CAPTION_CONTEXT_CAPABILITY, 'sh.dial-control@1',
  DIAL_SYSTEM_INK_CAPABILITY, DIAL_TEMPERATURE_COMMAND_CAPABILITY, navigationItemsGridCapability,
  CLIMATE_AWAY_CAPABILITY, 'sh.overview-tile-face@1',
  TILE_LAYOUT_OPTIONS_CAPABILITY, TILE_SWIPE_OPTIONS_CAPABILITY, SHEET_MODAL_PUSH_CAPABILITY, 'sh.overview-glyph-tint@1', COMPONENT_VALUES_CAPABILITY,
  `sh.${REPEAT_PAGING_OPTIONS}@1`, `sh.${REPEAT_PRESENTATION}@1`, 'sh.room-tile-face@1',
  'sh.sheet-levels@1', SHEET_REVEAL_CAPABILITY, SHEET_SUBTITLE_CAPABILITY,
  'sh.ink-rules@1', 'sh.symbol-disc@1', 'sh.stack-background-action@1', 'sh.text-ticker-wrap@1', videoCameraSourceCapability,
  WEATHER_BRIEFING_READS_CAPABILITY, WEATHER_CURRENT_READS_CAPABILITY, WEATHER_FORECAST_READS_CAPABILITY,
  WEATHER_HOURLY_RECORDS_CAPABILITY, WEATHER_SUMMARY_READS_CAPABILITY,
  FORM_CAMERA_CAPABILITY, FORM_FLOW_CAPABILITY, HTTP_REQUEST_CAPABILITY, REMOTE_IMAGE_CAPABILITY,
  FORM_FLOW_FIELDS_CAPABILITY, FORM_ATTACHMENTS_CAPABILITY, SCHEDULE_MODES_CAPABILITY, BOUND_INPUT_CAPABILITY,
  CONTINUOUS_COMMIT_CAPABILITY, CONTINUOUS_FOLLOW_CAPABILITY,
  ...pendingCompositionCapabilities,
];
/** A Home Assistant entity id: `domain.object`. */
const ENTITY_ID = /^[a-z][a-z0-9_]*\.[a-z0-9_]+$/;
const unsupported: Record<string, string> = {
  'room-app-launch': 'room-app-launch', 'section-sides': 'section-sides', 'content-panes': 'content-panes',
  'navigation-columns': 'navigation-columns', fullscreen: 'fullscreen', draft: 'forms',
  'form-actions': 'forms', 'public-https': 'public-assets', count: 'profile-count',
  variable: 'local-state',
  'info-box': 'info-box', 'content-unavailable': 'content-unavailable', 'arc-spinner': 'arc-spinner',
  'pending-value-bar': 'pending-value-bar', 'modal-tab-bar': 'modal-tab-bar', 'sheet-edit-toolbar': 'forms',
  'floating-action-bar': 'floating-action-bar', 'schedule-date-fields': 'schedule-date-fields',
  'paged-row': 'paged-row', 'content-image': 'content-image',
};
/** The texts an operand is certain to be able to draw: a literal text, or any such text a rule can give. A text read from an entity cannot be told ahead. */
function literalTexts(value: Operand): string[] {
  if (value.type === 'literal') return typeof value.value === 'string' ? [value.value] : [];
  if (value.type === 'choose') return [...value.cases.flatMap(entry => literalTexts(entry.then)), ...literalTexts(value.otherwise)];
  return [];
}
type ActionSlot = CompositionActionSlot;
/** The plain actions a slot can run, each with its pointer: itself, or the action of each case and of `otherwise` (not `none`). */
function plainActions(value: ActionSlot, path: string): { action: CompositionAction; path: string }[] {
  if (value.type !== 'conditional') return [{ action: value, path }];
  return [...value.cases.map((entry, index) => ({ action: entry.then, path: `${path}/cases/${index}/then` })),
    ...(value.otherwise.type === 'none' ? [] : [{ action: value.otherwise as CompositionAction, path: `${path}/otherwise` }])];
}

/** A route's `visibleWhen` may use `viewer` and the combinators only: the route catalog is built without entity state. */
function asksOnlyAboutViewer(predicate: Predicate): boolean {
  switch (predicate.type) {
    case 'viewer': return true;
    case 'not': return asksOnlyAboutViewer(predicate.of);
    case 'all': case 'any': return predicate.of.every(asksOnlyAboutViewer);
    default: return false;
  }
}
/**
 * Whether the document writes a light and dark colour pair (`sh.solid-appearance@1`) anywhere: a look slot, a rule's or entity's fallback, a
 * state style's fill. Literal values are skipped, since a record a `literal` holds is data, never a look.
 */
function usesSolidAppearance(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(usesSolidAppearance);
  if (value === null || typeof value !== 'object') return false;
  const node = value as Record<string, unknown>;
  if (node.type === 'solid-appearance') return true;
  if (node.type === 'literal') return false;
  return Object.values(node).some(usesSolidAppearance);
}
/** Whether the document writes an `rgba` colour anywhere (`sh.text-style@1`): in a slot, or in either side of an appearance pair. Literal values are skipped, since a record a `literal` holds is data. */
function usesRgba(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(usesRgba);
  if (value === null || typeof value !== 'object') return false;
  const node = value as Record<string, unknown>;
  if (node.type === 'rgba') return true;
  if (node.type === 'literal') return false;
  return Object.values(node).some(usesRgba);
}
/** Whether a valid composition slot opts into a dial system ink; authored literal JSON is data, not a capability use. */
function usesDialSystemInk(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(usesDialSystemInk);
  if (value === null || typeof value !== 'object') return false;
  const node = value as Record<string, unknown>;
  if (node.type === 'system-ink') return true;
  if (node.type === 'literal') return false;
  return Object.values(node).some(usesDialSystemInk);
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function at(input: unknown, path: readonly PropertyKey[]): unknown {
  for (const key of path) {
    if (input === null || typeof input !== 'object' || !Object.hasOwn(input, key)) return undefined;
    input = Reflect.get(input, key);
  }
  return input;
}

/** A typed bound control owns its closed grammar, including malformed and surplus fields. */
function closedBoundControlIssues(input: unknown, issues: readonly z.core.$ZodIssue[]): z.core.$ZodIssue[] {
  const replayed = new Set<string>();
  return issues.flatMap(issue => {
    for (let depth = issue.path.length; depth >= 0; depth--) {
      const path = issue.path.slice(0, depth), owner = at(input, path);
      if (!record(owner) || owner.type !== 'bound-control') continue;
      const props = record(owner.props) ? owner.props : undefined;
      const climateCopy = props?.kind === 'toggle' && (props.loadingText !== undefined || props.errorText !== undefined);
      const climateMenus = props?.menus !== undefined;
      const projected = Object.hasOwn(owner, 'binding') || climateCopy || climateMenus;
      if (!projected) continue;
      const identity = JSON.stringify(path);
      if (replayed.has(identity)) return [];
      const binding = record(owner.binding) ? owner.binding : undefined;
      const projection = binding?.projection;
      const typedProjection = projection === CLIMATE_TOGGLE_PROJECTION || projection === CLIMATE_MENUS_PROJECTION ? projection
        : climateCopy ? CLIMATE_TOGGLE_PROJECTION : climateMenus ? CLIMATE_MENUS_PROJECTION : undefined;
      if (typedProjection && Object.hasOwn(owner, 'binding')) {
        const code = !binding ? 'invalid_value' : projection === undefined ? 'missing_required'
          : typeof projection !== 'string' ? 'invalid_value'
            : projection !== typedProjection ? 'unknown_variant' : undefined;
        if (code) {
          replayed.add(identity);
          return [{ code: 'custom' as const, path: [...path, 'binding', ...(binding ? ['projection'] : [])],
            message: code, params: { shCode: code } }];
        }
      }
      const schema = typedProjection === CLIMATE_MENUS_PROJECTION ? climateMenusControlNodeSchema : climateToggleControlNodeSchema;
      const parsed = schema.safeParse(owner);
      if (parsed.success) return [];
      replayed.add(identity);
      return expandSchemaIssues(parsed.error.issues).map(inner => ({ ...inner, path: [...path, ...inner.path] }));
    }
    return [issue];
  });
}

/** Converts Zod failures to value-free diagnostics, preserving explicit unsupported capabilities. */
export function parseCompositionShape<T>(schema: z.ZodType<T>, input: unknown, accountingObserver?: BudgetAccountingObserver, accountingAt = ''): T {
  const parsed = accountingObserver ? withSchemaAccounting(() => {
    const result = schema.safeParse(input);
    // Zod finalizes size-limit issues lazily, without re-running schema checks.
    if (!result.success) void result.error.issues;
    return result;
  }) : schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: CompositionIssue[] = [];
  /**
   * A plain union reports one failure at its own path. The app names the exact field of the branch the value's `type` selects,
   * so descend into the branch that matched the discriminator, whose first failure is not about `type` itself.
   */
  const expandedIssues = closedBoundControlIssues(input, expandSchemaIssues(parsed.error.issues));
  if (accountingObserver) {
    const emitted = new Set<object>();
    const observed = new Map<string, 'complete' | 'partial'>();
    const read = (path: readonly PropertyKey[]) => at(input, path);
    for (const issue of expandedIssues) {
      emitSchemaAccounting(issue, accountingObserver, accountingAt, emitted);
      observeSchemaRefusal(schema, input, read, issue, accountingObserver, accountingAt, observed);
    }
  }
  for (const issue of expandedIssues) {
    const path = issue.path;
    let capability: string | undefined;
    let unsupportedPath: PropertyKey[] = path;
    for (let depth = path.length; depth >= 0; depth--) {
      const ownerPath = path.slice(0, depth), owner = at(input, ownerPath);
      // `count` is also an operand (`sh.count@1`): a record with `of` is the operand; only a node, which has an id and no `of`, is the unsupported profile count.
      if (record(owner) && typeof owner.type === 'string' && unsupported[owner.type] && !(owner.type === 'count' && (Object.hasOwn(owner, 'of') || !Object.hasOwn(owner, 'id')))) {
        capability = `sh.${unsupported[owner.type]}@1`; unsupportedPath = ownerPath; break;
      }
      const key = ownerPath.at(-1);
      const parent = at(input, ownerPath.slice(0,-1));
      const legacy = key === 'parameters' && ownerPath[0] !== 'modals' && record(parent) && (ownerPath.at(-3) === 'pages' || ownerPath.at(-3) === 'levels')
        || key === 'arguments' && record(parent) && (parent.type === 'push' || ownerPath.at(-3) === 'tabs')
        || key === 'initialArguments' || key === 'variables';
      if (legacy && record(owner) && Object.keys(owner).length) {
        capability = key === 'variables' ? 'sh.local-state@1' : 'sh.route-arguments@1';
        unsupportedPath = ownerPath; break;
      }
    }
    const toPointer = (parts: PropertyKey[]) => parts.reduce<string>((base, key) => pointer(base, String(key)), '');
    if (capability) {
      issues.push({ code: 'unsupported_capability', pointer: toPointer(unsupportedPath), capability });
    } else if (issue.code === 'custom' && typeof issue.params?.shCode === 'string') {
      issues.push({ code: issue.params.shCode as CompositionIssue['code'], pointer: toPointer(path) });
    } else if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) issues.push({ code: 'unknown_field', pointer: pointer(toPointer(path), key) });
    } else {
      const missing = at(input, path) === undefined;
      issues.push({
        code: missing ? 'missing_required' : issue.code === 'too_big' || issue.code === 'too_small' ? 'limit_exceeded'
          : issue.code === 'invalid_union' || issue.code === 'invalid_value' ? 'unknown_variant' : 'invalid_value',
        pointer: toPointer(path),
      });
    }
  }
  throw new CompositionValidationError(issues);
}

/** A derived id: `<reference id>~<inner id>`, which the identifier alphabet excludes on purpose, so no authored id equals one. */
const DERIVED_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*(?:~[A-Za-z0-9][A-Za-z0-9_.-]*)+$/;

/**
 * `value` with every derived id replaced by a plain identifier (`derived-1`, `derived-2`, ...), the same one wherever the same id appears, so the expanded
 * document passes the shape check the compiler runs first and every other check reads it as it would an authored document. Pointers hold indexes, never ids,
 * so an issue found in the result points where it would in the original.
 */
function plainDerivedIds<T>(value: T, names = new Map<string, string>()): T {
  if (typeof value === 'string') {
    if (!DERIVED_ID.test(value)) return value;
    if (!names.has(value)) names.set(value, `derived-${names.size + 1}`);
    return names.get(value) as T;
  }
  if (Array.isArray(value)) return value.map(item => plainDerivedIds(item, names)) as T;
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plainDerivedIds(inner, names)])) as T;
  return value;
}

/** Pure first-slice compiler. No requests, actions, asset-byte checks, or native fidelity claims. */
/** What a compile may be asked: `tileInkDefault` overrides the Studio's gate ({@link tileInkDefault}); a test or a publication check passes it. */
export interface CompileOptions {
  tileInkDefault?: boolean;
  /**
   * Synchronous snapshots from existing checks, plus one observation-only Checker per structurally limit-refused owning schema root.
   * Refusal-only facts are discarded; untraversable roots emit partial schema-limit snapshots instead.
   * Observer exceptions propagate unchanged (including CompositionValidationError), never as document diagnostics.
   */
  accountingObserver?: BudgetAccountingObserver;
}
/** Native diagnostics keep their public authored pointers and the compiler's corresponding expansion landings. */
export class CompositionExpansionError extends CompositionValidationError {
  readonly expandedIssues: readonly CompositionIssue[];
  constructor(
    issues: CompositionIssue[],
    expandedIssues: readonly CompositionIssue[],
    readonly expanded: unknown,
    readonly origins: ReturnType<typeof expandBounded>['origins'],
    readonly sourceMap: ReturnType<typeof expandBounded>['sourceMap'] = [],
  ) {
    const landings = new Map(issues.map((issue, index) => [issue, expandedIssues[index]]));
    super(issues);
    this.expandedIssues = this.issues.map(issue => landings.get(issue)!);
  }
}
export function compileCompositionDocument(input: unknown, options: CompileOptions = {}): CompiledComposition {
  return compileRecording(input, options);
}
function compileRecording(input: unknown, options: CompileOptions, references?: CompositionDependencies): CompiledComposition {
  if (references && record(input)) referenceCache.set(input, references);
  try { return compileCompositionDocumentWithOrigins(input, options, references).compiled; }
  catch (error) {
    if (isAccountingObserverFailure(error)) throw error;
    if (references && error instanceof CompositionValidationError) references.issues = error.issues;
    throw error;
  }
}
/** The same compile with its own expansion landings, for source maps without a second expansion pass. */
export function compileCompositionDocumentWithOrigins(input: unknown, options: CompileOptions = {}, references?: CompositionDependencies): {
  compiled: CompiledComposition; origins: ReturnType<typeof expandBounded>['origins'];
  sourceMap: ReturnType<typeof expandBounded>['sourceMap'];
  useBindings: ReturnType<typeof expandBounded>['useBindings'];
  layout: DraftCanvasLayout;
} {
  assertCompositionBounds(input);
  let expansion: ReturnType<typeof expandBounded>;
  try { expansion = expandBounded(input, options.accountingObserver, '/document'); }
  catch (error) {
    // Like every other compile issue, a logic issue reads from the document's root.
    if (error instanceof CompositionValidationError && !isAccountingObserverFailure(error)) throw new CompositionValidationError(error.issues.map(issue => ({ ...issue, pointer: `/document${issue.pointer}` })));
    throw error;
  }
  const provenance = { origins: expansion.origins, sourceMap: expansion.sourceMap, useBindings: expansion.useBindings, layout: readStudioCanvas(input) };
  if (expansion.document === input) {
    const compiled = compilePlain(input, options, true, references);
    // A draft with Show at Most or Spoken As is handed back as authored; `expanded` is what a publication holds.
    return { compiled: { document: compiled.badged ? input as CompositionDocument : compiled.document, capabilities: compiled.capabilities, expanded: compiled.document, ...(compiled.scopedSourceIds?.length ? { scopedSourceIds: compiled.scopedSourceIds } : {}) }, ...provenance };
  }
  // The draft holds named logic: every use is worked out first, so capabilities, budgets and every other check read plain operands and conditions.
  // An issue inside a worked-out use is reported where the use stands in the draft.
  try {
    const compiled = compilePlain(expansion.document, options, false, references);
    return { compiled: { document: input as CompositionDocument, capabilities: compiled.capabilities, expanded: compiled.document, ...(compiled.scopedSourceIds?.length ? { scopedSourceIds: compiled.scopedSourceIds } : {}) }, ...provenance };
  } catch (error) {
    if (error instanceof CompositionValidationError && !isAccountingObserverFailure(error)) throw new CompositionExpansionError(
      remapLogicIssues(error.issues, expansion.origins, '/document', expansion.bindings, expansion.useBindings),
      error.issues, expansion.document, expansion.origins, expansion.sourceMap,
    );
    throw error;
  }
}

/** References from the compiler's own typed checks, including library defaults and placed expansions. */
export function compositionDependencies(document: CompositionDocument, samples: readonly LogicEntry[] = []): CompositionDependencies {
  if (!referenceCache.has(document)) {
    try { compileRecording(document, {}, { edges: [], issues: [], complete: false }); }
    catch (error) { if (!(error instanceof CompositionValidationError)) throw error; }
  }
  const compiled = referenceCache.get(document)!;
  if (!samples.length) return compiled;
  const collected = new CompositionReferences(document, new Map(), { edges: [], issues: [], complete: false });
  collected.merge(compiled);
  collected.graph.issues.push(...compiled.issues);
  collected.graph.complete = compiled.complete;
  const libraryText = JSON.stringify(samples);
  let absent = 'logic-sample', suffix = 0;
  // Only synthetic holes may produce this identifier, even if a real source shares the checker's default stand-in.
  while (libraryText.includes(JSON.stringify(absent))) absent = `logic-sample-${++suffix}`;
  // Saved logic is editable in global scope, even when unplaced or when a parameter is unused.
  // Use exactly the compiler's typed operand/predicate facts; JSON literal payloads stay opaque.
  samples.forEach((entry, index) => {
    const reader = { path: ['logicLibrary', index], value: entry };
    const at = `/document/logicLibrary/${index}`;
    const append = (value: unknown, kind: LogicEntry['kind'], path: string) => {
      let expanded: unknown;
      try { expanded = (expandLogic({ logicLibrary: samples, x: value }).document as { x: unknown }).x; }
      catch (error) {
        if (!(error instanceof CompositionValidationError)) throw error;
        collected.graph.issues.push(...error.issues);
        collected.graph.complete = false;
        return;
      }
      try {
        const facts = kind === 'operand'
          ? checkOperand(parseCompositionShape(operandSchema, expanded), path)
          : checkPredicate(parseCompositionShape(predicateSchema, expanded), path);
        collected.editable({ ...facts, references: facts.references.filter(ref => ref.sourceId !== absent) }, reader);
      } catch (error) {
        if (!(error instanceof CompositionValidationError)) throw error;
        collected.graph.issues.push(...error.issues.map(issue => ({ ...issue, pointer: `${path}${issue.pointer}` })));
        collected.graph.complete = false;
      }
    };
    append({ type: 'logic-ref', logicId: entry.id, args: logicSampleArguments(entry, absent) }, entry.kind, `${at}/body`);
    entry.params.forEach((param, offset) => {
      if (param.sample === undefined) return;
      const path = `${at}/params/${offset}/sample`;
      if (param.kind === 'operand' || param.kind === 'condition') append(param.sample, param.kind, path);
      else if (param.kind === 'source-id' && typeof param.sample === 'string' && param.sample) collected.add({
        target: { type: 'source', id: param.sample }, path: ['logicLibrary', index, 'params', offset, 'sample'], reader, kind: 'argument', sample: true,
      });
    });
  });
  return collected.graph;
}
/** What compiling a document gives: `document` as it was authored, the `capabilities` its published form needs, and `expanded`, the published form. */
export interface CompiledComposition {
  /** The document as authored (a draft keeps its `logicLibrary` and uses); the same object as `expanded` when it holds no logic. */
  document: CompositionDocument;
  capabilities: string[];
  /** The document with every logic use worked out and no `logicLibrary`: what a publication carries. */
  expanded: CompositionDocument;
  scopedSourceIds?: string[];
}
function compilePlain(input: unknown, options: CompileOptions, bounded = false, references?: CompositionDependencies): { document: CompositionDocument; capabilities: string[]; badged?: true; scopedSourceIds?: string[] } {
  const accountingObserver = options.accountingObserver;
  if (!bounded) assertCompositionBounds(input);
  // Show at Most and Spoken As are the draft's: they are worked out into plain operands first, so capabilities and every other check read what a publication holds.
  // An issue inside a worked-out badge is reported at the setting that asked for it. `badged` tells the caller the document to hand back is the one authored.
  const settings = expandBadgeSettings(input);
  if (settings.document !== input) {
    try { return { ...compilePlain(settings.document, options, true, references), badged: true }; }
    catch (error) {
      if (error instanceof CompositionValidationError && !isAccountingObserverFailure(error)) throw new CompositionValidationError(remapBadgeIssues(error.issues, settings.badges, input));
      throw error;
    }
  }
  if (record(input) && input.schemaVersion !== undefined && input.schemaVersion !== '2.0') reject('unsupported_schema', '/document/schemaVersion');
  if (new TextEncoder().encode(canonicalOfBounded(input)).byteLength > MAX_COMPOSITION_BYTES) reject('limit_exceeded', '/document');
  let document: CompositionDocument;
  try { document = parseCompositionShape(compositionDocumentSchema, input, accountingObserver, '/document'); }
  catch (error) {
    if (!(error instanceof CompositionValidationError) || isAccountingObserverFailure(error)) throw error;
    throw new CompositionValidationError(error.issues.map(issue => ({ ...issue, pointer: `/document${issue.pointer}` })));
  }
  const issues: CompositionIssue[] = [];
  const http = httpDocumentIssues(document);
  issues.push(...http.issues);
  const capabilities = new Set<string>(['sh.composition@1', 'sh.shell@1', 'sh.backdrop@1', 'sh.chrome@1', 'sh.page@1', 'sh.symbols@1', ...((options.tileInkDefault ?? tileInkDefault) ? [INK_DEFAULT_CAPABILITY] : [])]);
  http.capabilities.forEach(capability => capabilities.add(capability));
  const add = (code: CompositionIssue['code'], path: string, capability?: string) => {
    issues.push({ code, pointer: path, ...(capability ? { capability } : {}) });
  };
  const followOf = (node: CompositionNode): { policy: FollowPolicy; at: string } | undefined => {
    if (node.type === 'state-tile' && node.props.swipe?.follow) return { policy: node.props.swipe.follow, at: 'props/swipe/follow' };
    if (node.type === 'bound-control' && 'follow' in node.props && node.props.follow) return { policy: node.props.follow, at: 'props/follow' };
    return undefined;
  };
  const eligibleFollow = (node: CompositionNode): boolean => node.type === 'state-tile' ? Boolean(node.props.swipe && node.binding.projection === undefined)
    : node.type === 'bound-control' && 'kind' in node.props && node.props.kind === 'slider';
  const markFollow = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(markFollow); return; }
    if ('type' in value && (value.type === 'state-tile' || value.type === 'bound-control') && 'props' in value && value.props && typeof value.props === 'object') {
      const props = value.props as { follow?: unknown; swipe?: { follow?: unknown } };
      if (Object.hasOwn(props, 'follow') || props.swipe && Object.hasOwn(props.swipe, 'follow')) capabilities.add(CONTINUOUS_FOLLOW_CAPABILITY);
    }
    Object.values(value).forEach(markFollow);
  };
  markFollow(document);
  const require = (name: string) => capabilities.add(`sh.${name}@1`);
  /** Whether the components being walked are the top level of a page (`sh.fold-sides@1` is meaningful nowhere else). */
  let onPage = false;
  if (usesSolidAppearance(document)) require('solid-appearance');
  if (usesRgba(document)) require('text-style');
  if (usesDialSystemInk(document)) capabilities.add(DIAL_SYSTEM_INK_CAPABILITY);
  if (document.pages.some(page => page.navigation.type === 'navigation-columns')) require('navigation-columns');
  if (document.modals.some(modal => modal.presentation.adaptive)) require('adaptive-presentation');
  document.modals.forEach((modal, index) => {
    if (modal.parameters && Object.keys(modal.parameters).length) require('route-arguments');
    if (modal.parameters) for (const issue of parameterProblems(modal.parameters, `/document/modals/${index}/parameters`)) add(issue.code,issue.pointer);
    if (modal.presentation.weatherModeScope !== undefined) capabilities.add(WEATHER_MODE_SCOPE_CAPABILITY);
    if (modal.presentation.reveal !== undefined) {
      capabilities.add(SHEET_REVEAL_CAPABILITY);
      if (!supportsSheetReveal(modal.presentation)) add('invalid_combination', `/document/modals/${index}/presentation/reveal`);
    }
    if (modal.presentation.subtitle !== undefined) {
      capabilities.add(SHEET_SUBTITLE_CAPABILITY);
    }
    if (modal.presentation.fullScreen) {
      require('full-screen-modal');
      if (modal.presentation.adaptive || modal.presentation.height.type !== 'full') add('invalid_combination', `/document/modals/${index}/presentation/fullScreen`);
    }
  });
  const catalogs = new Map<string, Map<string, string>>();
  function register(kind: string, id: string, path: string) {
    const catalog = catalogs.get(kind) ?? new Map<string, string>();
    const previous = catalog.get(id);
    if (previous !== undefined) add('duplicate_id', previous < path ? previous : path);
    else catalog.set(id, path);
    catalogs.set(kind, catalog);
  }
  /**
   * What kind of surface the walk is inside, for the one rule that depends on it (`sh.sheet-levels@1`): a `push` to a level of a sheet is valid only from a sheet or a level.
   * `leaving` is the destination of a `dismiss-then-push`, which has left the sheet; `library` is a saved component's body, whose uses carry the check.
   */
  type SurfaceKind = 'page' | 'modal' | 'level' | 'leaving' | 'library';
  let surfaceKind: SurfaceKind = 'page';
  let surfaceId: string | undefined;
  /** `from` is set on a `push` (the kind of surface it sits in) and on a `page-id` argument (`'argument'`): only those may name a level, a page reference of any other kind may not. */
  const refs: { kind: string; id: string; path: string; from?: SurfaceKind | 'argument'; origin?: string }[] = [];
  document.liveActivities.forEach((activity, index) => {
    require('activity-presentation');
    register('activity', activity.id, `/document/liveActivities/${index}/id`);
    register('activity-job', activity.jobId, `/document/liveActivities/${index}/jobId`);
  });
  if (document.extensions) {
    require('native-extensions');
    if (document.extensions.linkPrefixes) {
      require('route-links');
      const prefixes = new Set<string>();
      document.extensions.linkPrefixes.forEach((prefix, index) => {
        if (prefixes.has(prefix)) add('duplicate_id', `/document/extensions/linkPrefixes/${index}`);
        prefixes.add(prefix);
      });
    }
    document.extensions.routes.forEach((route, index) => {
      register('extension-route', route.id, `/document/extensions/routes/${index}/id`);
      register('extension-path', route.path, `/document/extensions/routes/${index}/path`);
      // A path or alias names one route only, so a link can never be ambiguous.
      route.aliases?.forEach((alias, offset) => register('extension-path', alias, `/document/extensions/routes/${index}/aliases/${offset}`));
      if (route.aliases?.length || route.keywords?.length || route.siri) require('route-links');
      if (route.visibleWhen) {
        require('visible-when');
        // The catalog is built without entity state, so only a viewer-only rule is checked; it holds no source references.
        if (asksOnlyAboutViewer(route.visibleWhen)) issues.push(...checkPredicate(route.visibleWhen, `/document/extensions/routes/${index}/visibleWhen`, false, undefined, accountingObserver).issues);
        else add('invalid_combination', `/document/extensions/routes/${index}/visibleWhen`);
      }
      refs.push({ kind: 'page', id: route.pageId, path: `/document/extensions/routes/${index}/pageId` });
      if (route.tabId) refs.push({ kind: 'tab', id: route.tabId, path: `/document/extensions/routes/${index}/tabId` });
      const fragments = new Set<string>();
      route.anchors?.forEach((anchor, offset) => {
        if (fragments.has(anchor.fragment)) add('duplicate_id', `/document/extensions/routes/${index}/anchors/${offset}/fragment`);
        fragments.add(anchor.fragment);
        refs.push({ kind: 'modal', id: anchor.modalId, path: `/document/extensions/routes/${index}/anchors/${offset}/modalId` });
      });
    });
    document.extensions.cameras.forEach((camera, index) => {
      register('extension-camera', camera.entityId, `/document/extensions/cameras/${index}/entityId`);
    });
  }
  if (document.stateStyles) {
    require('state-style');
    document.stateStyles.styles.forEach((style, index) => {
      register('state-style', style.id, `/document/stateStyles/styles/${index}/id`);
      if (usesStateFills(style)) require('state-style-fills');
      if (usesFillInk(style)) require('tile-ink');
      if (usesGlyphTint(style)) require('state-style-glyph-tint');
    });
    issues.push(...checkStateStyleLibrary(document.stateStyles, '/document/stateStyles'));
  }
  // Saved components (`sh.component-ref@1`): the key's presence is enough to need the capability, since an older app refuses the unknown key either way.
  const library = new Map<string, ComponentEntry>();
  if (document.componentLibrary !== undefined) require('component-ref');
  // A `value` parameter needs `sh.component-values@1`, a new id: an app that shipped `sh.component-ref@1` refuses a `values` key it does not know.
  if (document.componentLibrary?.some(entry => entry.params?.some(param => param.kind === 'value'))) capabilities.add(COMPONENT_VALUES_CAPABILITY);
  document.componentLibrary?.forEach((entry, index) => {
    register('component', entry.id, `/document/componentLibrary/${index}/id`);
    // A component that owns a Data Flow (`sh.repeat@1`): an entry with only entity sources decodes without the id.
    if (entry.flows?.length) require('repeat');
    if (!library.has(entry.id)) library.set(entry.id, entry);
  });
  /**
   * The sources the entries own, as the library check sees them: each under the name `<entry id>~<source id>` that `checkedBody` gives it in the body,
   * with the pointer of the source in its entry, so a fault in one is reported where it was authored.
   */
  const privateSources = (document.componentLibrary ?? []).flatMap((entry, index) => [
    ...(entry.sources ?? []).map((source, offset) => ({ source: { ...source, id: derivedId(entry.id, source.id) } as DocumentSource, path: `/document/componentLibrary/${index}/sources/${offset}` })),
    ...(entry.flows ?? []).map((source, offset) => ({ source: { ...source, id: derivedId(entry.id, source.id) } as DocumentSource, path: `/document/componentLibrary/${index}/flows/${offset}` })),
  ]);
  const sources = new Map([...document.dataSources, ...privateSources.map(item => item.source)].map(source => [source.id, source]));
  const refreshSourceIds = new Set([...sources].filter(([, source]) => source.kind === 'model' && source.model === 'pipeline@1').map(([id]) => id));
  const collected = new CompositionReferences(document, sources, references);
  /** The node a reference stands for where its body's root decides something (a placement rule, a sibling count); the reference itself when the entry is missing. */
  const view = (item: CompositionNode): CompositionNode => item.type === 'component-ref' ? library.get(item.componentId)?.node ?? item : item;
  /** True while a library entry's body is walked: a body holds no `component-ref`. */
  let inBody = false;
  /** The references that give arguments to bound fields, checked once the whole document is walked (see `checkArgUses`). */
  const argUses: { ref: ComponentRefNode; entry: ComponentEntry; path: string }[] = [];
  const powerRefs: { id: string; path: string; code: CompositionIssue['code']; bedSideDisc: boolean }[] = [];
  const homeRefs: { id: string; model: string; path: string }[] = [];
  const overviewWords: { sourceId: string; words: StateWords; path: string }[] = [];
  const homePowerRefs: { status: string; power: string; path: string }[] = [];
  const climateRefs: { props: ClimateProps; path: string; sourceAt?: string; menusAt?: string }[] = [];
  const roomRefs: { id: string; path: string; navigation: boolean }[] = [];
  const visibilityRefs: { id: string; path: string }[] = [];
  const deviceRefs: { control: RoomDeviceControl; path: string }[] = [];
  const bedroomRefs: { id: string; providers: readonly string[]; path: string }[] = [];
  const titleSourceRefs: { id: string; path: string }[] = [];
  const remoteRefs: { id: string; path: string }[] = [];
  const providerControls: { control: Extract<CompositionNode, { type: 'custom-light-control' | 'sprinkler-control' }>; path: string }[] = [];
  const vacuumRefs: { control: VacuumControl; path: string }[] = [];
  const profileRefs: { id: string; path: string }[] = [];
  const settingsRefs: { id: string; kind: SettingsKind; path: string }[] = [];
  const cameraRefs: { id: string; path: string; records: boolean }[] = [];
  const cameraPresentations: { source: string; modal: string; path: string }[] = [];
  const reads: { read: Extract<Operand,{type:'read'}> & {from:{type:'source';sourceId:string;path:string[]}}; path: string }[] = [];
  /** Nodes that name a source as their provider; a Data Flow (`pipeline@1`) must be a rows flow. */
  const providerRefs: { id: string; node: { type: 'row-collection' | 'collection'; template?: string; refreshable?: boolean }; path: string }[] = [];
  const flowProviderRefs: { id: string; path: string }[] = [];
  const repeatConsumers = new Map<string, boolean[]>();
  let surfaceComponents: CompositionNode[] = [];
  let pipelines = 0;
  const expressionRefs: ExpressionFacts['references'] = [];
  const optimisticRefs: ExpressionFacts['optimisticReferences'] = [];
  type Visibility = { visibleWhen?: Predicate; whenUnknown?: WhenUnknown };
  /** Folds an expression walk's issues, source references and capability needs into this compile. */
  function absorb(facts: ExpressionFacts, kind: 'expression' | 'call' = 'expression') {
    issues.push(...facts.issues);
    expressionRefs.push(...facts.references);
    optimisticRefs.push(...facts.optimisticReferences);
    absorbCompositionExpressionCapabilities(facts, capabilities, kind);
  }
  /** The records the walk is inside while it draws the template of a `repeat` (`sh.repeat@1`); `item` and `index` mean something only there. */
  let repeatScope: ItemScope | undefined;
  function useCall(call: CallService, path: string, control: boolean, flow: boolean | 'action' = false) {
    absorb(checkCallService(call, path, control, repeatScope, undefined, accountingObserver, flow), 'call');
    const target = call.target?.entity_id;
    if (target?.type === 'literal') {
      for (const id of Array.isArray(target.value) ? target.value : [target.value]) if (typeof id === 'string') collected.entity(id, `${path}/target/entity_id`);
    }
  }
  /**
   * A slot that follows a rule or an entity (`sh.rules@1`): a `conditional` look walks its conditions, a `bound-color` and a `bound-symbol` walk their
   * value, which must give text. A plain look needs nothing.
   */
  function ruleSlot(value: { type: string } | undefined, path: string) {
    if (!value) return;
    if (value.type === 'conditional') {
      require('rules');
      (value as unknown as { cases: { when: Predicate }[] }).cases.forEach((entry, index) => usePredicate(entry.when, `${path}/cases/${index}/when`));
    } else if (value.type === 'bound-color' || value.type === 'bound-symbol') {
      require('rules');
      const operand = (value as unknown as { value: Operand }).value;
      useOperand(operand, `${path}/value`);
      // The text an entity gives: a number, a boolean or a structure is not a color or a symbol name.
      const kind = operandKind(operand);
      if (kind !== undefined && kind !== 'string') add('binding_type', `${path}/value`);
    }
  }
  /** An ink that may follow a rule (`sh.ink-rules@1`). */
  function inkSlot(value: { type: string } | undefined, path: string) {
    if (value?.type === 'conditional') require('ink-rules');
    ruleSlot(value, path);
  }
  function look(appearance: { icon: { type: string }; glyph?: { type: string }; fill: { type: string } }, path: string) {
    for (const slot of ['icon', 'glyph', 'fill'] as const) ruleSlot(appearance[slot], `${path}/${slot}`);
  }
  /**
   * A badge on a chip, a tile, a tab, a header button or the Profile Icon (`sh.badges@1`): a value that gives a number or text. A `spoken` operand gives
   * the words VoiceOver says and must be text (`sh.badge-spoken@1`). On a surface that needs `sh.badge-nodes@1` (`added`), a text the badge can be told to
   * draw in full is at most four characters.
   */
  function badge(value: { type: string; value?: Operand; spoken?: Operand } | undefined, path: string, added = false) {
    if (!value) return;
    require('badges');
    if (added) require('badge-nodes');
    if (value.type !== 'value' || !value.value) return;
    useOperand(value.value, `${path}/value`);
    const kind = operandKind(value.value);
    if (kind !== undefined && kind !== 'string' && kind !== 'number') add('binding_type', `${path}/value`);
    if (added) for (const text of literalTexts(value.value)) if ([...text].length > MAX_BADGE_TEXT) add('limit_exceeded', `${path}/value`);
    if (value.spoken) {
      require('badge-spoken');
      useOperand(value.spoken, `${path}/spoken`);
      const spokenKind = operandKind(value.spoken);
      if (spokenKind !== undefined && spokenKind !== 'string') add('binding_type', `${path}/spoken`);
    }
  }
  /** `enabledWhen` (`sh.enabled-when@1`). */
  function enabled(rule: EnabledWhen | undefined, path: string) {
    if (!rule) return;
    require('enabled-when'); usePredicate(rule.condition, `${path}/enabledWhen/condition`);
  }
  function useOperand(operand: Operand, path: string) { absorb(checkOperand(operand, path, false, false, repeatScope, accountingObserver)); }
  function usePredicate(predicate: Predicate, path: string) { absorb(checkPredicate(predicate, path, false, repeatScope, accountingObserver)); }
  /** A node's or tab's `visibleWhen`; its policy means nothing without one. */
  function visibility(item: Visibility, path: string) {
    if (item.visibleWhen === undefined) { if (item.whenUnknown !== undefined) add('invalid_combination', `${path}/whenUnknown`); return; }
    require('visible-when'); usePredicate(item.visibleWhen, `${path}/visibleWhen`);
  }
  /** Containers that lay their children out themselves cannot let one of them go (a gap, a separator or an empty page). */
  function forbidRules(children: CompositionNode[], path: string) {
    children.forEach((child, index) => { if ((view(child) as Visibility).visibleWhen !== undefined) add('invalid_combination', `${path}/${index}/visibleWhen`); });
  }
  const dependencies: { from: string; to: string; path: string }[] = [];
  const localFields = new Map(document.localState?.map(field => [field.id, field]));
  function continuousPolicy(policy: CommitPolicy | undefined, at: string, range: { min: number; max: number; step: number } | undefined, site: 'swipe' | 'dial' | 'slider') {
    if (policy === undefined || policy === 'release') return;
    capabilities.add(CONTINUOUS_COMMIT_CAPABILITY);
    if (policy.mode !== 'live') return;
    if (site !== 'swipe' && policy.every === 'detent') add('invalid_combination', `${at}/every`);
    if (policy.minDelta !== undefined && range && (policy.minDelta < range.step || policy.minDelta > range.max - range.min)) add('invalid_value', `${at}/minDelta`);
  }
  function continuousAction(slot: ContinuousActionSlot | undefined, at: string, drag: boolean, policy: CommitPolicy | undefined, range: { min: number; max: number; step: number } | undefined, site: 'swipe' | 'dial' | 'slider', stoppers?: readonly string[]) {
    if (!slot) return;
    capabilities.add(CONTINUOUS_COMMIT_CAPABILITY);
    if (slot.type === 'conditional') {
      require('action-rules');
      slot.cases.forEach((entry, index) => {
        usePredicate(entry.when, `${at}/cases/${index}/when`);
        continuousAction(entry.then, `${at}/cases/${index}/then`, drag, policy, range, site, stoppers);
      });
      if (slot.otherwise.type !== 'none') continuousAction(slot.otherwise, `${at}/otherwise`, drag, policy, range, site, stoppers);
      return;
    }
    if (slot.type === 'set-local') {
      require('local-state');
      const field = localFields.get(slot.stateId);
      if (!field) add('invalid_reference', `${at}/stateId`);
      else if (slot.value.type !== 'control') { if (!acceptsLocalValue(field, slot.value)) add('binding_type', `${at}/value`); }
      else {
        const stopper = slot.value.stopper;
        if (site === 'dial' && stopper === undefined) add('invalid_combination', `${at}/value`);
        else if (site !== 'dial' && stopper !== undefined) add('invalid_combination', `${at}/value/stopper`);
        else if (site === 'dial' && stopper !== undefined && !stoppers?.includes(stopper)) add('invalid_reference', `${at}/value/stopper`);
        if (field.type !== 'number') add('binding_type', `${at}/value`);
        else if (range) {
          const grid = (n: number) => Math.abs(n - Math.round(n)) <= 1e-6;
          if (range.min < field.minimum || range.max > field.maximum || !grid((range.min - field.minimum) / field.step) || !grid(range.step / field.step)) add('invalid_combination', `${at}/value`);
        }
      }
      return;
    }
    require('call-service');
    if (drag && (policy === undefined || policy === 'release')) add('invalid_combination', at);
    if (slot.confirmation?.type === 'additional') add('invalid_combination', `${at}/confirmation`);
    absorb(checkCallService(slot, at, true, repeatScope, site === 'dial' ? stoppers : undefined, accountingObserver), 'call');
  }
  if (document.localState) {
    require('local-state');
    document.localState.forEach((field, index) => {
      const p = `/document/localState/${index}`;
      register('local-state', field.id, `${p}/id`);
      if (field.type === 'number' && field.minimum > field.maximum) add('invalid_combination', `${p}/maximum`);
      if (!acceptsLocalValue(field, initialLocalValue(field))) add('invalid_value', `${p}/initial`);
      if (field.type === 'choice' && new Set(field.options.map(option => option.id)).size !== field.options.length)
        add('duplicate_id', `${p}/options`);
      if (field.type === 'choice') {
        // A symbol or a hint on an option (`sh.choice-icons@1`); a segment is either all symbols or all words, so one without a symbol among symbols is refused.
        if (field.options.some(option => option.symbol !== undefined || option.hint !== undefined)) require('choice-icons');
        if (field.options.some(option => option.symbol !== undefined)) {
          const bare = field.options.findIndex(option => option.symbol === undefined);
          if (bare >= 0) add('invalid_combination', `${p}/options/${bare}`);
        }
      }
    });
  }
  function binding(value: CompositionValue, expected: CompositionRead['as'], path: string, power = false) {
    if (value.type === 'literal') {
      if (expected === 'entity-id') {
        if (!/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/.test(value.value)) add('invalid_value', `${path}/value`);
        else if (power && !['switch', 'input_boolean'].includes(value.value.split('.')[0])) add('invalid_combination', `${path}/value`);
      }
      return;
    }
    if ('fallback' in value && value.fallback !== undefined) require('rules');
    if ('whenUnavailable' in value && value.whenUnavailable !== undefined) require('text-keep');
    if (value.type === 'expr') {
      // A string made by an operand: text, a number or a boolean, never a structure. The operand's own reads are checked with the other expression refs.
      if (expected !== 'string') add('binding_type', `${path}/type`);
      require('rules'); useOperand(value.value, `${path}/value`);
      if (operandKind(value.value) === 'structure') add('binding_type', `${path}/value`);
      return;
    }
    require('bindings');
    if (value.as !== expected) add('binding_type', `${path}/as`);
    value.from.path.forEach((segment, i) => {
      if (!/^[A-Za-z0-9_-]+$/.test(segment) || /^\d+$/.test(segment) || ['__proto__', 'prototype', 'constructor'].includes(segment))
        add('invalid_reference', `${path}/from/path/${i}`);
    });
    reads.push({ read: value, path });
  }
  document.modals.forEach((modal, index) => {
    if (modal.presentation.subtitle !== undefined)
      binding(modal.presentation.subtitle, 'string', `/document/modals/${index}/presentation/subtitle`);
  });
  function roomVisibility(value: { sourceId: string; states: string[] } | undefined, path: string) {
    if (!value) return;
    require('room-visibility'); require('bindings');
    visibilityRefs.push({ id: value.sourceId, path: `${path}/sourceId` });
  }
  function roomFace(sourceId: string, sourcePath: string, props: Extract<CompositionNode, { type: 'room-card' }>['props'], path: string, chip: boolean) {
    require('bindings');
    const source = (id: string, at: string) => roomRefs.push({ id, path: at, navigation: false });
    const subtitles = (ids: string[], at: string) => ids.forEach((id, index) => source(id, `${at}/${index}`));
    source(sourceId, sourcePath);
    subtitles(props.subtitleSourceIds, `${path}/subtitleSourceIds`);
    const alternate = props.alternate;
    if (alternate) {
      roomVisibility(alternate.when, `${path}/alternate/when`);
      source(alternate.sourceId, `${path}/alternate/sourceId`);
      subtitles(alternate.subtitleSourceIds, `${path}/alternate/subtitleSourceIds`);
    }
    const colors = new Set<string>();
    props.stateColors?.forEach((value, index) => {
      if (colors.has(value.state)) add('invalid_combination', `${path}/stateColors/${index}/state`);
      colors.add(value.state);
      ruleSlot(value.fill, `${path}/stateColors/${index}/fill`);
    });
    const states = new Set<string>();
    props.stateLabels.forEach((value, index) => {
      if (states.has(value.state)) add('invalid_combination', `${path}/stateLabels/${index}/state`);
      states.add(value.state);
    });
    roomVisibility(props.visibility, `${path}/visibility`);
    if (props.action) action(props.action, `${path}/action`);
    if (props.power) {
      if (chip) add('invalid_combination', `${path}/power`);
      action(props.power, `${path}/power`);
    }
  }
  function action(value: ActionSlot, path: string, bedSideDisc = false) {
    if (value.type === 'conditional') {
      require('action-rules');
      value.cases.forEach((entry, index) => {
        usePredicate(entry.when, `${path}/cases/${index}/when`);
        action(entry.then, `${path}/cases/${index}/then`, bedSideDisc);
      });
      if (value.otherwise.type !== 'none') action(value.otherwise as CompositionAction, `${path}/otherwise`, bedSideDisc);
      return;
    }
    if (value.type === 'set-local') {
      require('local-state');
      const field = localFields.get(value.stateId);
      if (!field) add('invalid_reference', `${path}/stateId`);
      else if (!acceptsLocalValue(field, value.value)) add('binding_type', `${path}/value`);
      return;
    }
    if (value.type === 'sequence') { sequence(value, path); return; }
    if (value.type === 'call-service') { useCall(value, path, false); return; }
      function sequence(value: SequenceAction, path: string) {
        capabilities.add(ACTION_SEQUENCE_CAPABILITY);
        if (value.undo) capabilities.add(ACTION_UNDO_CAPABILITY);
        if (value.failureText) absorb(checkOperand(value.failureText, `${path}/failureText`, false, 'action', repeatScope), 'call');
        const seen = new Set<string>(), producers = new Map<string, ActionStep>(), available = new Set<string>();
        let total = 0, calls = 0, prompts = 0;
        const scalar = (value: unknown, at: string, field: string) => {
          const definition = localFields.get(field);
          if (!definition) { add('invalid_reference', at); return; }
          if (localScalar(value)) { if (!acceptsLocalValue(definition, value)) add('binding_type', at); }
          else if (localOperand(value)) {
            const kind = operandKind(value);
            if (kind && (kind !== (definition.type === 'choice' ? 'string' : definition.type))) add('binding_type', at);
          }
        };
        const check = (operand: import('./expression').FormFlowOperand | undefined, at: string, allowed: Set<string>) => {
          if (!operand) return;
          absorb(checkOperand(operand, at, false, 'action', repeatScope), 'call');
          const walk = (value: unknown) => {
            if (!value || typeof value !== 'object') return;
            if (Array.isArray(value)) { value.forEach(walk); return; }
            const item = value as Record<string, unknown>;
            if (item.type === 'read' && item.from && typeof item.from === 'object') {
              const from = item.from as { type?: string; operation?: string };
              if (from.type === 'result' && from.operation && !allowed.has(from.operation)) add('invalid_reference', at);
            }
            for (const child of Object.values(item)) walk(child);
          };
          walk(operand);
        };
        const condition = (value: import('./expression').FormFlowPredicate | undefined, at: string) => {
          if (value) absorb(checkPredicate(value, at, 'action', repeatScope), 'call');
        };
        const steps = (list: readonly ActionStep[], at: string, enclosing: Set<string>, depth: number, undo = false) => {
          if (list.length > ACTION_LIMITS.steps) add('limit_exceeded', at);
          if (depth > (undo ? ACTION_LIMITS.undoDepth : ACTION_LIMITS.depth)) add('limit_exceeded', at);
          const allowed = new Set(enclosing);
          list.forEach((step, index) => {
            const p = `${at}/${index}`; total++;
            if (step.id) {
              if (seen.has(step.id)) add('duplicate_id', `${p}/id`);
              seen.add(step.id); producers.set(step.id, step);
            }
            condition(step.when, `${p}/when`);
            if (step.type === 'sequence') add('invalid_combination', `${p}/type`);
            if (undo && !['call-service', 'http-request', 'set-local', 'refresh', 'show', 'confirm'].includes(step.type)) add('invalid_combination', `${p}/type`);
            if (step.type === 'http-request') { calls++; if (undo && calls > ACTION_LIMITS.undoCalls) add('limit_exceeded', p); }
            if (step.type === 'call-service') {
              calls++; if (undo && calls > ACTION_LIMITS.undoCalls) add('limit_exceeded', p);
              useCall(step as unknown as CallService, p, false, 'action');
              if (step.okWhen && step.failWhen) add('invalid_combination', `${p}/okWhen`);
              if (step.idempotencyKey && step.data && Object.hasOwn(step.data.fields, step.idempotencyKey)) add('invalid_combination', `${p}/idempotencyKey`);
              if (step.data) check(step.data, `${p}/data`, allowed);
              for (const [key, operand] of Object.entries(step.target ?? {})) if (operand) check(operand as import('./expression').FormFlowOperand, `${p}/target/${key}`, allowed);
              condition(step.okWhen, `${p}/okWhen`); condition(step.failWhen, `${p}/failWhen`);
              if ((step.okWhen || step.failWhen) && !step.returnResponse) add('invalid_combination', `${p}/${step.okWhen ? 'okWhen' : 'failWhen'}`);
              if (step.assign) for (const [i, assignment] of step.assign.entries()) { if (!step.returnResponse) add('invalid_combination', `${p}/assign/${i}`); scalar(assignment.value, `${p}/assign/${i}/value`, assignment.stateId); check(assignment.value, `${p}/assign/${i}/value`, allowed); condition(assignment.when, `${p}/assign/${i}/when`); }
              check(step.failureText, `${p}/failureText`, allowed);
              if (undo && ['lock', 'alarm_control_panel', 'cover'].includes(step.domain) || undo && step.domain === 'homeassistant' && step.target?.entity_id?.type !== 'literal') {
                if (step.confirmation?.type !== 'additional' || step.confirmation.when || step.confirmation.exemptUserIds) add('invalid_combination', `${p}/confirmation`);
              }
              if (step.onSuccess) steps(step.onSuccess, `${p}/onSuccess`, new Set([...allowed, ...(step.id ? [step.id] : [])]), depth + 1, undo);
              if (step.onError) steps(step.onError.steps, `${p}/onError/steps`, new Set([...allowed, ...(step.id ? [step.id] : [])]), depth + 1, undo);
            } else if (step.type === 'http-request') {
              for (const [key, operand] of Object.entries(step.params)) check(operand, `${p}/params/${key}`, allowed);
              if (step.body) check(step.body, `${p}/body`, allowed);
              step.refresh?.forEach((id, index) => { if (collected.source(id, `${p}/refresh/${index}`) && !refreshSourceIds.has(id)) add('invalid_reference', `${p}/refresh/${index}`); });
              if (step.confirmation?.type === 'additional' && step.confirmation.when) { require('confirm-when'); condition(step.confirmation.when, `${p}/confirmation/when`); }
            } else if (step.type === 'set-local') { scalar(step.value, `${p}/value`, step.stateId); if (localOperand(step.value)) check(step.value, `${p}/value`, allowed); }
            else if (step.type === 'capture') { check(step.value, `${p}/value`, allowed); }
            else if (step.type === 'refresh') {
              if ('sourceId' in step.target) { const source = collected.source(step.target.sourceId, `${p}/target/sourceId`); if (source?.kind !== 'model' || source.model !== 'pipeline@1') add('invalid_reference', `${p}/target/sourceId`); }
              else if (sources.has(step.target.providerId) || document.pages.some(page => page.components.some(node => node.type === 'row-collection' && 'providerId' in node.props && node.props.providerId === (step.target as { providerId: string }).providerId))) { /* declared collection provider */ }
              else add('invalid_reference', `${p}/target/providerId`);
            } else if (step.type === 'show') {
              capabilities.add(OPTIMISTIC_TARGETS_CAPABILITY);
              for (const [i, entry] of step.optimistic.entries()) if ('target' in entry && entry.target.type === 'ha-entity') add('invalid_combination', `${p}/optimistic/${i}/target`);
            } else if (step.type === 'confirm' || step.type === 'choose-sheet') {
              prompts++; check(step.message, `${p}/message`, allowed);
              if (step.type === 'choose-sheet') for (const [i, option] of step.options.entries()) if (option.steps) steps(option.steps, `${p}/options/${i}/steps`, new Set([...allowed, ...(step.id ? [step.id] : [])]), depth + 1, undo);
            }
            if (step.id) allowed.add(step.id);
          });
        };
        steps(value.steps, `${path}/steps`, available, 0);
        if (total > ACTION_LIMITS.totalSteps || calls > ACTION_LIMITS.calls || prompts > ACTION_LIMITS.prompts) add('limit_exceeded', path);
        if (value.undo) {
          const undo = value.undo; check(undo.message, `${path}/undo/message`, new Set(producers.keys()));
          if ('action' in undo) {
            const oldCalls = calls; calls = 0; steps(undo.action.steps, `${path}/undo/action/steps`, new Set(producers.keys()), 0, true); calls = oldCalls;
          } else if (calls) add('invalid_combination', `${path}/undo/rollback`);
        }
        visitActionSteps(value.steps, step => {
          if (step.type === 'call-service' && step.optimistic?.some(entry => 'target' in entry)) capabilities.add(OPTIMISTIC_TARGETS_CAPABILITY);
        });
      }
    if (value.type === 'http-request') {
      for (const [key, operand] of Object.entries(value.params)) useOperand(operand, `${path}/params/${key}`);
      if (value.body) useOperand(value.body, `${path}/body`);
      value.refresh?.forEach((id, index) => { if (collected.source(id, `${path}/refresh/${index}`) && !refreshSourceIds.has(id)) add('invalid_reference', `${path}/refresh/${index}`); });
      if (value.confirmation?.type === 'additional' && value.confirmation.when) { require('confirm-when'); usePredicate(value.confirmation.when, `${path}/confirmation/when`); }
      return;
    }
    if (value.type === 'domain') {
      require('power-toggle'); require('bindings');
      if ('icon' in value && value.icon !== undefined) require('room-power-icon');
      powerRefs.push({ id: value.sourceId, path: `${path}/sourceId`, code: 'invalid_combination', bedSideDisc });
      if (bedSideDisc) {
        require('bedside-power-disc');
        if (value.confirmation.type !== 'policy') add('invalid_combination', `${path}/confirmation/type`);
      }
      if (value.confirmation.type === 'additional' && value.confirmation.when) {
        require('confirm-when'); usePredicate(value.confirmation.when, `${path}/confirmation/when`);
      }
      return;
    }
    require('actions.navigation');
    switch (value.type) {
      case 'push': refs.push({ kind: 'page', id: value.pageId, path: `${path}/pageId`, from: surfaceKind, origin: surfaceId }); break;
      case 'present':
        if (value.ifPresented === 'replace') require('modal-handoff');
        if (Object.keys(value.arguments).length) require('route-arguments');
        refs.push({ kind: 'modal', id: value.modalId, path: `${path}/modalId` });
        const target = document.modals.find(modal => modal.id === value.modalId);
        if (target) {
          if (Object.keys(value.arguments).length > 16) add('limit_exceeded',`${path}/arguments`);
          for (const name of Object.keys(value.arguments)) if (!Object.hasOwn(target.parameters ?? {},name)) add('unknown_field',`${path}/arguments/${name}`);
          for (const [name,param] of Object.entries(target.parameters ?? {})) if (!param.optional && param.default === undefined && !Object.hasOwn(value.arguments,name)) add('missing_required',`${path}/arguments/${name}`);
          for (const [name,arg] of Object.entries(value.arguments)) {
            if (Object.hasOwn(target.parameters ?? {},name)) {
              useOperand(arg,`${path}/arguments/${name}`);
              if (arg.type === 'literal' && !fitsParameter(arg.value,target.parameters![name])) add('binding_type',`${path}/arguments/${name}`);
              else if (arg.type !== 'literal' && ['record','list'].includes(target.parameters![name].type)) {
                const shape = typeOperand(arg, { params: new Map(), allowRead: true, allowViewer: true, allowPresent: true, allowLocal: true, item: repeatScope && repeatScope !== 'lenient' ? repeatScope.shape : undefined }, `${path}/arguments/${name}`, newFacts());
                if (shape.kind !== 'any' && shape.kind !== 'never' && !isAssignable(shape,parameterShape(target.parameters![name]))) add('binding_type',`${path}/arguments/${name}`);
              }
            }
          }
        }
        break;
      case 'select-tab': refs.push({ kind: 'tab', id: value.tabId, path: `${path}/tabId` }); break;
      case 'dismiss-then-push': {
        // The destination has left the sheet: it may name a page, never a level.
        const was = surfaceKind;
        surfaceKind = 'leaving';
        action(value.destination, `${path}/destination`);
        surfaceKind = was;
        break;
      }
    }
  }
  /**
   * A page's own chrome settings: `hides` (`sh.page-chrome-hide@1`) names `button` and `shell-header` items of the app's chrome, each once; the shell menu cannot be hidden,
   * and a page that replaces the toolbar has no inherited items to drop (it may still hide the tab bar). `wideOpen` (`sh.page-wide-open@1`) needs nothing more than its capability.
   */
  function pageChrome(page: CompositionDocument['pages'][number], index: number) {
    const at = `/document/pages/${index}`;
    if (page.wideOpen !== undefined) require('page-wide-open');
    if (page.hides === undefined) return;
    require('page-chrome-hide');
    const items = page.hides.items ?? [];
    const hideable = new Set<string>(), menus = new Set<string>();
    for (const item of document.navigation.chrome.groups.flatMap(group => group.items)) (item.type === 'shell-menu' ? menus : hideable).add(item.id);
    const seen = new Set<string>();
    items.forEach((item, offset) => {
      if (seen.has(item)) add('duplicate_id', `${at}/hides/items/${offset}`);
      seen.add(item);
      if (!hideable.has(item)) add(menus.has(item) ? 'invalid_combination' : 'invalid_reference', `${at}/hides/items/${offset}`);
    });
    if (page.toolbar.type === 'replace' && items.length) add('invalid_combination', `${at}/hides/items`);
  }
  function chrome(groups: CompositionGroups, path: string) {
    groups.forEach((group, i) => {
      register('group', group.id, `${path}/${i}/id`);
      if (group.items.some(item => item.type === 'shell-header') &&
        (group.placement !== 'trailing' || group.items.length !== 1 || groups.filter(group => group.placement === 'trailing').length !== 1))
        add('invalid_combination', `${path}/${i}`);
      group.items.forEach((item, j) => {
        register('item', item.id, `${path}/${i}/items/${j}/id`);
        if (item.type === 'button') {
          action(item.action, `${path}/${i}/items/${j}/action`);
          // A drawn badge on a header button needs `sh.badge-nodes@1`; `none` is the shipped default.
          if (item.badge.type !== 'none') badge(item.badge, `${path}/${i}/items/${j}/badge`, true);
        }
        if (item.type === 'shell-header') {
          require('shell-header');
          if (item.quickLinksAction.type !== 'present') add('invalid_combination', `${path}/${i}/items/${j}/quickLinksAction`);
          if (item.profileAction.type !== 'present') add('invalid_combination', `${path}/${i}/items/${j}/profileAction`);
          action(item.quickLinksAction, `${path}/${i}/items/${j}/quickLinksAction`);
          action(item.profileAction, `${path}/${i}/items/${j}/profileAction`);
          // The look and badge of the Profile button (`sh.shell-profile@1`); the badge is the one every bar item has, authored here.
          if (item.profile) { require('shell-profile'); badge(item.profile.badge, `${path}/${i}/items/${j}/profile/badge`, true); }
        }
      });
    });
  }
  let nodes = 0;
  /** Whether the body root `type` may not sit at `depth`, in a grid or not: the rules a plain node of that type meets where it stands. */
  function placementRefused(root: CompositionNode, depth: number, grid: boolean): boolean {
    if (grid && (root.type === 'settings-link' || root.type === 'account-header')) return true;
    if (depth > 1 && (root.type === 'form' || root.type === 'pinned-actions')) return true;
    return root.type === 'local-tabs' && depth !== 1 && Boolean(root.props.scopeProviderId || root.props.pinned);
  }
  /** The pointer of what makes a child the wrong kind for its container: the reference's `componentId` when the body decides, else the node's `type`. */
  const typeAt = (child: CompositionNode, path: string) => child.type === 'component-ref' ? `${path}/componentId` : `${path}/type`;
  /** How many data sources the uses walked so far add to the document (private sources, one copy per use): they count toward the 1,000-source limit. */
  let expandedSources = 0;
  /** What a reference's arguments must be: one for each parameter, none for anything else, and a value that fits the parameter's kind. */
  function checkArgs(ref: ComponentRefNode, entry: ComponentEntry, path: string) {
    const params = new Map((entry.params ?? []).map(param => [param.name, param]));
    const given = ref.args ?? {};
    const keys = Object.keys(given);
    if (keys.length > COMPONENT_LIMITS.params) add('limit_exceeded', `${path}/args`);
    for (const key of keys) if (!params.has(key)) add('unknown_field', pointer(`${path}/args`, key));
    // `values` (`sh.component-values@1`): one JSON value for each `value` parameter, none for another kind, at most 16 and 8,192 bytes each.
    const valueKeys = Object.keys(ref.values ?? {});
    if (ref.values !== undefined) require('component-values');
    if (valueKeys.length > COMPONENT_LIMITS.values) add('limit_exceeded', `${path}/values`);
    for (const key of valueKeys) {
      const at = pointer(`${path}/values`, key);
      if (!params.has(key)) add('unknown_field', at);
      else if (params.get(key)!.kind !== 'value') add('invalid_combination', at);
      else if (new TextEncoder().encode(canonicalOfBounded(ref.values![key])).byteLength > COMPONENT_LIMITS.valueBytes) add('limit_exceeded', at);
    }
    for (const param of params.values()) {
      const at = pointer(`${path}/args`, param.name), value = given[param.name];
      // A `value` parameter has no argument: its value, when this use sets one, is in `values`.
      if (param.kind === 'value') { if (value !== undefined) add('invalid_combination', at); continue; }
      if (value === undefined) { add('missing_required', at); continue; }
      if (param.kind === 'text') continue;
      if (param.kind === 'symbol') { if (value.length > 80) add('invalid_value', at); continue; }
      if (param.kind === 'entity-id') { if (!ENTITY_ID.test(value)) add('invalid_value', at); continue; }
      if (!identifierSchema.safeParse(value).success) { add('invalid_value', at); continue; }
      refs.push({ kind: { 'source-id': 'source', 'page-id': 'page', 'modal-id': 'modal', 'state-id': 'local-state' }[param.kind], id: value, path: at, ...(param.kind === 'page-id' ? { from: 'argument' as const, origin: surfaceId } : {}) });
    }
    const owned = ownedSources(entry);
    if (owned.length > 0) {
      if (document.dataSources.length + expandedSources + owned.length > 1000) add('limit_exceeded', `${path}/componentId`);
      expandedSources += owned.length;
      if (references) expandSources(ref, entry).forEach((source, index) => {
        const at = `${path}/sources/${index}`;
        collected.define(source, at, { path: [], value: source }, source.kind === 'model' && source.model === 'pipeline@1'
          ? (accountingObserver ? checkObservedPipelineSource(source, at, accountingObserver) : checkPipelineSource(source, at)).entities : []);
      });
    }
    if ((keys.length || valueKeys.length) && entry.bindings?.length || owned.length) argUses.push({ ref, entry, path });
  }
  /**
   * A library entry's parameters, private sources and bindings: names are unique, a binding names a parameter and either a node of the body or a source
   * of the entry (not both), and a field that exists and fits the kind. A source's entity id is a valid entity id of its own.
   */
  function checkParams(entry: ComponentEntry, path: string) {
    const names = new Set<string>();
    entry.params?.forEach((param, index) => { if (names.has(param.name)) add('duplicate_id', `${path}/params/${index}/name`); names.add(param.name); });
    const bound = new Set<string>();
    entry.bindings?.forEach((binding, index) => {
      const at = `${path}/bindings/${index}`;
      const param = entry.params?.find(item => item.name === binding.param);
      if (!param) add('invalid_reference', `${at}/param`);
      if (binding.nodeId === undefined && binding.sourceId === undefined) { add('missing_required', `${at}/nodeId`); return; }
      if (binding.nodeId !== undefined && binding.sourceId !== undefined) { add('invalid_combination', `${at}/sourceId`); return; }
      const target = binding.nodeId !== undefined ? findNode(entry.node, binding.nodeId) : ownedSources(entry).find(source => source.id === binding.sourceId);
      const targetAt = binding.nodeId !== undefined ? `${at}/nodeId` : `${at}/sourceId`;
      if (!target) { add('invalid_reference', targetAt); return; }
      if (httpBindingTarget(target, binding.field)) { add('binding_type', `${at}/field`); return; }
      if (param?.kind === 'value') {
        // A `value` fills any field of a body node, present or not, as long as the object that holds it is there. Not a node's id, type or child lists,
        // which the expansion owns, and not a field of a source, which only an entity id may fill.
        const steps = binding.field.split('/').filter(Boolean);
        if (binding.nodeId === undefined || !steps.length || ['id', 'type', 'children', 'tabs', 'blocks'].includes(steps[0])) { add('binding_type', `${at}/field`); return; }
        const holder = readField(target, steps.slice(0, -1).join('/'));
        if (holder === null || typeof holder !== 'object') { add('invalid_reference', `${at}/field`); return; }
        // A list holds its items by position, which a place cannot create or remove: a value never fills an item of a list.
        if (Array.isArray(holder)) { add('binding_type', `${at}/field`); return; }
        // One field path, or one under another, is bound twice when either binding is a `value`: the second is refused.
        // The same field twice is `invalid_combination`, as for any binding, below.
        if (entry.bindings!.slice(0, index).some(other => other.nodeId === binding.nodeId && other.field !== binding.field && fieldsOverlap(other.field, binding.field))) add('invalid_value', `${at}/field`);
      } else {
        if (readField(target, binding.field) === undefined) { add('invalid_reference', `${at}/field`); return; }
        if (param && fieldKind(target, binding.field) !== param.kind) add('binding_type', `${at}/field`);
        if (entry.bindings!.slice(0, index).some(other => other.nodeId !== undefined && other.nodeId === binding.nodeId && other.field !== binding.field && fieldsOverlap(other.field, binding.field)
          && entry.params?.find(item => item.name === other.param)?.kind === 'value')) add('invalid_value', `${at}/field`);
      }
      const key = `${binding.nodeId !== undefined ? 'node' : 'source'}\0${binding.nodeId ?? binding.sourceId}\0${binding.field}`;
      if (bound.has(key)) add('invalid_combination', `${at}/field`);
      bound.add(key);
    });
  }
  /**
   * The parts of a tab container beyond its tabs: a tab's own rule and the areas (`sh.tab-blocks@1`), the bar's settings (`sh.tab-bar@1`), and the children
   * of each tab or area. Each capability is needed only when its part is present.
   */
  function tabParts(item: Extract<CompositionNode, { type: 'local-tabs' }>, p: string, depth: number) {
    const tabIds = item.tabs.map(tab => tab.id);
    item.tabs.forEach((tab, index) => {
      if (tab.visibleWhen !== undefined || tab.whenUnknown !== undefined) { require('tab-blocks'); visibility(tab, `${p}/tabs/${index}`); }
    });
    const bar = item.props.tabBar;
    if (bar) {
      require('tab-bar');
      const needsIcons = bar.placement === 'bottom' || bar.labels === 'icons' || bar.labels === 'icons-and-titles';
      if (needsIcons) item.tabs.forEach((tab, index) => { if (!tab.icon) add('missing_required', `${p}/tabs/${index}/icon`); });
      if (bar.placement === 'bottom' && item.props.pinned !== true) add('invalid_combination', `${p}/props/tabBar/placement`);
      if (bar.placement === 'top' && item.props.pinned === true) add('invalid_combination', `${p}/props/tabBar/placement`);
    }
    if (!item.blocks) { item.tabs.forEach((tab, index) => components(tab.children, `${p}/tabs/${index}/children`, depth + 1)); return; }
    require('tab-blocks');
    item.tabs.forEach((tab, index) => { if (tab.children.length) add('invalid_combination', `${p}/tabs/${index}/children`); });
    const covered = new Set<string>(), ids = new Set<string>();
    item.blocks.forEach((block, index) => {
      const at = `${p}/blocks/${index}`;
      if (ids.has(block.id)) add('duplicate_id', `${at}/id`);
      ids.add(block.id);
      const named = block.tabs === 'all' ? tabIds : block.tabs;
      if (block.tabs !== 'all') {
        const seen = new Set<string>();
        block.tabs.forEach((id, at2) => {
          if (!tabIds.includes(id) || seen.has(id)) add('invalid_reference', `${at}/tabs/${at2}`);
          seen.add(id);
        });
      }
      named.forEach(id => covered.add(id));
      visibility(block, at);
      block.children.forEach((child, childIndex) => {
        if (named.length !== 1 && ['form', 'pinned-actions'].includes(view(child).type)) add('invalid_combination', `${at}/children/${childIndex}/type`);
      });
      components(block.children, `${at}/children`, depth + 1);
    });
    item.tabs.forEach((tab, index) => { if (!covered.has(tab.id)) add('invalid_combination', `${p}/tabs/${index}`); });
  }
  /**
   * `stack` (`sh.stack@1`): children in a row or a column. Its `groups` (and the collapsed arrangement's) must hold every direct child exactly once, by id; a
   * collapse is for a horizontal stack, and `fits` names direct children and means something only with the `overflow` trigger. A stack with an action is one
   * accessibility element (a button) by default. A background action leaves the children independently accessible.
   */
  function stack(item: Extract<CompositionNode, { type: 'stack' }>, p: string, depth: number) {
    require('stack'); require('text-style');
    const ids = new Set(item.children.map(child => child.id));
    const partition = (groups: { children: string[] }[], path: string) => {
      const seen = new Set<string>();
      groups.forEach((group, gi) => group.children.forEach((childId, ci) => {
        if (!ids.has(childId)) add('invalid_reference', `${path}/${gi}/children/${ci}`);
        else if (seen.has(childId)) add('duplicate_id', `${path}/${gi}/children/${ci}`);
        seen.add(childId);
      }));
      if (item.children.some(child => !seen.has(child.id))) add('missing_required', path);
    };
    const props = item.props, collapse = props.collapse;
    if (props.actionScope === 'background') {
      require('stack-background-action');
      if (!item.action) add('invalid_combination', `${p}/props/actionScope`);
    }
    if (props.surface?.type === 'fill') {
      inkSlot(props.surface.fill, `${p}/props/surface/fill`);
      inkSlot(props.surface.border?.ink, `${p}/props/surface/border/ink`);
    }
    if (props.groups) partition(props.groups, `${p}/props/groups`);
    if (collapse) {
      if (props.axis !== 'horizontal') add('invalid_combination', `${p}/props/collapse`);
      if (new Set(collapse.when).size !== collapse.when.length) add('invalid_value', `${p}/props/collapse/when`);
      collapse.fits?.forEach((childId, index) => { if (!ids.has(childId)) add('invalid_reference', `${p}/props/collapse/fits/${index}`); });
      if (collapse.fits?.length && !collapse.when.includes('overflow')) add('invalid_combination', `${p}/props/collapse/fits`);
      if (collapse.groups) partition(collapse.groups, `${p}/props/collapse/groups`);
    }
    const a11y = item.a11y;
    if (a11y) {
      for (const key of ['role', 'label', 'value', 'hint'] as const) {
        if (a11y.element !== 'group' && a11y[key] !== undefined) add('invalid_combination', `${p}/a11y/${key}`);
      }
      if (a11y.label) binding(a11y.label, 'string', `${p}/a11y/label`);
      if (a11y.value) binding(a11y.value, 'string', `${p}/a11y/value`);
      if (a11y.role === 'button' && !item.action) add('invalid_combination', `${p}/a11y/role`);
      if (item.action && a11y.role !== undefined && a11y.role !== 'button') add('invalid_combination', `${p}/a11y/role`);
    }
    if (item.action) {
      if (!a11y) add('missing_required', `${p}/a11y`);
      else if (a11y.element !== 'group') add('invalid_combination', `${p}/a11y/element`);
      const taps = (nodes: CompositionNode[], path: string) => nodes.forEach((child, index) => {
        const shown = view(child);
        if (['primary-button', 'bound-control', 'local-control', 'navigation-tile', 'action-tile', 'state-tile', 'status-chip', 'row', 'settings-link', 'schedule-editor'].includes(shown.type)
          || (shown.type === 'stack' && shown.action !== undefined)) add('invalid_combination', `${path}/${index}/type`);
        else taps(compositionChildren(shown), `${path}/${index}/children`);
      });
      if (props.actionScope !== 'background') taps(item.children, `${p}/children`);
      action(item.action, `${p}/action`);
    }
    components(item.children, `${p}/children`, depth + 1);
  }
  /**
   * `repeat` (`sh.repeat@1`): one copy of its first child for every record of a `records` flow. The flow must exist and give records (`binding_type`); a repeat
   * does not hold a repeat or a saved component, whose body could (`invalid_combination`); the paging fits the repeat's axis and its counts; the second
   * child is the placeholder and exists exactly when `placeholder` is set. The first child is walked with the flow's record shape in scope, so an `item`
   * path the flow does not give is `invalid_reference`; the placeholder has no record, so `item` is refused there.
   */
  function repeat(item: RepeatNode, p: string, depth: number) {
    require('repeat');
    const props = item.props, base = `${p}/props`;
    const host = repeatHost({ children: surfaceComponents }, item);
    if (props.layout) require('repeat-collection');
    if (props.layout && props.limit && props.limit > (host === 'page' || host === 'strip' && props.key ? 500 : 100)) add('limit_exceeded', `${base}/limit`);
    if (props.limit && props.limit > (props.loadMore ? 200 : 100) && !props.layout) require('repeat-collection');
    if (props.layout && host === 'strip' && !props.key && (props.limit ?? 100) > 100) add('limit_exceeded', `${base}/limit`);
    const consumers = repeatConsumers.get(props.providerId) ?? []; consumers.push(Boolean(props.layout)); repeatConsumers.set(props.providerId, consumers);
    if (item.props.paging && usesRepeatPagingOptions(item.props.paging)) require(REPEAT_PAGING_OPTIONS);
    if (usesRepeatPresentation(item.props)) require(REPEAT_PRESENTATION);
    if (repeatScope) add('invalid_combination', `${p}/type`);
    const found = checkRepeat(item, p);
    issues.push(...found.issues);
    const source = collected.source(item.props.providerId, `${p}/props/providerId`);
    let shape: Shape | undefined;
    if (!source) add('invalid_reference', `${p}/props/providerId`);
    else if (item.props.recordSet && isWeatherSource(source)) {
      const records = weatherRecordSets[item.props.recordSet];
      requireModelRead(records.capability, `${p}/props/recordSet`);
      shape = records.item;
    }
    else if (item.props.recordSet || source.kind !== 'model' || source.model !== 'pipeline@1') add('binding_type', `${p}/props/providerId`);
    else {
      const provided = checkRepeatProvider(source.inputs, `${p}/props`, Boolean(item.props.loadMore));
      issues.push(...provided.issues);
      shape = provided.item;
    }
    const outer = repeatScope;
    const operand = (value: Operand | undefined, path: string, structure = false) => {
      if (!value) return;
      useOperand(value, path);
      const kind = operandKind(value);
      if (kind === 'structure') add('binding_type', path);
      if (structure && kind !== undefined && kind !== 'string') add('binding_type', path);
    };
    if (props.key && shape) {
      const key = shapeAt(shape, props.key);
      if (!key && shape.kind !== 'any') add('invalid_reference', `${base}/key`);
      if (key && key.kind !== 'any' && !['string', 'number', 'boolean'].includes(key.kind) && !(key.kind === 'union' && key.of.every(member => ['string', 'number', 'boolean', 'null'].includes(member.kind)))) add('binding_type', `${base}/key`);
      if (source?.kind === 'model' && source.model === 'pipeline@1' && source.inputs.request.type === 'service-response' && source.inputs.request.paging?.identity && JSON.stringify(source.inputs.request.paging.identity) !== JSON.stringify(props.key)) add('invalid_combination', `${base}/key`);
    }
    if (props.layout) {
      repeatScope = { shape: shape ?? { kind: 'any' } };
      if (props.where) usePredicate(props.where, `${base}/where`);
      props.order?.forEach((entry, index) => operand(entry.value, `${base}/order/${index}/value`));
      if (props.sections) {
        operand(props.sections.by, `${base}/sections/by`);
        if (props.sections.label) { const was = repeatScope; repeatScope = { shape: shape ?? { kind: 'any' }, section: true }; operand(props.sections.label, `${base}/sections/label`, true); repeatScope = was; }
      }
      const seen = new Set<string>();
      const state = (stateId: string, path: string, kinds: string[]) => {
        if (seen.has(stateId)) add('invalid_combination', path); seen.add(stateId);
        const field = localFields.get(stateId);
        if (!field) add('invalid_reference', path); else if (!kinds.includes(field.type)) add('binding_type', path);
        return field;
      };
      if (props.search) state(props.search.stateId, `${base}/search/stateId`, ['string']);
      props.filters?.forEach((filter, index) => state(filter.stateId, `${base}/filters/${index}/stateId`, ['choice', 'boolean']));
      if (props.sort) {
        const field = state(props.sort.stateId, `${base}/sort/stateId`, ['choice']);
        const options = new Set<string>();
        props.sort.orders?.forEach((order, index) => {
          if (options.has(order.option)) add('invalid_value', `${base}/sort/orders/${index}/option`); options.add(order.option);
          if (field?.type === 'choice' && !field.options.some(option => option.id === order.option)) add('invalid_reference', `${base}/sort/orders/${index}/option`);
          order.keys.forEach((key, at) => operand(key.value, `${base}/sort/orders/${index}/keys/${at}/value`));
        });
        if (props.sort.reverse) state(props.sort.reverse.stateId, `${base}/sort/reverse/stateId`, ['boolean']);
      }
      if (props.checkable) {
        const check = props.checkable;
        usePredicate(check.checked, `${base}/checkable/checked`);
        operand(check.label, `${base}/checkable/label`, true);
        if (check.enabledWhen) usePredicate(check.enabledWhen, `${base}/checkable/enabledWhen`);
        action(check.action, `${base}/checkable/action`);
        if (check.uncheck) action(check.uncheck, `${base}/checkable/uncheck`);
      }
      for (const side of ['leading', 'trailing'] as const) props.swipeActions?.[side]?.actions.forEach((entry, index) => {
        const at = `${base}/swipeActions/${side}/actions/${index}`;
        if (entry.when) usePredicate(entry.when, `${at}/when`);
        action(entry.action, `${at}/action`);
      });
      if (props.pullToRefresh && !(source?.kind === 'model' && source.model === 'pipeline@1' && source.inputs.refresh?.on.includes('manual'))) add('invalid_combination', `${base}/pullToRefresh`);
      for (const entry of optimisticRefs.filter(entry => entry.target === 'pipeline-item' && entry.sourceId === props.providerId && entry.pointer.startsWith(base))) {
        if (props.key?.length !== 1 || entry.field !== props.key[0]) add('invalid_combination', `${entry.pointer.replace(/\/sourceId$/, '/key/field')}`);
        const key = props.key && shape ? shapeAt(shape, props.key) : undefined;
        if (key?.kind === 'boolean') add('binding_type', `${entry.pointer.replace(/\/sourceId$/, '/key/field')}`);
      }
    }
    item.children.forEach((child, index) => {
      // With no usable flow the paths cannot be checked, but `item` and `index` still stand: any shape fits.
      const role = repeatChildRole(props, index);
      repeatScope = { shape: shape ?? { kind: 'any' }, ...(role === 'placeholder' ? { placeholder: true } : role === 'header' ? { section: true } : {}) };
      if (child.type === 'component-ref') { add('invalid_combination', `${p}/children/${index}/type`); return; }
      components([child], `${p}/children/${index}`, depth + 1, false, true);
    });
    repeatScope = outer;
  }
  // MARK: Chart and linear gauge (`sh.chart@1`, `sh.linear-gauge@1`)
  /** A number operand slot: walked like any operand, and refused (`binding_type`) when it can only give text, a yes or no, or a structure. */
  function numberOperand(operand: Operand, path: string) {
    useOperand(operand, path);
    const kind = operandKind(operand);
    if (kind !== undefined && kind !== 'number') add('binding_type', path);
  }
  /**
   * A chart's `source` series (`sh.chart@1` reading a records flow, `chart-source.ts`): the flow it names (or the repeat it sits in) must give records, and
   * `x.label` and `y` are walked with one record's shape in scope, so an `item` path the flow does not give is `invalid_reference` and one of the wrong kind
   * `binding_type`. `limit` and the operands are checked even when the flow is refused, so every slot is still walked.
   */
  function chartSource(series: Extract<Extract<CompositionNode, { type: 'chart' }>['props']['series'], { type: 'source' }>, path: string) {
    const lookup = { get: (id: string) => collected.source(id, `${path}/providerId`) };
    const found = checkChartSource({ series, path }, lookup, repeatScope);
    issues.push(...found.issues);
    const outer = repeatScope;
    repeatScope = { shape: found.shape };
    useOperand(series.x.label, `${path}/x/label`);
    numberOperand(series.y, `${path}/y`);
    repeatScope = outer;
    const label = operandKind(series.x.label);
    if (label !== undefined && label !== 'string') add('binding_type', `${path}/x/label`);
    issues.push(...checkChartOperandKind(series.x.label, found.shape, 'string', `${path}/x/label`), ...checkChartOperandKind(series.y, found.shape, 'number', `${path}/y`));
  }
  /**
   * `chart` (`sh.chart@1`): one series as bars, a line or an area. A `bar` block is for bars and a `line` block for the other two; a `ceiling` domain is
   * `min` to `max` in steps; a `fixed` one has a range; a `two-step` one reads its smallest step from an operand and its factors rise in (0, 10]. An axis
   * label pattern holds `{value}` once and no other brace. A `source` series is judged by `chartSource` below (`chart-source.ts`).
   */
  function chart(item: Extract<CompositionNode, { type: 'chart' }>, p: string) {
    require('chart');
    const { mark, series, domain, axis, bar, line } = item.props;
    if (bar !== undefined && mark !== 'bar') add('invalid_combination', `${p}/props/bar`);
    if (line !== undefined && mark === 'bar') add('invalid_combination', `${p}/props/line`);
    if (domain.type === 'ceiling') {
      if (domain.min > domain.max) add('invalid_value', `${p}/props/domain/max`);
    } else if (domain.type === 'fixed') {
      if (domain.min >= domain.max) add('invalid_value', `${p}/props/domain/max`);
    } else {
      numberOperand(domain.minimumStep, `${p}/props/domain/minimumStep`);
      if (domain.minimumStep.type === 'literal' && typeof domain.minimumStep.value === 'number' && domain.minimumStep.value <= 0) add('invalid_value', `${p}/props/domain/minimumStep`);
      const factors = domain.factors;
      if (factors && factors.some((factor, index) => index > 0 && factor <= factors[index - 1])) add('invalid_value', `${p}/props/domain/factors`);
    }
    const pattern = axis?.label?.pattern;
    if (pattern !== undefined) {
      const rest = pattern.replace('{value}', '');
      if (rest.length === pattern.length || rest.includes('{') || rest.includes('}')) add('invalid_value', `${p}/props/axis/label/pattern`);
    }
    if (series.type === 'source') chartSource(series, `${p}/props/series`);
    binding(item.a11y.label, 'string', `${p}/a11y/label`);
  }
  /**
   * `linear-gauge` (`sh.linear-gauge@1`): a `span` gauge needs its span, a `scale` gauge has none; the marker and the value come together; the gradient has
   * two to eight stops that never fall back; the value and the span are number operands.
   */
  function linearGauge(item: Extract<CompositionNode, { type: 'linear-gauge' }>, p: string) {
    require('linear-gauge');
    const { value, span, fill, stops, marker } = item.props;
    if (fill === 'span' && !span) add('missing_required', `${p}/props/span`);
    if (fill === 'scale' && span) add('invalid_combination', `${p}/props/span`);
    if (marker && !value) add('missing_required', `${p}/props/value`);
    if (value && !marker) add('invalid_combination', `${p}/props/value`);
    if (value) numberOperand(value, `${p}/props/value`);
    if (span) { numberOperand(span.start, `${p}/props/span/start`); numberOperand(span.size, `${p}/props/span/size`); }
    if (stops.length < 2) add('invalid_value', `${p}/props/stops`);
    stops.forEach((stop, index) => { if (index > 0 && stop.at < stops[index - 1].at) add('invalid_value', `${p}/props/stops/${index}/at`); });
    if (item.a11y.element === 'value') {
      binding(item.a11y.label, 'string', `${p}/a11y/label`);
      if (item.a11y.value) binding(item.a11y.value, 'string', `${p}/a11y/value`);
    }
  }
  /** `overlay` (`sh.overlay@1`): a base and up to four small controls on top, each at one of five anchors. */
  function overlay(item: Extract<CompositionNode, { type: 'overlay' }>, p: string, depth: number) {
    require('overlay');
    if (item.children.length === 0) { add('missing_required', `${p}/children`); return; }
    const onTop = item.children.slice(1);
    const anchored = new Set<string>();
    item.props.anchors.forEach((entry, index) => {
      if (!onTop.some(child => child.id === entry.childId)) add('invalid_reference', `${p}/props/anchors/${index}/childId`);
      else if (anchored.has(entry.childId)) add('duplicate_id', `${p}/props/anchors/${index}/childId`);
      anchored.add(entry.childId);
    });
    item.children.forEach((child, index) => {
      const shown = view(child);
      if (shown.type === 'overlay') add('invalid_combination', `${p}/children/${index}/type`);
      if (index === 0) return;
      if (!anchored.has(child.id)) add('missing_required', `${p}/props/anchors`);
      const allowed = shown.type === 'primary-button' || shown.type === 'status-pill' || shown.type === 'text' || (shown.type === 'bound-control' && shown.props.kind === 'button');
      if (!allowed) add('invalid_combination', `${p}/children/${index}/type`);
    });
    components(item.children, `${p}/children`, depth + 1);
  }
  // MARK: Dial and arc track (`sh.dial@1`, `sh.arc-track@1`)
  /** A number operand slot of a dial or an arc: walked like any operand, and refused (`binding_type`) when it can only give text, a yes or no, or a structure. */
  function dialNumber(operand: Operand, path: string) {
    useOperand(operand, path);
    const kind = operandKind(operand);
    if (kind !== undefined && kind !== 'number') add('binding_type', path);
  }
  /**
   * `dial` (`sh.dial@1`): ticks on a sweep, letters, a flag, a pointer and text in the middle. `degrees` reads a full turn, so the sweep must be 360; a ring's outer
   * end lies beyond its inner end; a skipped tick is one the ring has; a letter that needs a value needs a pointer; the middle's lines follow the rules of a `text`.
   */
  function dial(item: Extract<CompositionNode, { type: 'dial' }>, p: string) {
    require('dial');
    const { sweep, scale, ticks, pointer, labels, size, center } = item.props;
    if (scale === 'degrees' && sweep.length !== 360) add('invalid_combination', `${p}/props/scale`);
    if (size?.maxPoints !== undefined && size.maxPoints < size.points) add('invalid_value', `${p}/props/size/maxPoints`);
    if (ticks) {
      if (ticks.outer <= ticks.inner) add('invalid_value', `${p}/props/ticks/outer`);
      if (ticks.alternate && ticks.alternate.inner >= ticks.outer) add('invalid_value', `${p}/props/ticks/alternate/inner`);
      ticks.skip?.forEach((index, at) => { if (index >= ticks.count) add('invalid_value', `${p}/props/ticks/skip/${at}`); });
    }
    if (pointer) {
      dialNumber(pointer.value, `${p}/props/pointer/value`);
      if (pointer.kind === 'tick' && pointer.outer <= pointer.inner) add('invalid_value', `${p}/props/pointer/outer`);
    }
    if (item.props.textAt) {
      // The place of the middle's block (`sh.dial-text-place@1`): it states a share or an offset, and there is a block to place.
      require('dial-text-place');
      if (item.props.textAt.share === undefined && item.props.textAt.offset === undefined) add('invalid_value', `${p}/props/textAt`);
      if (!center) add('invalid_combination', `${p}/props/textAt`);
    }
    labels?.items.forEach((label, index) => { if (label.needsValue && !pointer) add('invalid_combination', `${p}/props/labels/items/${index}/needsValue`); });
    center?.forEach((line, index) => {
      const at = `${p}/props/center/${index}`;
      require('text');
      if (['subheadline', 'footnote'].includes(line.style)) require('supporting-text-styles');
      if (line.style === 'section-title') require('section-title');
      if (!baseTextStyles.includes(line.style) || line.font || line.ink || line.lines !== undefined || line.align || line.overflow) require('text-style');
      if (line.font?.scale?.maxPoints !== undefined && line.font.scale.maxPoints < line.font.scale.points) add('invalid_value', `${at}/font/scale/maxPoints`);
      if (line.overflow === 'ticker' && line.lines !== 1) add('invalid_combination', `${at}/overflow`);
      binding(line.value, 'string', `${at}/value`);
    });
    if (item.a11y.element === 'value') {
      binding(item.a11y.label, 'string', `${p}/a11y/label`);
      if (item.a11y.value) binding(item.a11y.value, 'string', `${p}/a11y/value`);
    }
  }
  /**
   * `dial-control` (`sh.dial-control@1`): see `dial-control.ts` for the structural rules. Here the operands are walked: a stopper's value, a gap, a limit and the
   * reading are numbers; every look and text follows its own rule; the dial's one call reads each stopper as `control` with a `stopper`, and a stopper's own call
   * reads a bare `control`. A call that never reads the value would change nothing.
   */
  function dialControl(item: Extract<CompositionNode, { type: 'dial-control' }>, p: string) {
    require('dial-control');
    if ('binding' in item) {
      require('bindings');
      if (isBedSideDialControlNode(item)) {
        const { props } = item;
        capabilities.add(DIAL_BED_SIDE_TARGET_CAPABILITY);
        bedroomRefs.push({ id: item.binding.sourceId, providers: ['bed-side'], path: `${p}/binding/sourceId` });
        for (const problem of bedScopeProblems(props.scope)) add(problem.code, `${p}/props/scope${problem.at}`);
        if (props.scope.messageFormat === 'bed-scope') require('bed-scope-context');
        const failure = tokenProblem(props.failureText);
        if (failure) add(failure, `${p}/props/failureText`);
      }
      return;
    }
    const { props } = item;
    if (props.temperatureCommand) {
      capabilities.add(DIAL_TEMPERATURE_COMMAND_CAPABILITY);
      const at = `${p}/props/temperatureCommand/sourceId`;
      const source = collected.source(props.temperatureCommand.sourceId, at);
      if (!source) add('invalid_reference', at);
      else if (source.kind !== 'model' || source.model !== 'climate@1' || !source.inputs.entityId.startsWith('climate.')) add('binding_type', at);
    }
    continuousPolicy(props.commit, `${p}/props/commit`, props.range, 'dial');
    if (props.temperatureCommand && props.commit !== undefined && props.commit !== 'release') add('invalid_combination', `${p}/props/commit`);
    const ids = props.stoppers.map(stopper => stopper.id);
    continuousAction(item.onDragChange, `${p}/onDragChange`, true, props.commit, props.range, 'dial', ids);
    continuousAction(item.onRelease, `${p}/onRelease`, false, props.commit, props.range, 'dial', ids);
    const spoken = [{ at: `/props/failureText`, text: props.failureText }];
    props.stoppers.forEach((stopper, index) => { if (stopper.spokenValue !== undefined) spoken.push({ at: `/props/stoppers/${index}/spokenValue`, text: stopper.spokenValue }); });
    for (const problem of dialControlProblems(item, spoken)) add(problem.code, `${p}${problem.at}`);
    props.stoppers.forEach((stopper, index) => {
      const at = `${p}/props/stoppers/${index}`;
      dialNumber(stopper.value, `${at}/value`);
      binding(stopper.label, 'string', `${at}/label`);
      ruleSlot(stopper.ink, `${at}/ink`);
      if (stopper.trailInk) ruleSlot(stopper.trailInk, `${at}/trailInk`);
      if (stopper.trailInk && (stopper.trail === undefined || stopper.trail === 'none')) add('invalid_combination', `${at}/trailInk`);
      if (stopper.limit?.min) dialNumber(stopper.limit.min, `${at}/limit/min`);
      if (stopper.limit?.max) dialNumber(stopper.limit.max, `${at}/limit/max`);
      if (stopper.action) {
        if (props.commit !== undefined && props.commit !== 'release' && stopper.action.confirmation?.type === 'additional') add('invalid_combination', `${at}/action/confirmation`);
        const facts = checkCallService(stopper.action, `${at}/action`, true, repeatScope, undefined, accountingObserver);
        require('call-service'); absorb(facts);
        if (!facts.usesControl) add('invalid_combination', `${at}/action`);
      }
    });
    if (item.action) {
      if (props.commit !== undefined && props.commit !== 'release' && item.action.confirmation?.type === 'additional') add('invalid_combination', `${p}/action/confirmation`);
      const facts = checkCallService(item.action, `${p}/action`, true, repeatScope, ids, accountingObserver);
      require('call-service'); absorb(facts);
      if (!facts.usesControl) add('invalid_combination', `${p}/action`);
    }
    if (props.between?.gap) dialNumber(props.between.gap, `${p}/props/between/gap`);
    if (props.reading) { dialNumber(props.reading.value, `${p}/props/reading/value`); ruleSlot(props.reading.ink, `${p}/props/reading/ink`); }
    const { top, caption } = props.center;
    if (top) binding(top, 'string', `${p}/props/center/top`);
    if (caption && caption !== 'stoppers') {
      const path = `${p}/props/center/caption`;
      if (caption.type === 'stopper-values') {
        capabilities.add(DIAL_CAPTION_CONTEXT_CAPABILITY);
        if (caption.icon) require('symbols');
        if (caption.context) {
          for (const key of ['current', 'setpoints'] as const) {
            const problem = captionTemplateProblem(caption.context[key]);
            if (problem) add(problem, `${path}/context/${key}`);
          }
          if (item.a11y.value) add('invalid_combination', `${p}/a11y/value`);
        }
      } else binding(caption, 'string', path);
    }
    if (props.dimmedWhen) usePredicate(props.dimmedWhen, `${p}/props/dimmedWhen`);
    enabled(item.enabledWhen, p);
    binding(item.a11y.label, 'string', `${p}/a11y/label`);
    if (item.a11y.value) binding(item.a11y.value, 'string', `${p}/a11y/value`);
  }
  /**
   * `arc-track` (`sh.arc-track@1`): the curve's three points and the horizon's two lie in the box; the marker and the progress come together; the progress is a
   * number operand.
   */
  function arcTrack(item: Extract<CompositionNode, { type: 'arc-track' }>, p: string) {
    require('arc-track');
    const { curve, box, horizon, progress, marker } = item.props;
    const inside = ([x, y]: number[]) => x <= box[0] && y <= box[1];
    (['from', 'control', 'to'] as const).forEach(key => { if (!inside(curve[key])) add('invalid_value', `${p}/props/curve/${key}`); });
    if (horizon) (['from', 'to'] as const).forEach(key => { if (!inside(horizon[key])) add('invalid_value', `${p}/props/horizon/${key}`); });
    if (marker && !progress) add('missing_required', `${p}/props/progress`);
    if (progress && !marker) add('invalid_combination', `${p}/props/progress`);
    if (progress) dialNumber(progress, `${p}/props/progress`);
    if (item.a11y.element === 'value') {
      binding(item.a11y.label, 'string', `${p}/a11y/label`);
      if (item.a11y.value) binding(item.a11y.value, 'string', `${p}/a11y/value`);
    }
  }
  /**
   * A bound control's generated options (`sh.bound-options-read@1`), the parts of its row (`sh.bound-row-parts@1`) and its check face (`sh.check-face@1`).
   * Options are for a choice. The row parts are for a toggle drawn as a row; a check face keeps only the title, the hint, the failure caption and its tint.
   */
  function boundRow(item: LegacyBoundControlNode, p: string) {
    const props = item.props, kind = props.kind, from = props.optionsFrom;
    if (from) {
      require('bound-options-read'); require('list-read'); require('bindings');
      if (kind !== 'choice') add('invalid_combination', `${p}/props/optionsFrom`);
      expressionRefs.push({ sourceId: from.from.sourceId, path: from.from.path, pointer: `${p}/props/optionsFrom`, kind: 'string', entityOnly: 'list' });
      useOperand(from.current, `${p}/props/optionsFrom/current`);
      const shown = operandKind(from.current);
      if (shown !== undefined && shown !== 'string') add('binding_type', `${p}/props/optionsFrom/current`);
      useCall(from.action, `${p}/props/optionsFrom/action`, true);
    }
    const asRow = kind === 'toggle' && (props.surface ?? 'row') === 'row';
    const check = props.face === 'check';
    const parts: [string, unknown][] = [['subtitle', props.subtitle], ['hint', props.hint], ['metrics', props.metrics], ['failureText', props.failureText], ['glyph', props.glyph]];
    for (const [key, value] of parts) {
      if (value === undefined) continue;
      require('bound-row-parts');
      if (!asRow || (check && key !== 'hint' && key !== 'failureText')) add('invalid_combination', `${p}/props/${key}`);
    }
    if (props.subtitle) binding(props.subtitle, 'string', `${p}/props/subtitle`);
    if (props.glyph) {
      ruleSlot(props.glyph, `${p}/props/glyph`);
      if (!item.icon) add('invalid_combination', `${p}/props/glyph`);
    }
    if (props.face !== undefined) {
      if (props.face === 'dropdown' || props.face === 'segmented') {
        if (kind !== 'choice') add('invalid_combination', `${p}/props/face`);
      } else {
        require('check-face');
        if (!asRow) add('invalid_combination', `${p}/props/face`);
        if (check && item.icon) add('invalid_combination', `${p}/icon`);
      }
    }
    if (props.checkTint !== undefined) {
      require('check-face');
      if (!check) add('invalid_combination', `${p}/props/checkTint`);
    }
  }
  /** A state tile's own parts (`sh.tile-parts@1`): a subtitle, a progress fill, up to two buttons and a destination, each needed only when present. */
  function tileParts(item: Extract<CompositionNode, { type: 'state-tile' }>, p: string) {
    const parts = item.props;
    if (parts.subtitle !== undefined || parts.progress !== undefined || parts.discs !== undefined || item.action !== undefined) require('tile-parts');
    if (parts.subtitle) binding(parts.subtitle, 'string', `${p}/props/subtitle`);
    if (parts.progress) {
      useOperand(parts.progress, `${p}/props/progress`);
      const kind = operandKind(parts.progress);
      if (kind !== undefined && kind !== 'number') add('binding_type', `${p}/props/progress`);
    }
    const ids = new Set<string>();
    parts.discs?.forEach((disc, index) => {
      const at = `${p}/props/discs/${index}`;
      if (ids.has(disc.id)) add('duplicate_id', `${at}/id`);
      ids.add(disc.id);
      // A symbol by rule or entity, a label by rule or expression, and a label that names the tile (`sh.tile-disc-rules@1`).
      ruleSlot(disc.icon, `${at}/icon`);
      if (disc.icon.type !== 'sf-symbol' || typeof disc.label !== 'string' || disc.namesTile !== undefined) require('tile-disc-rules');
      if (typeof disc.label !== 'string') binding(disc.label, 'string', `${at}/label`);
      if (disc.action.type === 'conditional') {
        for (const plain of plainActions(disc.action, `${at}/action`)) if (plain.action.type === 'domain') add('invalid_combination', `${plain.path}/type`);
      }
      if (disc.holdsProgress !== undefined) capabilities.add(TILE_BODY_CAPABILITY);
      action(disc.action, `${at}/action`, true);
      visibility(disc, at);
      enabled(disc.enabledWhen, at);
    });
    if (parts.bodyDiscId !== undefined) {
      capabilities.add(TILE_BODY_CAPABILITY);
      if (!ids.has(parts.bodyDiscId)) add('invalid_reference', `${p}/props/bodyDiscId`);
      else if (item.action) add('invalid_combination', `${p}/props/bodyDiscId`);
    }
    if (parts.personalization) capabilities.add(TILE_BODY_CAPABILITY);
    if (item.action) action(item.action, `${p}/action`);
    swipe(item.props.swipe, 'state-tile', `${p}/props/swipe`, item.props.swipe?.value);
  }
  /**
   * Swipe to adjust (`sh.tile-swipe@1`). The range, the detent and what belongs to one tile type only are `swipeProblems`; here the value must be a number,
   * and the call must use `control` (a swipe whose call never uses the value would change nothing) and must not ask first (a drag that ends in a
   * question is not feedback that predicts the result).
   */
  function swipe(found: TileSwipe | undefined, tile: SwipeTile, at: string, valueOperand: Operand | undefined) {
    if (!found) return;
    require('tile-swipe');
    for (const problem of swipeProblems(found, tile)) add(problem.code, `${at}${problem.at}`);
    if (valueOperand) {
      useOperand(valueOperand, `${at}/value`);
      const kind = operandKind(valueOperand);
      if (kind !== undefined && kind !== 'number') add('binding_type', `${at}/value`);
    }
    if (found.action) {
      const facts = checkCallService(found.action, `${at}/action`, true, undefined, undefined, accountingObserver);
      require('call-service'); absorb(facts);
      if (!facts.usesControl) add('invalid_combination', `${at}/action`);
      if (found.action.confirmation?.type === 'additional') add('invalid_combination', `${at}/action/confirmation`);
    }
    continuousPolicy(found.commit, `${at}/commit`, found.range, 'swipe');
    continuousAction(found.onDragChange, `${at}/onDragChange`, true, found.commit, found.range, 'swipe');
    continuousAction(found.onRelease, `${at}/onRelease`, false, found.commit, found.range, 'swipe');
    if (found.rest !== undefined || found.zeroWord !== undefined || found.zeroAction !== undefined || found.enabledWhen !== undefined) capabilities.add(TILE_SWIPE_OPTIONS_CAPABILITY);
    if (found.zeroAction) {
      require('call-service');
      absorb(checkCallService(found.zeroAction, `${at}/zeroAction`, false, undefined, undefined, accountingObserver));
    }
    if (found.enabledWhen) enabled(found.enabledWhen, at);
  }
  /** State words (`sh.state-words@1`): the capability is needed exactly when a `words` object is present; each key must be one the tile draws and hold its token. */
  function words(found: StateWords | undefined, allowed: readonly (keyof StateWords)[], at: string) {
    if (!found) return;
    require('state-words');
    for (const problem of wordProblems(found, allowed)) add(problem.code, `${at}${problem.at}`);
  }
  function statusFace(sourceId: string, sourcePath: string, props: Omit<Extract<CompositionNode, { type: 'status-chip' }>['props'], 'sourceId'>,
    path: string, overview: boolean) {
    require('home-status'); require('bindings');
    homeRefs.push({ id: sourceId, model: 'home-status@1', path: sourcePath });
    const states = new Set<string>();
    props.states.forEach((state, index) => {
      if (states.has(state.state)) add('invalid_combination', `${path}/states/${index}/state`);
      states.add(state.state);
      look(state.appearance, `${path}/states/${index}/appearance`);
      if (overview && state.appearance.glyph) require('overview-glyph-tint');
    });
    look(props.fallback, `${path}/fallback`);
    if (overview && props.fallback.glyph) require('overview-glyph-tint');
  }
  function overviewTile(sourceId: string, sourcePath: string, props: Omit<Extract<CompositionNode, { type: 'room-overview-tile' }>['props'], 'sourceId'>,
    path: string, intent: ActionSlot | undefined, actionPath: string, copy: StateWords | undefined, wordsPath: string) {
    statusFace(sourceId, sourcePath, props, path, true);
    if (props.powerSourceId) {
      require('home-light'); require('room-light-power');
      homeRefs.push({ id: props.powerSourceId, model: 'home-light@1', path: `${path}/powerSourceId` });
      homePowerRefs.push({ status: sourceId, power: props.powerSourceId, path: `${path}/powerSourceId` });
      if (!intent) add('invalid_combination', `${path}/powerSourceId`);
    }
    if (intent) action(intent, actionPath);
    if (copy) { require('state-words'); overviewWords.push({ sourceId, words: copy, path: wordsPath }); }
  }
  function cameraTile(sourceId: string, sourcePath: string, intent: Extract<ActionSlot, { type: 'present' }>, path: string) {
    require('bindings');
    cameraRefs.push({ id: sourceId, path: sourcePath, records: false });
    cameraPresentations.push({ source: sourceId, modal: intent.modalId, path: `${path}/modalId` });
    action(intent, path);
  }
  /** `single` makes `items` hold the one node whose own pointer is `path` (a library entry's `node`), not a list at `path`. */
  function components(items: CompositionNode[], path: string, depth = 1, grid = false, single = false) {
    if (depth === 1 && onPage && !inBody) surfaceComponents = items;
    if (depth === 1) {
      const roots = items.map(view);
      if (roots.filter(item => item.type === 'local-tabs' && item.props.scopeProviderId).length > 1) add('invalid_combination', path);
      const pinnedTabs = roots.filter(item => item.type === 'local-tabs' && item.props.pinned).length;
      if (pinnedTabs > 1 || (pinnedTabs > 0 && roots.some(item => item.type === 'pinned-actions' || item.type === 'form'))) add('invalid_combination', path);
      const formIndexes = roots.flatMap((item, index) => item.type === 'form' ? [index] : []);
      if (formIndexes.length > 1) {
        const flowForms = formIndexes.filter(index => roots[index].type === 'form' && roots[index].props.flow !== undefined);
        add('invalid_combination', flowForms.length ? `${path}/${formIndexes[1]}` : path);
      }
      if (roots.filter(item => item.type === 'pinned-actions').length > 1) add('invalid_combination', path);
    }
    items.forEach((item, index) => {
      const p = single ? path : `${path}/${index}`;
      if (++nodes > 4096 || depth > 12) add('limit_exceeded', p);
      register('node', item.id, `${p}/id`);
      visibility(item as Visibility, p);
      if (!grid && item.layout.span !== undefined && item.layout.span !== 1) add('invalid_combination', `${p}/layout/span`);
      // Which side of the hinge a section sits on while the Duo is partly folded (`sh.fold-sides@1`): a page's top-level components say it, nothing nested does, and a saved component's body does not (the place says it).
      if ((item.layout as { foldSide?: FoldSide }).foldSide !== undefined) {
        require('fold-sides');
        if (depth !== 1 || !onPage || inBody) add('invalid_combination', `${p}/layout/foldSide`);
      }
      if (depth > 1 && ['form', 'pinned-actions'].includes(item.type)) add('invalid_combination', `${p}/type`);
      // A badge on a kind that could not carry one (`sh.badge-nodes@1`): the capability is needed whenever the field is present.
      if (badgeNodeKinds.includes(item.type) && 'badge' in item && item.badge) badge(item.badge, `${p}/badge`, true);
      switch (item.type) {
        case 'schedule-editor':
          capabilities.add(SCHEDULE_EDITOR_CAPABILITY);
          issues.push(...checkScheduleEditor(item.props, p).issues);
          if (scheduleUsesModes(item.props)) capabilities.add(SCHEDULE_MODES_CAPABILITY);
          if (item.props.json) {
            checkStructuredRead(item.props.json.value, `${p}/props/json/value`, sources, issues, (id, path) => { collected.source(id, path); });
            const save = item.props.json.saveAction;
            const uses = (value: unknown): boolean => value !== null && typeof value === 'object' && (Array.isArray(value) ? value.some(uses) : (value as { type?: string }).type === 'control' || Object.values(value).some(uses));
            if (!uses(save)) add('invalid_combination', `${p}/props/json/saveAction`);
            if (save.type === 'call-service') useCall(save, `${p}/props/json/saveAction`, true);
            else {
              for (const [key, operand] of Object.entries(save.params)) absorb(checkOperand(operand, `${p}/props/json/saveAction/params/${key}`, true, false, repeatScope, accountingObserver));
              if (save.body) absorb(checkOperand(save.body, `${p}/props/json/saveAction/body`, true, false, repeatScope, accountingObserver));
              capabilities.add(HTTP_REQUEST_CAPABILITY);
            }
          }
          const blocker = scheduleAutoEnableBlocker(item.props);
          if (blocker) collected.entity(blocker, `${p}/props/${item.props.autoEnableBlockedByEntityId ? 'autoEnableBlockedByEntityId' : scheduleLegacyBlockerKey}`);
          for (const key of ['scheduleEntityId', 'enabledEntityId'] as const) {
            if (item.props[key]) collected.entity(item.props[key], `${p}/props/${key}`);
          }
          break;
        case 'avatar': {
          require('avatar');
          if (item.props.person.type === 'person' && !/^person\.[a-z0-9_]+$/.test(item.props.person.entityId)) add('invalid_value', `${p}/props/person/entityId`);
          if (item.props.fill?.type === 'solid-rgb' && !initialsReadable(item.props.fill)) add('invalid_value', `${p}/props/fill`);
          if (item.action) {
            if (!item.title.trim()) add('missing_required', `${p}/title`);
            action(item.action, `${p}/action`);
          }
          break;
        }
        case 'component-ref': {
          require('component-ref');
          if (inBody) { add('invalid_combination', `${p}/type`); break; }
          const entry = library.get(item.componentId);
          if (!entry) { add('invalid_reference', `${p}/componentId`); break; }
          if (entry.bindings?.some(binding => binding.field.split('/').at(-1) === 'follow' && item.values && Object.hasOwn(item.values, binding.param))) capabilities.add(CONTINUOUS_FOLLOW_CAPABILITY);
          if (placementRefused(entry.node, depth, grid)) add('invalid_combination', `${p}/componentId`);
          // Each use adds the whole body to the total and its height to the depth, as if the body's nodes sat here.
          const before = nodes;
          nodes += bodyCount(entry.node) - 1;
          if ((before <= 4096 && nodes > 4096) || (depth <= 12 && depth + bodyHeight(entry.node) - 1 > 12)) add('limit_exceeded', p);
          checkArgs(item, entry, p);
          break;
        }
        case 'info-box':
          require('info-box'); binding(item.props.message, 'string', `${p}/props/message`); break;
        case 'remote-image':
          for (const [key, operand] of Object.entries(item.props.image.params)) useOperand(operand, `${p}/props/image/params/${key}`);
          if (item.a11y.element === 'image') binding(item.a11y.label, 'string', `${p}/a11y/label`);
          if (item.action) action(item.action, `${p}/action`);
          break;
        case 'inline-alert':
          require('bindings'); require('climate-source'); require('symbols');
          capabilities.add(CLIMATE_AWAY_CAPABILITY);
          climateRefs.push({ props: { ...item.props, kind: 'notice', sourceId: item.binding.sourceId, icon: item.icon.name },
            path: `${p}/props`, sourceAt: `${p}/binding/sourceId` });
          break;
        case 'status-pill':
          require('status-pill');
          binding(item.props.value, 'string', `${p}/props/value`);
          binding(item.props.detail, 'string', `${p}/props/detail`);
          if (typeof item.props.tone === 'object') ruleSlot(item.props.tone, `${p}/props/tone`);
          break;
        case 'paged-row':
          require('paged-row'); components(item.children, `${p}/children`, depth + 1); forbidRules(item.children, `${p}/children`); break;
        case 'section':
          require('section');
          if (item.props.presentationProviderId) require('presentation-providers');
          if (item.props.style === 'module-list') item.children.map(view).forEach((child, index) => {
            if (child.type === 'settings-link') require('module-settings-rows');
            const settingsRow = child.type === 'settings-control' && [
              'household-recovery', 'presence-choice', 'vacation-check', 'vacation-confirm', 'solo-confirm', 'away-restore',
              'background-blur', 'reset-background-blur', 'app-badge', 'app-icon-choice', 'app-version', 'profile-person',
              'sign-out', 'ha-value', 'ha-web', 'performance-recording',
            ].includes(child.props.kind);
            if (settingsRow) require('module-settings-rows');
            if (!settingsRow && child.type !== 'row' && child.type !== 'local-control' && child.type !== 'settings-link' && child.type !== 'schedule-editor'
                && !(child.type === 'climate-control' && ['toggle', 'explicit-switch', 'status', 'link'].includes(child.props.kind))
                && !(child.type === 'bound-control' && !isClimateMenusControlNode(child) && (isClimateToggleControlNode(child)
                  || (child.props.kind !== 'button' && (child.props.surface ?? 'row') === 'row'))))
              add('invalid_combination', typeAt(item.children[index], `${p}/children/${index}`));
          });
          if (item.props.style === 'module-list') forbidRules(item.children, `${p}/children`);
          components(item.children, `${p}/children`, depth + 1); break;
        case 'row':
          require('rows');
          binding(item.props.primary, 'string', `${p}/props/primary`);
          binding(item.props.secondary, 'string', `${p}/props/secondary`);
          binding(item.props.value, 'string', `${p}/props/value`);
          if (item.props.accessory === 'disclosure' && !item.action) add('invalid_combination', `${p}/props/accessory`);
          if (item.action) {
            // A domain action stays off a row, whether it stands alone or in a rule.
            for (const plain of plainActions(item.action, `${p}/action`)) if (plain.action.type === 'domain') add('invalid_combination', `${plain.path}/type`);
            action(item.action, `${p}/action`);
          }
          if (item.enabledWhen && !item.action) add('invalid_combination', `${p}/enabledWhen`);
          enabled(item.enabledWhen, p);
          break;
        case 'local-tabs': {
          require('local-tabs'); require('local-state');
          if (item.props.scopeProviderId) {
            require('presentation-providers');
            if (depth !== 1) add('invalid_combination', `${p}/props/scopeProviderId`);
          }
          if (((item.props.showsSelector === false || item.props.retainsAutomaticSelection) && !item.props.scopeProviderId) ||
              (item.props.pinned && item.props.showsSelector === false)) add('invalid_combination', `${p}/props`);
          if (item.props.pinned) {
            require('pinned-tabs');
            if (depth !== 1) add('invalid_combination', `${p}/props/pinned`);
            if (item.tabs.some(tab => !tab.icon) && !item.props.tabBar) add('invalid_combination', `${p}/tabs`);
          }
          const field = localFields.get(item.props.stateId);
          if (!field) add('invalid_reference', `${p}/props/stateId`);
          else if (field.type !== 'choice') add('binding_type', `${p}/props/stateId`);
          else if (field.options.map(option => option.id).join('\0') !== item.tabs.map(tab => tab.id).join('\0') ||
                   field.options.map(option => option.label).join('\0') !== item.tabs.map(tab => tab.label).join('\0'))
            add('invalid_combination', `${p}/props/stateId`);
          if (new Set(item.tabs.map(tab => tab.id)).size !== item.tabs.length) add('duplicate_id', `${p}/tabs`);
          if (item.props.fallbackTabId !== undefined) {
            require('tab-fallback');
            if (!item.tabs.some(tab => tab.id === item.props.fallbackTabId)) add('invalid_reference', `${p}/props/fallbackTabId`);
          }
          if (item.props.automatic) {
            require('selected-when');
            item.props.automatic.forEach((rule, index) => {
              if (!item.tabs.some(tab => tab.id === rule.tabId)) add('invalid_reference', `${p}/props/automatic/${index}/tabId`);
              usePredicate(rule.selectedWhen, `${p}/props/automatic/${index}/selectedWhen`);
            });
            if (item.props.scopeProviderId) add('invalid_combination', `${p}/props/automatic`);
          }
          tabParts(item, p, depth);
          break;
        }
        case 'overlay': overlay(item, p, depth); break;
        case 'local-control': {
          require('local-controls'); require('local-state');
          const field = localFields.get(item.props.stateId);
          const expected = { toggle: 'boolean', stepper: 'number', choice: 'choice', 'text-field': 'string', 'segmented-choice': 'choice' }[item.props.kind];
          if (!field) add('invalid_reference', `${p}/props/stateId`);
          else if (field.type !== expected) add('binding_type', `${p}/props/stateId`);
          else if (field.type === 'number' && [field.minimum, field.maximum, field.step].some(value => !Number.isInteger(value)))
            add('invalid_combination', `${p}/props/stateId`);
          else if (field.type === 'choice' && item.props.kind === 'segmented-choice' && field.options.length > 4)
            add('invalid_combination', `${p}/props/stateId`);
          else if (field.type === 'choice' && item.props.kind !== 'segmented-choice' && field.options.some(option => option.symbol !== undefined || option.hint !== undefined))
            add('invalid_combination', `${p}/props/stateId`);
          break;
        }
        case 'bound-control': {
          require('bound-control');
          if (isClimateToggleControlNode(item)) {
            require('bindings'); require('climate-source'); require('symbols');
            capabilities.add(CLIMATE_TOGGLE_CAPABILITY);
            climateRefs.push({ props: { ...item.props, sourceId: item.binding.sourceId, icon: item.icon.name },
              path: `${p}/props`, sourceAt: `${p}/binding/sourceId` });
            break;
          }
          if (isClimateMenusControlNode(item)) {
            require('bindings'); require('climate-source'); require('symbols');
            capabilities.add(CLIMATE_MENUS_CAPABILITY);
            const { menus, ...copy } = item.props;
            climateRefs.push({ props: { ...copy, kind: 'hub', hub: menus, sourceId: item.binding.sourceId, icon: item.icon.name },
              path: `${p}/props`, sourceAt: `${p}/binding/sourceId`, menusAt: `${p}/props/menus` });
            break;
          }
          const props = item.props, kind = props.kind;
          if (['color-picker', 'text-submit', 'time-picker', 'date-picker'].includes(kind) || props.holdRepeat || props.ticks || props.range && [props.range.min, props.range.max, props.range.step].some(value => !Number.isInteger(value))) capabilities.add(BOUND_INPUT_CAPABILITY);
          if (['color-picker', 'time-picker', 'date-picker'].includes(kind) && props.commit !== undefined) {
            if (typeof props.commit !== 'object' || props.commit.mode !== 'settle') add('invalid_combination', `${p}/props/commit`);
            else capabilities.add(CONTINUOUS_COMMIT_CAPABILITY);
          }
          if (['color-picker', 'time-picker', 'date-picker'].includes(kind) && (item.onDragChange || item.onRelease)) add('invalid_combination', `${p}/${item.onDragChange ? 'onDragChange' : 'onRelease'}`);
          if (props.holdRepeat && (item.action?.confirmation?.type === 'additional' || ['lock', 'alarm_control_panel', 'cover', 'valve', 'homeassistant'].includes(item.action?.domain ?? ''))) add('invalid_combination', `${p}/props/holdRepeat`);
          if (props.ticks && props.range) {
            if (!onGrid(props.range, props.range.min + props.ticks.interval) || (props.range.max - props.range.min) / props.ticks.interval + 1 > 41) add('invalid_value', `${p}/props/ticks/interval`);
            props.ticks.labels?.forEach((label, index) => { if (!onGrid(props.range!, label.value)) add('invalid_value', `${p}/props/ticks/labels/${index}/value`); });
            if (props.ticks.labels && new Set(props.ticks.labels.map(label => label.value)).size !== props.ticks.labels.length) add('duplicate_id', `${p}/props/ticks/labels`);
          }
          if (props.color) {
            if (new Set(props.color.channels.map(channel => channel.mode)).size !== props.color.channels.length || props.color.channels.filter(channel => channel.mode !== 'kelvin').length > 1) add('duplicate_id', `${p}/props/color/channels`);
            for (const [index, channel] of props.color.channels.entries()) {
              const base = `${p}/props/color/channels/${index}`;
              if (channel.mode === 'kelvin') {
                if (channel.range.min >= channel.range.max || (channel.range.max - channel.range.min) % channel.range.step !== 0) add('invalid_value', `${base}/range`);
                useOperand(channel.value, `${base}/value`);
              } else checkStructuredRead(channel.value, `${base}/value`, sources, issues, (id, path) => { collected.source(id, path); });
              useCall(channel.action, `${base}/action`, true);
              const used = (value: unknown): boolean => value !== null && typeof value === 'object' && (Array.isArray(value) ? value.some(used) : (value as { type?: string }).type === 'control' || Object.values(value).some(used));
              if (!used(channel.action) || channel.action.confirmation?.type === 'additional') add('invalid_combination', `${base}/action`);
            }
            props.color.presets?.forEach((preset, index) => {
              const channel = props.color!.channels.find(channel => channel.mode === preset.mode);
              const valid = preset.mode === 'rgb' ? Array.isArray(preset.value) && preset.value.length === 3 && preset.value.every(value => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255)
                : preset.mode === 'hs' ? Array.isArray(preset.value) && preset.value.length === 2 && typeof preset.value[0] === 'number' && preset.value[0] >= 0 && preset.value[0] < 360 && typeof preset.value[1] === 'number' && preset.value[1] >= 0 && preset.value[1] <= 100
                : channel?.mode === 'kelvin' && typeof preset.value === 'number' && Number.isInteger(preset.value) && preset.value >= channel.range.min && preset.value <= channel.range.max && (preset.value - channel.range.min) % channel.range.step === 0;
              if (!channel) add('invalid_reference', `${p}/props/color/presets/${index}/mode`);
              if (!valid) add('invalid_value', `${p}/props/color/presets/${index}/value`);
            });
            if (props.color.presets && new Set(props.color.presets.map(preset => preset.id)).size !== props.color.presets.length) add('duplicate_id', `${p}/props/color/presets`);
            if (props.color.activeMode) useOperand(props.color.activeMode, `${p}/props/color/activeMode`);
          }
          if (props.limits) for (const key of ['min', 'max'] as const) if (props.limits[key]) useOperand(props.limits[key]!, `${p}/props/limits/${key}`);
          if (props.surface !== undefined && kind !== 'toggle') add('invalid_combination', `${p}/props/surface`);
          const allowed = boundControlProps[kind];
          const actionKeys = boundControlActions[kind];
          for (const key of kindDependentProps)
            if (props[key] !== undefined && !allowed.includes(key)) add('invalid_combination', `${p}/props/${key}`);
          for (const key of kindDependentActions)
            if (item[key] !== undefined && !actionKeys.includes(key)) add('invalid_combination', `${p}/${key}`);
          for (const key of boundControlRequiredActions[kind]) if (item[key as 'action'] === undefined) add('missing_required', `${p}/${key}`);
          for (const key of boundControlRequiredProps[kind]) if (props[key as 'isOn'] === undefined) add('missing_required', `${p}/props/${key}`);
          if (kind === 'slider') {
            if (props.range !== undefined || props.format !== undefined) capabilities.add(CONTINUOUS_COMMIT_CAPABILITY);
            const range = props.range ?? { min: 0, max: 100, step: 5 };
            continuousPolicy(props.commit, `${p}/props/commit`, range, 'slider');
            continuousAction(item.onDragChange, `${p}/onDragChange`, true, props.commit, range, 'slider');
            continuousAction(item.onRelease, `${p}/onRelease`, false, props.commit, range, 'slider');
            if (props.commit !== undefined && props.commit !== 'release' && item.action?.confirmation?.type === 'additional') add('invalid_combination', `${p}/action/confirmation`);
          }
          for (const key of ['onAction', 'offAction', 'action'] as const) {
            const call = item[key];
            if (call) {
              useCall(call, `${p}/${key}`, kind !== 'button');
              if (['text-submit', 'time-picker', 'date-picker'].includes(kind)) {
                const uses = (value: unknown): boolean => value !== null && typeof value === 'object' && (Array.isArray(value) ? value.some(uses) : (value as { type?: string }).type === 'control' || Object.values(value).some(uses));
                if (!uses(call)) add('invalid_combination', `${p}/${key}`);
              }
            }
          }
          enabled(item.enabledWhen, p);
          if (props.isOn) usePredicate(props.isOn, `${p}/props/isOn`);
          if (props.value) useOperand(props.value, `${p}/props/value`);
          if (props.range && !isValidSteppedRange(props.range))
            add('invalid_value', `${p}/props/range`);
          if (props.format !== undefined && !props.format.includes('{value}')) add('invalid_value', `${p}/props/format`);
          boundRow(item, p);
          if (props.options) {
            if (props.options.length < 2) add('limit_exceeded', `${p}/props/options`);
            props.options.forEach((option, index) => {
              require('selected-when');
              usePredicate(option.selectedWhen, `${p}/props/options/${index}/selectedWhen`);
              useCall(option.action, `${p}/props/options/${index}/action`, kind !== 'button');
            });
            if (new Set(props.options.map(option => option.id)).size !== props.options.length) add('duplicate_id', `${p}/props/options`);
          }
          break;
        }
        case 'primary-button':
          require('primary-button');
          for (const plain of plainActions(item.action, `${p}/action`)) if (plain.action.type === 'domain') add('invalid_combination', `${plain.path}/type`);
          action(item.action, `${p}/action`);
          enabled(item.enabledWhen, p); break;
        case 'row-collection': {
          require('row-collection');
          const parts = item.props;
          providerRefs.push({ id: parts.providerId, node: { type: 'row-collection', refreshable: parts.refreshable }, path: `${p}/props` });
          // The list's own parts, each needed only when present (`sh.list-parts@1`).
          if (parts.rowAction !== undefined || parts.refreshable !== undefined || parts.emptyMessage !== undefined) require('list-parts');
          if (parts.rowAction) {
            for (const plain of plainActions(parts.rowAction, `${p}/props/rowAction`)) if (plain.action.type === 'domain') add('invalid_combination', `${plain.path}/type`);
            action(parts.rowAction, `${p}/props/rowAction`);
          }
          if (parts.emptyMessage) binding(parts.emptyMessage, 'string', `${p}/props/emptyMessage`);
          break;
        }
        case 'collection':
          require('collection');
          providerRefs.push({ id: item.props.providerId, node: { type: 'collection', template: item.props.template }, path: `${p}/props` });
          if (item.props.listAppearance !== undefined) {
            capabilities.add(COLLECTION_LIST_APPEARANCE_CAPABILITY);
            if (item.props.template !== 'todo' && item.props.template !== 'inventory')
              add('invalid_combination', `${p}/props/listAppearance`);
          }
          if (item.selection) action(item.selection, `${p}/selection`);
          if (item.props.bedroomLinks) {
            require('bedroom-collection-links');
            if (item.props.template !== 'rows' || new Set(item.props.bedroomLinks.map(link => link.side)).size !== item.props.bedroomLinks.length)
              add('invalid_combination', `${p}/props/bedroomLinks`);
            item.props.bedroomLinks.forEach((link, index) => action(link.action, `${p}/props/bedroomLinks/${index}/action`));
          }
          break;
        case 'form': {
          require('form');
          if (isFlowFormProps(item.props)) {
            formFlowCapabilities(item.props.flow).forEach(capability => capabilities.add(capability));
            checkFormFlow(item.props.flow, `${p}/props/flow`, issues, {
              sourceIds: new Set(sources.keys()),
              sources,
              refreshSourceIds,
              providerReference: (id, path) => flowProviderRefs.push({ id, path }),
              sourceReference: (id, path) => { collected.source(id, path); },
              expression: facts => absorb(facts), accountingObserver,
            });
          } else {
            const fields = item.props.fields ?? [];
            if (fields.some(field => field.control === 'schedule-date-time')) require('schedule-date-fields');
            if (new Set(fields.map(field => field.key)).size !== fields.length)
              add('duplicate_id', `${p}/props/fields`);
            if (item.props.presentation) {
              capabilities.add(FORM_PRESENTATION_CAPABILITY);
              const presentation = item.props.presentation;
              if (presentation.initialFocus !== undefined) {
                const focused = fields.find(field => field.key === presentation.initialFocus);
                if (!focused || focused.control !== 'text') add('invalid_combination', `${p}/props/presentation/initialFocus`);
              }
              if (presentation.submitOnReturn && (presentation.initialFocus === undefined || item.props.selectionOnly))
                add('invalid_combination', `${p}/props/presentation/submitOnReturn`);
            }
          }
          if (item.success) {
            if (!['back', 'dismiss', 'dismiss-then-push'].includes(item.success.type)) add('invalid_combination', `${p}/success`);
            action(item.success, `${p}/success`);
          }
          break;
        }
        case 'recipe-part': require('recipe-part'); break;
        case 'pinned-actions':
          require('pinned-actions');
          (item.children ?? []).map(view).forEach((child, index) => {
            const settingsPrimary = child.type === 'settings-control' && [
              'vacation-confirm', 'solo-confirm', 'feedback-submit', 'feedback-stop', 'performance-action', 'location-action', 'ha-settings',
            ].includes(child.props.kind);
            if (child.type !== 'primary-button' && !settingsPrimary) add('invalid_combination', typeAt(item.children![index], `${p}/children/${index}`));
          });
          components(item.children ?? [], `${p}/children`, depth + 1);
          if (item.props.style === 'form') {
            require('pinned-form-actions');
            if (item.props.items.length + (item.children?.length ?? 0) > 2 ||
                item.props.items.filter(value => value.prominent).length + (item.children?.length ?? 0) !== 1 ||
                item.props.searchProviderId || item.props.items.some(value => value.role)) add('invalid_combination', `${p}/props`);
          } else {
            if (item.children?.length || item.props.items.some(value => value.stateProviderId)) add('invalid_combination', `${p}/props`);
            item.props.items.forEach((value, index) => {
              if (value.action.type === 'domain' || value.action.type === 'set-local' || value.action.type === 'call-service' || value.action.type === 'sequence') add('invalid_combination', `${p}/props/items/${index}/action/type`);
            });
          }
          if (new Set(item.props.items.map(value => value.id)).size !== item.props.items.length)
            add('duplicate_id', `${p}/props/items`);
          if (!item.props.items.length && !item.children?.length && !item.props.searchProviderId) add('invalid_combination', `${p}/props`);
          if (item.props.items.some(value => value.role) && !item.props.searchProviderId) {
            if (item.props.style !== 'form' && item.props.items.every(value => value.role === 'create'))
              require('pinned-create-actions');
            else add('invalid_combination', `${p}/props`);
          }
          item.props.items.forEach((value, index) => action(value.action, `${p}/props/items/${index}/action`));
          break;
        case 'status-rail':
          require('status-rail');
          item.children.forEach((original, i) => {
            const child = view(original);
            if (child.type !== 'status-chip' && child.type !== 'room-chip') add('invalid_combination', typeAt(original, `${p}/children/${i}`));
          });
          components(item.children, `${p}/children`, depth + 1, false); forbidRules(item.children, `${p}/children`); break;
        case 'status-chip':
          require('status-chip');
          statusFace(item.props.sourceId, `${p}/props/sourceId`, item.props, `${p}/props`, false);
          if (item.action) action(item.action, `${p}/action`);
          badge(item.badge, `${p}/badge`); break;
        case 'room-overview-tile':
          require('room-overview-tile');
          overviewTile(item.props.sourceId, `${p}/props/sourceId`, item.props, `${p}/props`, item.action, `${p}/action`, item.props.words, `${p}/props/words`);
          badge(item.badge, `${p}/badge`); break;
        case 'weather-panel':
          require('weather-panel'); require('home-weather'); require('bindings');
          homeRefs.push({ id: item.props.sourceId, model: 'home-weather@1', path: `${p}/props/sourceId` });
          if (new Set(item.props.modes).size !== item.props.modes.length) add('invalid_combination', `${p}/props/modes`);
          if (!item.props.modes.includes(item.props.initialMode)) add('invalid_combination', `${p}/props/initialMode`);
          if (new Set(item.props.highlights).size !== item.props.highlights.length) add('invalid_combination', `${p}/props/highlights`);
          if (item.action && item.props.panel !== 'summary') add('invalid_combination', `${p}/action`);
          if (item.action) action(item.action, `${p}/action`);
          break;
        case 'climate-control':
          require('bindings'); require('climate-source'); capabilities.add(climateCapability(item.props.kind));
          if (['link', 'room-tile'].includes(item.props.kind) !== Boolean(item.action)) add('invalid_combination', `${p}/action`);
          if (item.props.kind === 'room-tile') require('tiles');
          if (item.action) action(item.action, `${p}/action`);
          climateRefs.push({ props: item.props, path: `${p}/props` }); break;
        case 'room-section':
          require('room-section'); require('grid');
          roomVisibility(item.props.visibility, `${p}/props/visibility`);
          components(item.children, `${p}/children`, depth + 1, true); forbidRules(item.children, `${p}/children`); break;
        case 'room-card':
        case 'room-chip':
          require(item.type);
          if (item.type === 'room-card') require('tiles');
          roomFace(item.binding.sourceId, `${p}/binding/sourceId`, item.props, `${p}/props`, item.type === 'room-chip');
          break;
        case 'room-navigation-grid':
          require('room-navigation'); require('bindings'); require('tiles'); require('grid');
          roomRefs.push({ id: item.binding.sourceId, path: `${p}/binding/sourceId`, navigation: true }); break;
        case 'room-device-control':
          require(deviceControlModel(item.props.control).slice(0, -2)); require('bindings');
          if (item.props.modalId) {
            require('actions.navigation'); refs.push({ kind: 'modal', id: item.props.modalId, path: `${p}/props/modalId` });
          }
          validateDeviceControl(item, p, add); deviceRefs.push({ control: item, path: p }); break;
        case 'bedroom-control': {
          const props = item.props;
          if ('action' in props) action(props.action, `${p}/props/action`);
          if (props.control === 'bed-reading' && props.parameter === 'pump-status' && (!props.activeLabel || !props.inactiveLabel))
            add('invalid_combination', `${p}/props`);
          require(props.control); require('bindings');
          if ('showsExplanation' in props) require('wake-hold-explanation');
          if ('episode' in props) require('wake-episode');
          if ('showsHeading' in props) require('bedroom-field-headings');
          if (props.control === 'alarm-weekdays' && props.options.some(option => option.accessibilityLabel !== undefined))
            require('weekday-accessibility-labels');
          const wakeMessage = props.control === 'alarm-delete' && props.confirmation.messageFormat === 'wake-alarm';
          if (wakeMessage) {
            require('wake-alarm-confirmation');
            if (/[{}]/.test(props.confirmation.message.replaceAll('{time}', '').replaceAll('{schedule}', '')))
              add('invalid_combination', `${p}/props/confirmation/message`);
          }
          bedroomRefs.push({ id: props.sourceId, providers: wakeMessage ? ['wake-alarm-draft'] : bedroomProviders(props.control),
            path: `${p}/props/sourceId` });
          if ('options' in props) {
            const values = props.options.map(option => option.value);
            if (new Set(values).size !== values.length) add('invalid_combination', `${p}/props/options`);
            const all = props.control === 'alarm-weekdays' ? bedroomWeekdays : props.control === 'alarm-kind' ? ['weekly', 'once'] : undefined;
            if (all && all.some(value => !values.some(selected => selected === value))) add('invalid_combination', `${p}/props/options`);
          }
          if ('confirmation' in props && props.confirmation.confirmLabel === props.confirmation.cancelLabel)
            add('invalid_combination', `${p}/props/confirmation`);
          if ('scope' in props) {
            for (const problem of bedScopeProblems(props.scope)) add(problem.code, `${p}/props/scope${problem.at}`);
            if (props.scope.messageFormat === 'bed-scope') {
              require('bed-scope-context');
            }
          }
          break;
        }
        case 'custom-light-control':
        case 'sprinkler-control': {
          require(item.type === 'custom-light-control' ? 'custom-lights' : 'sprinkler-controller'); require('bindings');
          providerControls.push({ control: item, path: `${p}/props` });
          if (item.type === 'custom-light-control' && item.props.kind === 'brightness') words(item.props.words, wordKeysFor['custom-light-control'], `${p}/props/words`);
          if ('action' in item.props && item.props.action) {
            action(item.props.action, `${p}/props/action`);
            if (!['push', 'present', 'select-tab', 'dismiss-then-push'].includes(item.props.action.type))
              add('invalid_combination', `${p}/props/action`);
          }
          break;
        }
        case 'remote-control':
          require('bindings'); require('media-remote'); require(`remote-${item.props.kind}`);
          remoteRefs.push({ id: item.binding.sourceId, path: `${p}/binding/sourceId` });
          remoteControlIssues(item.props).forEach(path => add('invalid_combination', `${p}/props${path}`));
          if (item.props.kind === 'card') action(item.props.action, `${p}/props/action`);
          break;
        case 'vacuum-control': {
          require('vacuum'); require('bindings');
          const primitive = item.props.primitive;
          vacuumPrimitiveCapabilities(primitive).forEach(require);
          if (primitive.kind === 'target' || primitive.kind === 'report' || primitive.kind === 'card') action(primitive.destination, `${p}/props/primitive/destination`);
          if (primitive.kind === 'area-editor') {
            action(primitive.onUse, `${p}/props/primitive/onUse`); action(primitive.onDiscard, `${p}/props/primitive/onDiscard`);
          }
          if (primitive.kind === 'map') primitive.controls?.forEach((group, gi) => group.buttons.forEach((button, bi) => {
            const at = `${p}/props/primitive/controls/${gi}/buttons/${bi}`;
            // A symbol by rule or entity and a label by rule or expression follow the tile buttons' rules (`sh.tile-disc-rules@1`).
            ruleSlot(button.icon, `${at}/icon`);
            if (button.icon.type !== 'sf-symbol' || typeof button.label !== 'string') require('tile-disc-rules');
            if (typeof button.label !== 'string') binding(button.label, 'string', `${at}/label`);
            if (button.action.type !== 'map' && button.action.type !== 'source-command') action(button.action, `${at}/action`);
            visibility(button, at);
            enabled(button.enabledWhen, at);
          }));
          if (primitive.kind === 'card' && new Set(primitive.commands).size !== primitive.commands.length)
            add('invalid_combination', `${p}/props/primitive/commands`);
          if (primitive.kind === 'settings' && new Set(primitive.rows.map(row => row.role)).size !== primitive.rows.length)
            add('invalid_combination', `${p}/props/primitive/rows`);
          vacuumRefs.push({ control: item, path: `${p}/props` });
          break;
        }
        case 'camera-tile':
          require('camera-tile');
          cameraTile(item.props.sourceId, `${p}/props/sourceId`, item.action, `${p}/action`); break;
        case 'camera-video':
        case 'camera-controls':
        case 'camera-viewer':
        case 'video': {
          require('bindings');
          if (item.type === 'video') require('video-camera-source');
          if (item.type === 'camera-viewer') require('camera-viewer');
          if (item.type !== 'camera-controls') require('camera-video');
          const controls = 'controls' in item.props ? item.props.controls : undefined;
          if (controls) require('camera-controls');
          const seen = new Set<string>();
          controls?.forEach((control, index) => {
            if (seen.has(control.intent)) add('invalid_combination', `${p}/props/controls/${index}/intent`);
            seen.add(control.intent);
          });
          cameraRefs.push({ id: item.type === 'video' ? item.binding.sourceId : item.props.sourceId,
            path: `${p}/${item.type === 'video' ? 'binding' : 'props'}/sourceId`, records: seen.has('record') });
          break;
        }
        case 'notification-permission-banner': require('bootstrap-notifications'); break;
        case 'bootstrap-message': require('bootstrap-message'); break;
        case 'text': {
          require('text');
          const look = item.props;
          if (['subheadline', 'footnote'].includes(look.style)) require('supporting-text-styles');
          if (look.style === 'section-title') require('section-title');
          if (!baseTextStyles.includes(look.style) || look.font || look.ink || look.lines !== undefined || look.align || look.overflow) require('text-style');
          if (look.font?.scale?.maxPoints !== undefined && look.font.scale.maxPoints < look.font.scale.points) add('invalid_value', `${p}/props/font/scale/maxPoints`);
          inkSlot(look.ink, `${p}/props/ink`);
          // A ticker slides one line.
          if (look.overflow === 'ticker-wrap') require('text-ticker-wrap');
          if ((look.overflow === 'ticker' || look.overflow === 'ticker-wrap') && look.lines !== 1) add('invalid_combination', `${p}/props/overflow`);
          binding(item.props.value, 'string', `${p}/props/value`);
          break;
        }
        case 'dial': dial(item, p); break;
        case 'arc-track': arcTrack(item, p); break;
        case 'dial-control': dialControl(item, p); break;
        case 'stack': stack(item, p, depth); break;
        case 'repeat': repeat(item, p, depth); break;
        case 'shape': require('stack'); require('text-style'); inkSlot(item.props.fill, `${p}/props/fill`); break;
        case 'symbol': {
          require('symbol-part'); require('text-style');
          ruleSlot(item.props.name, `${p}/props/name`);
          const { size, rotate, tint, rendering } = item.props;
          if (size.maxScale !== undefined && size.relativeTo === undefined) add('invalid_combination', `${p}/props/size/maxScale`);
          inkSlot(tint, `${p}/props/tint`);
          if (item.props.disc) { require('symbol-disc'); inkSlot(item.props.disc.fill, `${p}/props/disc/fill`); }
          // A multicolor symbol draws its own colors: a tint is for a monochrome one.
          if (tint !== undefined && rendering === 'multicolor') add('invalid_combination', `${p}/props/tint`);
          if (rotate) {
            useOperand(rotate, `${p}/props/rotate`);
            const kind = operandKind(rotate);
            if (kind !== undefined && kind !== 'number') add('binding_type', `${p}/props/rotate`);
          }
          if (item.a11y.element === 'image') binding(item.a11y.label, 'string', `${p}/a11y/label`);
          break;
        }
        case 'chart': chart(item, p); break;
        case 'linear-gauge': linearGauge(item, p); break;
        case 'settings-control':
          require('settings-controls'); require('bindings');
          settingsRefs.push({ id: item.props.sourceId, kind: item.props.kind, path: `${p}/props/sourceId` });
          if (settingsDestination(item.props.kind) !== Boolean(item.props.destination)) add('invalid_combination', `${p}/props/destination`);
          if (settingsItem(item.props.kind) === (item.props.item.length === 0)) add('invalid_combination', `${p}/props/item`);
          if (settingsFixedItems[item.props.kind] && !settingsFixedItems[item.props.kind]!.includes(item.props.item)) add('invalid_combination', `${p}/props/item`);
          if (item.props.destination) action(item.props.destination, `${p}/props/destination`);
          break;
        case 'settings-link':
          require('settings-link');
          if (grid) add('invalid_combination', p);
          // A push row always wears its chevron; a presented modal may; tab selection never does.
          if (item.props.showsChevron !== (item.action.type === 'push') && item.action.type !== 'present') add('invalid_combination', `${p}/props/showsChevron`);
          action(item.action, `${p}/action`); break;
        case 'account-header':
          require('profile-account'); require('bindings');
          if (grid) add('invalid_combination', `${p}/type`);
          profileRefs.push({ id: item.binding.sourceId, path: `${p}/binding/sourceId` });
          break;
        case 'tile-grid':
          require('grid');
          if (item.binding) {
            require('grid-navigation-items'); require('grid-dynamic-type');
            require('room-navigation'); require('bindings'); require('tiles');
            roomRefs.push({ id: item.binding.sourceId, path: `${p}/binding/sourceId`, navigation: true });
            if (item.props.minimum !== 'tile-dynamic-type@1') add('invalid_combination', `${p}/props/minimum`);
            for (const key of ['groups', 'minimumColumns'] as const) {
              if (item.props[key] !== undefined) add('invalid_combination', `${p}/props/${key}`);
            }
            if (item.children.length) add('invalid_combination', `${p}/children`);
            break;
          }
          if (item.props.minimum === 'section-wide@1') {
            require('section-grid');
            if (item.props.maxColumns > 2) add('invalid_combination', `${p}/props/maxColumns`);
          }
          if (item.props.minimum === 'tile-dynamic-type@1') require('grid-dynamic-type');
          if (item.props.minimumColumns !== undefined) {
            require('grid-min-columns');
            if (item.props.minimumColumns > item.props.maxColumns) add('invalid_value', `${p}/props/minimumColumns`);
          }
          if (item.props.groups) {
            // Group by state (`sh.grid-state-groups@1`): the shape holds one to three groups; here a state is in exactly one group and an id is not reused.
            require('grid-state-groups');
            for (const problem of groupProblems(item.props.groups)) add(problem.code, `${p}/props/groups${problem.at}`);
          }
          components(item.children, `${p}/children`, depth + 1, true); break;
        case 'navigation-tile':
          require('tiles');
          if (item.props.titleProviderId || !['neutral', 'lights'].includes(item.props.family)) require('collection-navigation');
          roomVisibility(item.props.roomVisibility, `${p}/props/roomVisibility`);
          if (item.props.presentation || item.props.selected === 'none') require('tile-presentation');
          if (item.props.presentation && item.props.presentation.fill.type !== 'standard' && item.props.family !== 'neutral')
            add('invalid_combination', `${p}/props/family`);
          if (item.props.presentation) ruleSlot(item.props.presentation.fill, `${p}/props/presentation/fill`);
          binding(item.props.subtitle, 'string', `${p}/props/subtitle`); action(item.action, `${p}/action`);
          badge(item.badge, `${p}/badge`); break;
        case 'state-tile':
          require('tiles');
          for (const key of ['offFill', 'disabledFill'] as const) if (item[key] !== undefined) { require('tile-ground'); ruleSlot(item[key], `${p}/${key}`); }
          if (item.binding.projection === CAMERA_PREVIEW_PROJECTION && item.binding.sourceId && item.action?.type === 'present') {
            require('camera-tile-face');
            cameraTile(item.binding.sourceId, `${p}/binding/sourceId`, item.action, `${p}/action`);
            break;
          }
          if (item.binding.projection === 'room-state@1' && item.binding.sourceId && item.props.roomFace) {
            require('room-tile-face');
            roomFace(item.binding.sourceId, `${p}/binding/sourceId`, item.props.roomFace, `${p}/props/roomFace`, false);
            badge(item.badge, `${p}/badge`);
            break;
          }
          if (item.binding.projection === 'status-overview@1' && item.binding.sourceId && item.props.overviewFace) {
            require('overview-tile-face');
            const face = item.props.overviewFace;
            overviewTile(item.binding.sourceId, `${p}/binding/sourceId`, face, `${p}/props/overviewFace`,
              face.action, `${p}/props/overviewFace/action`, item.props.words, `${p}/props/words`);
            badge(item.badge, `${p}/badge`);
            break;
          }
          if (isStateTileFaceBinding(item.binding)) {
            const wake = isStateTileWakeFaceBinding(item.binding);
            require(wake ? 'wake-tile-face' : 'bedside-tile-face');
            bedroomRefs.push({ id: item.binding.sourceId, providers: [wake ? 'wake-light' : 'bed-side'], path: `${p}/binding/sourceId` });
          } else {
            require('state-style');
            issues.push(...checkStateTileBinding(item.binding, document.stateStyles, `${p}/binding`));
          }
          if (item.props.glyphPlacement !== undefined) capabilities.add(TILE_LAYOUT_OPTIONS_CAPABILITY);
          enabled(item.enabledWhen, p); badge(item.badge, `${p}/badge`);
          tileParts(item, p);
          if (item.glyphTint !== undefined || item.discGlyphTint !== undefined || item.cellFit !== undefined) require('tile-ink');
          for (const face of ['activeWhen', 'filledWhen', 'errorWhen'] as const) {
            const rule = item[face];
            if (rule) { require('tile-look'); usePredicate(rule, `${p}/${face}`); }
          }
          break;
        case 'action-tile':
          require('tiles'); require('bindings');
          if (item.binding.projection === APP_LAUNCH_PROJECTION) {
            require('app-launch-tile'); require('media-remote');
            remoteRefs.push({ id: item.binding.sourceId, path: `${p}/binding/sourceId` });
            break;
          }
          require('power-toggle');
          if (item.props.powerLabels) require('power-labels');
          powerRefs.push({ id: item.binding.sourceId, path: `${p}/binding/sourceId`, code: 'binding_type', bedSideDisc: false });
          if (!item.action) { add('missing_required', `${p}/action`); break; }
          if (item.binding.sourceId !== item.action.sourceId) add('invalid_combination', `${p}/action/sourceId`);
          action(item.action, `${p}/action`); break;
      }
    });
  }
  // Each entry's body is walked once, at its library pointer, whether or not anything uses it: its ids, bindings, actions and rules are checked here, not per use.
  document.componentLibrary?.forEach((entry, index) => {
    const at = `/document/componentLibrary/${index}`, before = nodes;
    nodes = 0; inBody = true; surfaceKind = 'library';
    components([checkedBody(entry)], `${at}/node`, 1, false, true);
    inBody = false; surfaceKind = 'page'; nodes = before;
    checkParams(entry, at);
  });
  const expanded = expandDocument(document);
  function followLibrary(entry: ComponentEntry, at: string) {
    const visit = (node: CompositionNode, path: string) => {
      const follow = followOf(node);
      if (follow) add('invalid_combination', `${path}/${follow.at}`);
      for (const list of childLists(node)) list.nodes.forEach((child, index) => visit(child, `${path}/${list.path.map(part => `/${part}`).join('')}/${index}`));
    };
    visit(entry.node, `${at}/node`);
  }
  document.componentLibrary?.forEach((entry, index) => followLibrary(entry, `/document/componentLibrary/${index}`));
  function followSurface(authored: CompositionNode[], at: string) {
    const records: { node: CompositionNode; path: string; ref: boolean; repeat: boolean }[] = [];
    const visit = (node: CompositionNode, path: string, ref: boolean, repeat: boolean) => {
      if (node.type === 'component-ref') {
        const entry = library.get(node.componentId);
        if (entry) visit(expandRef(node, entry), path, true, repeat);
        return;
      }
      records.push({ node, path, ref, repeat });
      for (const list of childLists(node)) list.nodes.forEach((child, index) => visit(child, `${path}${list.path.map(part => `/${part}`).join('')}/${index}`, ref, repeat || node.type === 'repeat'));
    };
    authored.forEach((node, index) => visit(node, `${at}/${index}`, false, false));
    const catalog = new Map(records.map(record => [record.node.id, record]));
    const targeted = new Set<string>();
    for (const record of records) {
      const follow = followOf(record.node);
      if (!follow) continue;
      const base = `${record.path}/${follow.at}`, policy = follow.policy;
      if (!record.ref && record.node.type === 'bound-control' && !eligibleFollow(record.node)) add('invalid_combination', base);
      if (!record.ref && record.repeat) add('invalid_combination', base);
      if (!record.ref && policy.display === 'own' && policy.mode !== 'none') add('invalid_combination', `${base}/display`);
      const seen = new Set<string>();
      policy.targets?.forEach((id, index) => {
        const at = `${base}/targets/${index}`, target = catalog.get(id);
        if (!record.ref) {
          if (id === record.node.id) add('invalid_combination', at);
          else if (!target) add('invalid_reference', at);
          else if (!eligibleFollow(target.node)) add('binding_type', at);
          else if (seen.has(id)) add('duplicate_id', at);
          else if (followOf(target.node)) add('invalid_combination', at);
          else if (targeted.has(id)) add('invalid_combination', at);
          else if (target.repeat) add('invalid_combination', at);
        }
        if (target && id !== record.node.id && eligibleFollow(target.node)) targeted.add(id);
        seen.add(id);
      });
    }
  }
  for (const [kind, surfaces] of [['page', document.pages], ['modal', document.modals], ['level', document.levels ?? []]] as const) {
    surfaces.forEach((surface, index) => followSurface(surface.components, `/document/${kind}s/${index}/components`));
  }
  if (document.levels !== undefined) require('sheet-levels');
  for (const [kind, surfaces] of [['page', document.pages], ['modal', document.modals], ['level', document.levels ?? []]] as const) {
    surfaces.forEach((surface, index) => {
      const p = `/document/${kind}s/${index}`;
      surfaceKind = kind;
      surfaceId = surface.id;
      register('surface', surface.id, `${p}/id`); register(kind, surface.id, `${p}/id`);
      if (surface.titleSourceId !== undefined) {
        require('surface-title-source');
        titleSourceRefs.push({ id: surface.titleSourceId, path: `${p}/titleSourceId` });
        const containsSource = (nodes: CompositionNode[]): boolean => nodes.some(node =>
          node.type === 'bedroom-control' && node.props.sourceId === surface.titleSourceId
          || containsSource(compositionChildren(node)));
        if (!containsSource((kind === 'page' ? expanded.pages : kind === 'modal' ? expanded.modals : expanded.levels!)[index].components)) add('invalid_combination', `${p}/titleSourceId`);
      }
      if (surface.toolbar.type === 'replace') chrome(surface.toolbar.groups, `${p}/toolbar/groups`);
      else if (kind !== 'page') add('invalid_combination', `${p}/toolbar`);
      if (kind === 'page') {
        const { foldSides } = (surface as CompositionDocument['pages'][number]).layout;
        if (foldSides !== undefined) require('fold-sides');
        // `span` is Across the Top: it has to come before the first section that takes a side. The expanded page holds each place's own words, so a saved component counts as what it is.
        for (const late of lateSpans(expanded.pages[index].components)) add('invalid_combination', `${p}/components/${late}/layout/foldSide`);
      }
      if (kind === 'page') pageChrome(surface as CompositionDocument['pages'][number], index);
      if (kind === 'modal') {
        const modal = surface as CompositionDocument['modals'][number];
        if (typeof modal.layout.ground === 'object') {
          require('surface-ground');
          const at = `${p}/layout/ground`;
          if (modal.presentation.appearance !== 'dark' || modal.presentation.adaptive === true || modal.presentation.fullScreen === true)
            add('invalid_combination', at);
          homeRefs.push({ id: modal.layout.ground.sourceId, model: 'home-weather@1', path: `${at}/sourceId` });
        }
      }
      onPage = kind === 'page';
      components(surface.components, `${p}/components`);
      onPage = false;
    });
  }
  const presentRead = (value: unknown, at: string, hosts: readonly string[]) => {
    if (Array.isArray(value)) { value.forEach((item,index) => presentRead(item,`${at}/${index}`,hosts)); return; }
    if (!value || typeof value !== 'object') return;
    const item = value as Record<string,unknown>;
    if (item.type === 'present-arg' && typeof item.name === 'string') {
      require('route-arguments');
      if (!hosts.length) { add('invalid_combination',at); return; }
      const declarations = hosts.map(id => document.modals.find(modal => modal.id === id)?.parameters?.[item.name as string]);
      if (declarations.some(parameter => !parameter)) { add('invalid_reference',`${at}/name`); return; }
      const first = declarations[0]!;
      if (declarations.some(parameter => JSON.stringify(parameterShape(parameter!)) !== JSON.stringify(parameterShape(first)))) { add('invalid_combination',at); return; }
      const path = Array.isArray(item.path) ? item.path : [];
      if (path.length) {
        const shape = shapeAt(parameterShape(first), path as string[]);
        if (!shape && parameterShape(first).kind !== 'any') add('invalid_reference',`${at}/path`);
      }
    }
    if (item.type === 'push' && typeof item.pageId === 'string') {
      const target = document.modals.find(modal => modal.id === item.pageId);
      if (target) for (const [name,parameter] of Object.entries(target.parameters ?? {})) if (!parameter.optional && parameter.default === undefined && !(item.arguments && typeof item.arguments === 'object' && Object.hasOwn(item.arguments,name))) add('missing_required',`${at}/arguments/${name}`);
    }
    if ((typeof item.modalId === 'string' && item.type !== 'present') || (item.type === 'route' && typeof item.modalId === 'string')) {
      const target = document.modals.find(modal => modal.id === item.modalId);
      if (target && Object.values(target.parameters ?? {}).some(parameter => !parameter.optional && parameter.default === undefined)) add('missing_required',`${at}/modalId`);
    }
    for (const [key,child] of Object.entries(item)) presentRead(child,`${at}/${key}`,hosts);
  };
  for (const [kind,surfaces] of [['pages',document.pages],['modals',document.modals],['levels',document.levels ?? []]] as const) surfaces.forEach((surface,index) => {
    const hosts = kind === 'modals' ? [surface.id] : kind === 'levels' ? document.modals.filter(modal => modalReaches(expanded,modal.id,surface.id)).map(modal => modal.id) : [];
    presentRead(surface,`/document/${kind}/${index}`,hosts);
  });
  type ScopeArgument = { at: string; path: string[]; expected?: Shape; entity?: boolean };
  const scoped = new Map<string, Map<string, ScopeArgument[]>>();
  const scopeEdges: { from: string; to: string }[] = [];
  const scan = (value: unknown, at: string, visit: (object: Record<string, unknown>, at: string) => void): void => {
    if (Array.isArray(value)) { value.forEach((item,index) => scan(item,`${at}/${index}`,visit)); return; }
    if (!value || typeof value !== 'object') return;
    const object = value as Record<string, unknown>; visit(object,at);
    for (const [key,child] of Object.entries(object)) scan(child,`${at}/${key}`,visit);
  };
  for (const [index,source] of expanded.dataSources.entries()) {
    if (source.kind !== 'ha-entity' && (source.kind !== 'model' || source.model !== 'pipeline@1')) continue;
    const names = new Map<string,ScopeArgument[]>();
    const note = (name: string, entry: ScopeArgument) => {
      const held = names.get(name) ?? [];
      if (!held.some(item => item.at === entry.at && item.path.join('/') === entry.path.join('/'))) held.push(entry);
      names.set(name,held);
    };
    const argumentsIn = (value: unknown, at: string, expected?: Shape) => scan(value,at,(item,own) => {
      if (item.type === 'present-arg' && typeof item.name === 'string')
        note(item.name,{at:own,path:Array.isArray(item.path) ? item.path.filter((part):part is string => typeof part === 'string') : [],...(expected ? {expected} : {})});
    });
    if (source.kind === 'ha-entity' && source.entityId.type === 'present-arg')
      note(source.entityId.name,{at:`/document/dataSources/${index}/entityId`,path:source.entityId.path,entity:true});
    if (source.kind === 'model' && source.model === 'pipeline@1') for (const [offset,parameter] of source.inputs.parameters.entries()) {
      const expected: Shape = parameter.type === 'entity-id' ? {kind:'string',format:'entity-id'} : {kind:parameter.type};
      argumentsIn(parameter.value,`/document/dataSources/${index}/inputs/parameters/${offset}/value`,expected);
    }
    scan(source,`/document/dataSources/${index}`,(item,at) => {
      if (item.type === 'present-arg' && typeof item.name === 'string' && !names.get(item.name)?.some(entry => entry.at === at))
        note(item.name,{at,path:Array.isArray(item.path) ? item.path.filter((part):part is string => typeof part === 'string') : []});
      if (item.type === 'read' && item.from && typeof item.from === 'object' && 'sourceId' in item.from && typeof item.from.sourceId === 'string') scopeEdges.push({from:source.id,to:item.from.sourceId});
    });
    if (names.size) scoped.set(source.id,names);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of scopeEdges) {
      const names = scoped.get(edge.to); if (!names) continue;
      const held = scoped.get(edge.from) ?? new Map<string,ScopeArgument[]>();
      for (const [name,entries] of names) {
        const existing = held.get(name) ?? [];
        for (const entry of entries) if (!existing.some(item => item.at === entry.at && item.path.join('/') === entry.path.join('/'))) { existing.push(entry); changed = true; }
        if (existing.length) held.set(name,existing);
      }
      if (held.size) scoped.set(edge.from,held);
    }
  }
  const compatible = (left: Shape, right: Shape) => isAssignable(left,right) || isAssignable(right,left) || (left.kind === 'string' && right.kind === 'string' && (left.format === 'entity-id' || right.format === 'entity-id'));
  const consumers = new Map<string, Map<string, { host: string; shape: Shape }>>();
  for (const [kind,surfaces] of [['pages',expanded.pages],['modals',expanded.modals],['levels',expanded.levels ?? []]] as const) surfaces.forEach((surface,index) => {
    const hosts = kind === 'modals' ? [surface.id] : kind === 'levels' ? document.modals.filter(modal=>modalReaches(expanded,modal.id,surface.id)).map(modal=>modal.id) : [];
    scan(surface,`/document/${kind}/${index}`,(item,at) => {
      const ids = [item.type === 'read' && item.from && typeof item.from === 'object' && 'sourceId' in item.from ? item.from.sourceId : undefined];
      for (const [key,value] of Object.entries(item)) {
        if (isSourceKey(key) && typeof value === 'string') ids.push(value);
        if (/(?:source|provider)Ids$/i.test(key) && Array.isArray(value)) ids.push(...value.filter((id):id is string => typeof id === 'string'));
      }
      for (const id of new Set(ids)) {
        if (typeof id !== 'string' || !scoped.has(id)) continue;
        if (!hosts.length) { add('invalid_combination',at); continue; }
        for (const [name,entries] of scoped.get(id)!) for (const host of hosts) {
          const parameter = document.modals.find(modal=>modal.id===host)?.parameters?.[name];
          if (!parameter) { add('invalid_reference',at); continue; }
          const shape = parameterShape(parameter), seen = consumers.get(id) ?? new Map<string,{host:string;shape:Shape}>();
          if (seen.has(name) && seen.get(name)!.host !== host && !compatible(seen.get(name)!.shape,shape)) add('invalid_combination',at);
          if (!seen.has(name)) seen.set(name,{host,shape});
          consumers.set(id,seen);
          for (const entry of entries) {
            if (entry.path.length && !shapeAt(shape,entry.path) && shape.kind !== 'any') add('invalid_reference',at);
            if (entry.entity && !['string','entity-id'].includes(parameter.type)) add('binding_type',entry.at);
            else if (entry.expected && !compatible(shape,entry.expected)) add('binding_type',at);
          }
        }
      }
    });
  });
  surfaceKind = 'page';
  surfaceId = undefined;
  const collectionProviderIds = new Set(providerRefs.map(ref => ref.id));
  for (const ref of flowProviderRefs)
    if (!collectionProviderIds.has(ref.id)) add('invalid_reference', ref.path);
  if (document.pages.length + document.modals.length + (document.levels?.length ?? 0) > 512) add('limit_exceeded', '/document/pages');
  if (document.modals.length) require('sheet');
  if (document.modals.some(modal => modal.presentation.height.type === 'fitted')) require('sheet-fit');
  chrome(document.navigation.chrome.groups, '/document/navigation/chrome/groups');
  const navigation = document.navigation;
  if (navigation.tabsVisibility !== undefined) require('tabs-visibility');
  if (document.bootstrap) {
    require('bootstrap-policy');
    const permissions = document.bootstrap.setup.map(step => step.permission);
    if (new Set(permissions).size !== 3 || permissions.indexOf('notifications') > permissions.indexOf('time-sensitive'))
      add('invalid_combination', '/document/bootstrap/setup');
  }
  if (navigation.tabs.length > 5) add('unsupported_capability', '/document/navigation/tabs', 'sh.extended-tabs@1');
  navigation.tabs.forEach((tab, i) => {
    register('tab', tab.id, `/document/navigation/tabs/${i}/id`);
    visibility(tab, `/document/navigation/tabs/${i}`);
    badge(tab.badge, `/document/navigation/tabs/${i}/badge`);
    refs.push({ kind: 'page', id: tab.pageId, path: `/document/navigation/tabs/${i}/pageId` });
  });
  refs.push({ kind: 'page', id: navigation.initialPageId, path: '/document/navigation/initialPageId' });
  if (navigation.initialTabId !== null) {
    refs.push({ kind: 'tab', id: navigation.initialTabId, path: '/document/navigation/initialTabId' });
    const tab = navigation.tabs.find(tab => tab.id === navigation.initialTabId);
    if (tab && tab.pageId !== navigation.initialPageId) add('invalid_combination', '/document/navigation/initialTabId');
  }
  const cameraEntities = new Set<string>();
  [...document.dataSources.map((source, i) => ({ source, path: `/document/dataSources/${i}` })), ...privateSources].forEach(({ source, path: p }) => {
    require('bindings');
    register('source', source.id, `${p}/id`);
    if (source.kind === 'model' && source.model === 'pipeline@1') {
      const found = checkCompositionPipelineSource(source, p, ++pipelines, accountingObserver);
      const consumers = repeatConsumers.get(source.id);
      if (consumers?.length && consumers.every(Boolean) && source.inputs.output.kind === 'records') {
        const maximum = source.inputs.request.type === 'service-response' ? source.inputs.request.paging?.maximumItems : undefined;
        if (source.inputs.output.max > (source.inputs.request.type === 'service-response' && source.inputs.request.paging ? 200 : 100) && source.inputs.output.max <= 500) {
          const at = `${p}/inputs/output/max`;
          found.issues = found.issues.filter(issue => issue.pointer !== at);
          require('repeat-collection');
        }
        if (maximum !== undefined && maximum > 200 && maximum <= 500) { found.issues = found.issues.filter(issue => issue.pointer !== `${p}/inputs/request/paging/maximumItems`); require('repeat-collection'); }
      }
      collected.define(source, p, undefined, found.entities);
      issues.push(...found.issues);
      for (const name of found.capabilities) capabilities.add(name);
      reads.push(...found.reads.filter(entry => entry.read.from.type === 'source').map(entry => ({ ...entry, read: entry.read as Extract<Operand,{type:'read'}> & { from:{type:'source';sourceId:string;path:string[]} } })));
      dependencies.push(...found.dependencies);
      return;
    }
    collected.define(source, p);
    if (source.kind === 'model' && ['home-status@1', 'home-weather@1', 'home-light@1'].includes(source.model)) {
      require(source.model.slice(0, -2));
      const entity = (value: string, path: string, domains: string[] = []) => {
        if (!/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/.test(value)) add('invalid_value', `${path}/value`);
        else if (domains.length && !domains.includes(value.split('.')[0])) add('invalid_combination', `${path}/value`);
      };
      if (source.model === 'home-status@1') {
        const inputs = source.inputs, ids = inputs.entityIds.map(value => value.value);
        inputs.entityIds.forEach((value, i) => entity(value.value, `${p}/inputs/entityIds/${i}`));
        if (new Set(ids).size !== ids.length) add('invalid_combination', `${p}/inputs/entityIds`);
        if ((inputs.projection === 'entity' || inputs.format === 'item') && ids.length !== 1) add('invalid_combination', `${p}/inputs/entityIds`);
        if (inputs.rangeEntityId) entity(inputs.rangeEntityId.value, `${p}/inputs/rangeEntityId`);
      } else if (source.model === 'home-weather@1') {
        entity(source.inputs.weatherEntityId.value, `${p}/inputs/weatherEntityId`, ['weather']);
        if (source.inputs.sunEntityId) entity(source.inputs.sunEntityId.value, `${p}/inputs/sunEntityId`, ['sun']);
        if (source.inputs.airQualityEntityId) entity(source.inputs.airQualityEntityId.value, `${p}/inputs/airQualityEntityId`, ['sensor']);
      } else if (source.model === 'home-light@1') {
        entity(source.inputs.entityId.value, `${p}/inputs/entityId`, ['light', 'switch', 'input_boolean']);
        const members = source.inputs.memberEntityIds ?? [];
        members.forEach((value, index) => entity(value.value, `${p}/inputs/memberEntityIds/${index}`, ['light', 'switch', 'input_boolean']));
        if (new Set(members.map(value => value.value)).size !== members.length) add('invalid_combination', `${p}/inputs/memberEntityIds`);
      }
      return;
    }
    if (source.kind === 'model' && source.model === 'app-state@1') { capabilities.add(APP_STATE_CAPABILITY); return; }
    if (source.kind === 'model' && source.model === 'climate@1') {
      require('climate-source'); validateClimateInputs(source.inputs, `${p}/inputs`, add); return;
    }
    if (source.kind === 'model' && source.model === 'room-navigation@1') {
      require('room-navigation');
      const literalEntity = (value: string, path: string, domain: string) => {
        if (!/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/.test(value)) add('invalid_value', `${path}/value`);
        else if (!value.startsWith(`${domain}.`)) add('invalid_combination', `${path}/value`);
      };
      if (source.visitScriptEntityId) literalEntity(source.visitScriptEntityId.value, `${p}/visitScriptEntityId`, 'script');
      const ids = new Set<string>();
      source.items.forEach((item, index) => {
        const path = `${p}/items/${index}`;
        if (ids.has(item.id)) add('duplicate_id', `${path}/id`);
        ids.add(item.id);
        if (item.counterEntityId) literalEntity(item.counterEntityId.value, `${path}/counterEntityId`, 'counter');
        else if (source.ranking !== 'configured') add('invalid_combination', `${path}/counterEntityId`);
        if (Boolean(source.visitScriptEntityId) !== Boolean(item.visitKey)) add('invalid_combination', `${path}/visitKey`);
        roomVisibility(item.visibility, `${path}/visibility`);
        action(item.action, `${path}/action`);
      });
      return;
    }
    if (isRoomDeviceSource(source)) {
      require(source.model.slice(0, -2)); validateDeviceSource(source, p, add); return;
    }
    if (source.kind === 'model' && source.model === 'bedroom-provider@1') {
      require('bedroom-sources'); return;
    }
    if (isDeviceProvider(source)) {
      require(source.model.slice(0, -2));
      if (source.model === 'media-remote-config@1' && remoteUsesSpeakerTargets(source.inputs)) require('remote-speaker-targets');
      deviceProviderIssues(source).forEach(path => add('invalid_combination', `${p}/inputs${path}`));
      return;
    }
    if (source.kind === 'model' && source.model === 'media-remote@1') {
      require('media-remote'); return;
    }
    if (source.kind === 'model' && source.model === 'vacuum@1') {
      require('vacuum'); validateVacuumDescriptor(source.inputs, `${p}/inputs`, add);
      if (source.inputs.orientation) require('surface-orientation');
      return;
    }
    if (source.kind === 'model' && source.model === 'settings-provider@1') {
      require('settings-controls'); return;
    }
    if (source.kind === 'model' && source.model === 'profile-account@1') {
      require('profile-account');
      return;
    }
    if (source.kind === 'model' && source.model !== 'power-toggle@1') {
      if (source.model === 'inventory-list@1') { require('inventory-list'); return; }
      require(source.model.split('@')[0]);
      const literalEntity = (value: string, path: string, domain: string) => {
        if (!/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/.test(value)) add('invalid_value', `${path}/value`);
        else if (!value.startsWith(`${domain}.`)) add('invalid_combination', `${path}/value`);
      };
      if (source.model === 'camera-stream@1') {
        literalEntity(source.inputs.entityId.value, `${p}/inputs/entityId`, 'camera');
        literalEntity(source.inputs.snapshotEntityId.value, `${p}/inputs/snapshotEntityId`, 'camera');
        if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(source.inputs.rtcStreamId)) add('invalid_value', `${p}/inputs/rtcStreamId`);
        if (cameraEntities.has(source.inputs.entityId.value)) add('invalid_combination', `${p}/inputs/entityId`);
        cameraEntities.add(source.inputs.entityId.value);
        if (source.inputs.recording.type === 'script') {
          literalEntity(source.inputs.recording.stateEntityId.value, `${p}/inputs/recording/stateEntityId`, 'input_boolean');
          literalEntity(source.inputs.recording.scriptEntityId.value, `${p}/inputs/recording/scriptEntityId`, 'script');
        }
      } else if (source.model === 'household-away-status@1') literalEntity(source.inputs.entityId.value, `${p}/inputs/entityId`, 'sensor');
      else if (source.model === 'sprinkler-state@1') {
        const inputs = source.inputs;
        const fields = {
          stateEntityId: 'sensor', modeEntityId: 'select', batteryEntityId: 'sensor',
          faultEntityId: 'binary_sensor', nextWateringEntityId: 'sensor', hubConnectedEntityId: 'binary_sensor',
          rainDelayEntityId: 'switch', smartWateringEntityId: 'switch',
        } as const;
        for (const [field, domain] of Object.entries(fields))
          literalEntity(inputs[field as keyof typeof fields].value, `${p}/inputs/${field}`, domain);
        inputs.zones.forEach((zone, index) => {
          literalEntity(zone.valveEntityId.value, `${p}/inputs/zones/${index}/valveEntityId`, 'valve');
          literalEntity(zone.programEntityId.value, `${p}/inputs/zones/${index}/programEntityId`, 'switch');
          literalEntity(zone.historyEntityId.value, `${p}/inputs/zones/${index}/historyEntityId`, 'sensor');
        });
      } else if (source.model === 'inventory-summary@1') {
        if (source.inputs.expiringLocation && !source.inputs.expiringEntityId) add('invalid_combination', `${p}/inputs/expiringLocation`);
        literalEntity(source.inputs.totalEntityId.value, `${p}/inputs/totalEntityId`, 'sensor');
        if (source.inputs.expiringEntityId) literalEntity(source.inputs.expiringEntityId.value, `${p}/inputs/expiringEntityId`, 'sensor');
        source.inputs.spaceEntityIds.forEach((value, index) => literalEntity(value.value, `${p}/inputs/spaceEntityIds/${index}`, 'sensor'));
      } else if (source.model === 'todo-counts@1') {
        const seen = new Set<string>();
        source.inputs.lists.forEach((entry, index) => {
          const path = `${p}/inputs/lists/${index}/entityId`;
          literalEntity(entry.entityId.value, path, 'todo');
          if (seen.has(entry.entityId.value)) add('invalid_combination', `${path}/value`);
          seen.add(entry.entityId.value);
        });
      } else if (source.model === 'todo-collection@1') {
        const seen = new Set<string>();
        source.inputs.lists.forEach((entry, index) => {
          const base = `${p}/inputs/lists/${index}`;
          literalEntity(entry.entityId.value, `${base}/entityId`, 'todo');
          if (seen.has(entry.entityId.value)) add('invalid_combination', `${base}/entityId/value`);
          seen.add(entry.entityId.value);
          if (entry.completionScript) literalEntity(entry.completionScript.value, `${base}/completionScript`, 'script');
          visibility(entry, base);
          if (entry.visibleWhen !== undefined) {
            const rule = entry.visibleWhen;
            if (rule.type !== 'viewer' || rule.isAdmin !== undefined || !rule.userIds?.length) add('invalid_combination', `${base}/visibleWhen`);
            if (entry.whenUnknown !== 'hide') add('invalid_combination', `${base}/whenUnknown`);
          }
        });
        const action = source.inputs.addAction;
        if (action.type !== 'task') {
          literalEntity(action.entityId.value, `${p}/inputs/addAction/entityId`, 'todo');
          if (!seen.has(action.entityId.value)) add('invalid_reference', `${p}/inputs/addAction/entityId/value`);
        }
      }
      return;
    }
    if (source.kind !== 'ha-entity' && source.model !== 'power-toggle@1') {
      add('invalid_combination', p); return;
    }
    const power = source.kind === 'model';
    const value = source.kind === 'model' ? source.inputs.entityId : source.entityId;
    const path = `${p}/${power ? 'inputs/entityId' : 'entityId'}`;
    if (power) require('power-toggle');
    if (value.type === 'present-arg') { require('route-arguments'); if (power) add('invalid_combination',path); }
    else binding(value, 'entity-id', path, power);
    if (value.type === 'read') dependencies.push({ from: source.id, to: value.from.sourceId, path: `${path}/from/sourceId` });
  });
  for (const ref of refs) {
    if (ref.kind === 'source' ? collected.source(ref.id, ref.path, 'argument') !== undefined : catalogs.get(ref.kind)?.has(ref.id)) continue;
    // A push or a page-id argument may name a sheet's level or another modal; only a sheet or level may push either.
    if (ref.kind === 'page' && ref.from !== undefined && catalogs.get('level')?.has(ref.id)) {
      if (ref.from === 'page' || ref.from === 'leaving') add('invalid_combination', ref.path);
      continue;
    }
    if (ref.kind === 'page' && ref.from !== undefined && catalogs.get('modal')?.has(ref.id)) {
      capabilities.add(SHEET_MODAL_PUSH_CAPABILITY);
      if (ref.from === 'page' || ref.from === 'leaving') add('invalid_combination', ref.path);
      const target = document.modals.find(modal => modal.id === ref.id);
      if (target && typeof target.layout.ground === 'object' && ref.origin) {
        const hosts = ref.from === 'modal' || ref.from === 'level'
          ? document.modals.filter(modal => modalReaches(expanded, modal.id, ref.origin!)).map(modal => modal.id)
          : [];
        if (hosts.some(id => { const host = document.modals.find(modal => modal.id === id); return host && (host.presentation.appearance !== 'dark' || host.presentation.adaptive === true || host.presentation.fullScreen === true); }))
          add('invalid_combination', ref.path);
      }
      continue;
    }
    add('invalid_reference', ref.path);
  }
  /**
   * An argument is checked as the field it fills: the expanded document is compiled and each issue at a bound field is reported at the reference's
   * `args/<name>`, with the code the field's own rule gave (a source of the wrong model is `binding_type`, a missing one `invalid_reference`).
   */
  function checkArgUses() {
    if (!argUses.length) return;
    let found: CompositionIssue[] = [];
    const names = new Map<string, string>(), plain = plainDerivedIds(expanded, names);
    const nested: CompositionDependencies | undefined = references ? { edges: [], issues: [], complete: false } : undefined;
    try { for (const name of compileRecording(plain, options, nested).capabilities) capabilities.add(name); }
    catch (error) { if (error instanceof CompositionValidationError) found = error.issues; else throw error; }
    if (nested) collected.merge(nested, new Map([...names].map(([original, name]) => [name, original])));
    const known = new Set(issues.map(issue => `${issue.code}\0${issue.pointer}`));
    for (const { ref, entry, path } of argUses) {
      const valued = new Set((entry.params ?? []).filter(param => param.kind === 'value').map(param => param.name));
      for (const binding of entry.bindings ?? []) {
        const inside = binding.nodeId === undefined ? undefined : findNodePath(entry.node, binding.nodeId);
        if (!inside || (valued.has(binding.param) ? ref.values?.[binding.param] : ref.args?.[binding.param]) === undefined) continue;
        const field = path + [...inside, ...binding.field.split('/').filter(Boolean)].map(step => `/${step}`).join('');
        for (const issue of found) {
          if (issue.pointer !== field && !issue.pointer.startsWith(`${field}/`)) continue;
          const at = pointer(`${path}/${valued.has(binding.param) ? 'values' : 'args'}`, binding.param);
          if (known.has(`${issue.code}\0${at}`)) continue;
          known.add(`${issue.code}\0${at}`);
          add(issue.code, at, issue.capability);
        }
      }
    }
  }
  for (const { props, path, sourceAt = `${path}/sourceId`, menusAt } of climateRefs) {
    const source = collected.source(props.sourceId, sourceAt);
    if (!source) add('invalid_reference', sourceAt);
    else if (source.kind !== 'model' || source.model !== 'climate@1') add('binding_type', sourceAt);
    else validateClimateControl(props, source.inputs, path, add, sourceAt, menusAt);
  }
  for (const ref of powerRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (ref.bedSideDisc) {
      if (source.kind !== 'model' || source.model !== 'bedroom-provider@1' || source.inputs.kind !== 'bed-side') add(ref.code, ref.path);
    }
    else if (source.kind !== 'model' || source.model !== 'power-toggle@1') add(ref.code, ref.path);
  }
  for (const ref of cameraRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'model' || source.model !== 'camera-stream@1') add('binding_type', ref.path);
    else if (ref.records && source.inputs.recording.type === 'disabled') add('invalid_combination', ref.path);
  }
  document.modals.forEach((modal, index) => {
    if (!cameraVideoSources(expanded.modals[index].components).length) return;
    const path = `/document/modals/${index}/presentation`;
    if (modal.presentation.height.type !== 'full') add('invalid_combination', `${path}/height`);
    if (modal.presentation.width !== 'page') add('invalid_combination', `${path}/width`);
    if (modal.presentation.appearance !== 'dark') add('invalid_combination', `${path}/appearance`);
  });
  for (const ref of cameraPresentations) {
    const modal = expanded.modals.find(modal => modal.id === ref.modal);
    if (modal && !cameraVideoSources(modal.components).includes(ref.source)) add('invalid_combination', ref.path);
  }
  for (const ref of homeRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'model' || source.model !== ref.model) add('binding_type', ref.path);
  }
  for (const ref of overviewWords) {
    const source = sources.get(ref.sourceId);
    if (source?.kind !== 'model' || source.model !== 'home-status@1') continue;
    for (const problem of wordProblems(ref.words, overviewWordKeys(source.inputs.projection))) add(problem.code, `${ref.path}${problem.at}`);
  }
  function requireModelRead(capability: string, at: string, path?: readonly string[]) {
    capabilities.add(capability);
    if (readsWeatherForecast(capability, path) && !weatherForecastReadScope(at)) add('invalid_combination', at);
  }
  for (const ref of expressionRefs) {
    const at = ref.pointer + (ref.kind === undefined ? '/sourceId' : '/from/sourceId');
    const source = collected.source(ref.sourceId, at);
    if (!source) { add('invalid_reference', at); continue; }
    // `raw-state` and the list reads stand on an entity only; a list read also needs one of its attributes.
    if (ref.entityOnly && source.kind !== 'ha-entity') { add('binding_type', at); continue; }
    if (ref.entityOnly === 'list' && (ref.path.length < 2 || ref.path[0] !== 'attributes')) { add('invalid_reference', `${ref.pointer}/from/path`); continue; }
    if (source.kind !== 'ha-entity') {
      // Any model that has read fields can be read by an operand or a condition, through the same vocabulary as a slot read.
      if (source.kind !== 'model' || !modelReadFields(source) && source.model !== 'pipeline@1') { add('binding_type', at); continue; }
      const found = checkModelRead(source, ref.path, ref.kind);
      if (found && 'capability' in found) requireModelRead(found.capability, ref.pointer, ref.path);
      else if (found) add(found.code, `${ref.pointer}${found.suffix}`);
      else if (isRoomDeviceSource(source)) requireModelRead('sh.room-device-expressions@1', ref.pointer);
      continue;
    }
    if (ref.path.length === 1 && ref.path[0] === 'state') { if (ref.kind === 'boolean') add('binding_type', `${ref.pointer}/as`); }
    else if (ref.path.length < 2 || ref.path[0] !== 'attributes') add('invalid_reference', ref.pointer + (ref.kind === undefined ? '/path' : '/from/path'));
  }
  for (const ref of optimisticRefs) {
    if (ref.target) capabilities.add(OPTIMISTIC_TARGETS_CAPABILITY);
    if (ref.target === 'local-state') { if (!localFields.has(ref.sourceId)) add('invalid_reference', ref.pointer); continue; }
    const source = collected.source(ref.sourceId, ref.pointer);
    if (!source) add('invalid_reference', ref.pointer);
    else if (ref.target === 'pipeline-item') {
      if (source.kind !== 'model' || source.model !== 'pipeline@1') { add('invalid_reference', ref.pointer); continue; }
      const output = source.inputs.output;
      if (output.kind !== 'rows' && output.kind !== 'records') add('invalid_combination', ref.pointer);
      else if (output.kind === 'rows' ? ref.field !== 'id' : ref.field === undefined || source.inputs.schema.kind !== 'array' || source.inputs.schema.of.kind !== 'object' || !Object.hasOwn(source.inputs.schema.of.fields, ref.field)) add('invalid_reference', ref.pointer);
    } else if (source.kind !== 'ha-entity') add('binding_type', ref.pointer);
    else if (ref.path && ref.path[0] !== 'state' && ref.path[0] !== 'attributes') add('invalid_value', ref.pointer);
  }
  for (const ref of visibilityRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'ha-entity' && !(source.kind === 'model' && source.model === 'home-status@1')) add('binding_type', ref.path);
  }
  for (const ref of homePowerRefs) {
    const status = sources.get(ref.status), power = sources.get(ref.power);
    if (status?.kind !== 'model' || status.model !== 'home-status@1' || power?.kind !== 'model' || power.model !== 'home-light@1') continue;
    if (!isOverviewPowerPair(status, power)) add('invalid_combination', ref.path);
  }
  for (const ref of roomRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (ref.navigation ? source.kind !== 'model' || source.model !== 'room-navigation@1' : source.kind !== 'ha-entity')
      add('binding_type', ref.path);
  }
  for (const { control, path } of deviceRefs) {
    const source = collected.source(control.binding.sourceId, `${path}/binding/sourceId`);
    if (!source) add('invalid_reference', `${path}/binding/sourceId`);
    else if (!isRoomDeviceSource(source) || source.model !== deviceControlModel(control.props.control)) add('binding_type', `${path}/binding/sourceId`);
    else if (source.model === 'grill@1' && !source.inputs.details.some(detail => detail.entityId === control.props.detailEntityId))
      add('invalid_reference', `${path}/props/detailEntityId`);
  }
  for (const ref of titleSourceRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'model' || source.model !== 'bedroom-provider@1'
      || !['bed-alarm-draft', 'wake-alarm-draft'].includes(source.inputs.kind)) add('binding_type', ref.path);
  }
  for (const ref of bedroomRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'model' || source.model !== 'bedroom-provider@1' || !ref.providers.includes(source.inputs.kind))
      add('binding_type', ref.path);
  }
  for (const ref of remoteRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'model' || source.model !== 'media-remote@1') add('binding_type', ref.path);
  }
  for (const { control, path } of providerControls) {
    const source = collected.source(control.props.sourceId, `${path}/sourceId`);
    if (!source) { add('invalid_reference', `${path}/sourceId`); continue; }
    if (!isDeviceProvider(source)) { add('binding_type', `${path}/sourceId`); continue; }
    if (control.type === 'custom-light-control' && source.model === 'custom-lights@1') {
      for (const field of ['entityId', 'copySourceId'] as const) {
        const id = field in control.props ? (control.props as Partial<Record<typeof field, string>>)[field] : undefined;
        if (id && !source.inputs.lights.some(light => light.entityId === id)) add('invalid_reference', `${path}/${field}`);
      }
      if (control.props.kind === 'copy-color' && control.props.entityId === control.props.copySourceId)
        add('invalid_combination', `${path}/copySourceId`);
    } else if (control.type === 'sprinkler-control' && source.model === 'sprinkler-controller@1') {
      if ('zone' in control.props && control.props.zone >= source.inputs.controller.zones.length)
        add('invalid_reference', `${path}/zone`);
    } else add('binding_type', `${path}/sourceId`);
  }
  for (const { control, path } of vacuumRefs) {
    const source = collected.source(control.props.sourceId, `${path}/sourceId`);
    if (!source) add('invalid_reference', `${path}/sourceId`);
    else if (source.kind !== 'model' || source.model !== 'vacuum@1') add('binding_type', `${path}/sourceId`);
    else validateVacuumControl(control, source.inputs, path, add);
  }
  for (const ref of profileRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'model' || source.model !== 'profile-account@1') add('binding_type', ref.path);
  }
  for (const ref of settingsRefs) {
    const source = collected.source(ref.id, ref.path);
    if (!source) add('invalid_reference', ref.path);
    else if (source.kind !== 'model' || source.model !== 'settings-provider@1' || source.inputs.domain !== settingsDomain(ref.kind))
      add('binding_type', ref.path);
  }
  for (const ref of providerRefs) {
    // Missing collection providers have historically been accepted. Do not turn this type-only check into an existence check.
    const source = sources.get(ref.id);
    if (source?.kind === 'model' && source.model === 'pipeline@1') issues.push(...checkPipelineProvider(source.inputs, ref.node, ref.path));
  }
  for (const { read, path } of reads) {
    const source = collected.source(read.from.sourceId, `${path}/from/sourceId`), segments = read.from.path;
    if (!source) { add('invalid_reference', `${path}/from/sourceId`); continue; }
    if (source.kind === 'model' && source.model === 'bedroom-provider@1') {
      if (!['bed-side', 'wake-light'].includes(source.inputs.kind) || segments.length !== 1 || !['stateText', 'phase'].includes(segments[0]))
        add('invalid_reference', `${path}/from/path`);
      else if (read.as !== 'string') add('binding_type', `${path}/as`);
      continue;
    }
    if (source.kind === 'ha-entity') {
      if (segments.length === 1 && segments[0] === 'state') {
        if (read.as !== 'string') add('binding_type', `${path}/as`);
      } else if (segments.length < 2 || segments[0] !== 'attributes') add('invalid_reference', `${path}/from/path`);
    } else if (isRoomDeviceSource(source)) {
      if (segments.length !== 1 || !['stateText', 'phase'].includes(segments[0])) add('invalid_reference', `${path}/from/path`);
      else if (read.as !== 'string') add('binding_type', `${path}/as`);
    } else if (source.model === 'pipeline@1') {
      const found = checkPipelineRead(source.inputs, segments, read.as);
      if (found) add(found.code, `${path}${found.suffix}`);
    } else if (source.model === 'media-remote@1' || isDeviceProvider(source)) {
      add('invalid_reference', `${path}/from/path`);
    } else if (source.model === 'profile-account@1' || source.model === 'settings-provider@1' || source.model === 'todo-collection@1') {
      add('invalid_reference', `${path}/from/path`);
    } else {
      if (source.model === 'room-navigation@1') { add('invalid_reference', `${path}/from/path`); continue; }
      const found = checkModelRead(source, segments, read.as);
      if (found && 'capability' in found) requireModelRead(found.capability, path, segments);
      else if (found) add(found.code, `${path}${found.suffix}`);
    }
  }
  issues.push(...compositionDependencyIssues(dependencies));
  const background = document.theme.background;
  if (background.type === 'downloaded') {
    require('assets.publisher');
    const asset = document.assets.find(asset => asset.id === background.assetId);
    if (!asset) add('invalid_reference', '/document/theme/background/assetId');
    else if (asset.role !== 'backdrop') add('invalid_combination', '/document/theme/background/assetId');
    const scrim = background.scrim;
    if (scrim.type === 'gradient') scrim.stops.forEach((stop, i, stops) => {
      if (i > 0 && stop.location <= stops[i - 1].location) add('invalid_value', `/document/theme/background/scrim/stops/${i}/location`);
      if (stop.opacity + scrim.increasedContrastBoost > 1) add('invalid_value', `/document/theme/background/scrim/stops/${i}/opacity`);
    });
  }
  document.assets.forEach((asset, i) => {
    require('assets.publisher'); register('asset', asset.id, `/document/assets/${i}/id`);
    const extension = asset.mimeType === 'image/png' ? 'png' : 'jpg';
    if (asset.source.path !== `/api/assets/${asset.sha256}.${extension}`) add('invalid_value', `/document/assets/${i}/source/path`);
    if (asset.pixelWidth * asset.pixelHeight > 16000000) add('limit_exceeded', `/document/assets/${i}/pixelWidth`);
    if (background.type !== 'downloaded' || asset.id !== background.assetId) add('invalid_reference', `/document/assets/${i}`);
  });
  if (document.assets.map(asset => asset.id).join('\0') !== document.assets.map(asset => asset.id).sort().join('\0')) add('invalid_value', '/document/assets');
  checkArgUses();
  validateChromeContexts(expanded, add);
  if (references) { references.issues = issues; references.complete = true; }
  if (issues.length) throw new CompositionValidationError(issues);
  return { document, capabilities: [...capabilities].sort(), ...(scoped.size ? { scopedSourceIds: [...scoped.keys()].sort() } : {}) };
}

function modalReaches(document: CompositionDocument, modalId: string, target: string): boolean {
  const surfaces = new Map([...document.modals, ...(document.levels ?? [])].map(surface => [surface.id, surface]));
  const seen = new Set<string>(), queue = [modalId];
  for (const id of queue) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (id === target) return true;
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) { value.forEach(visit); return; }
      if (!value || typeof value !== 'object') return;
      const node = value as Record<string, unknown>;
      if (node.type === 'push' && typeof node.pageId === 'string') queue.push(node.pageId);
      Object.values(node).forEach(visit);
    };
    visit(surfaces.get(id));
  }
  return false;
}

function validateChromeContexts(document: CompositionDocument, add: (code: CompositionIssue['code'], path: string) => void) {
  const pages = new Map(document.pages.map((page, index) => [page.id, { page, index, kind: 'pages' as const }]));
  const levels = new Map((document.levels ?? []).map((level, index) => [level.id, { page: level, index, kind: 'levels' as const }]));
  const modals = new Map(document.modals.map((modal, index) => [modal.id, { page: modal, index, kind: 'modals' as const }]));
  const effective = (toolbar: CompositionDocument['pages'][number]['toolbar'], inherited: CompositionGroups) =>
    toolbar.type === 'replace' ? toolbar.groups : inherited;
  const visible = (groups: CompositionGroups, root: boolean, shell: boolean) => groups.flatMap(group => group.items)
    .filter(item => item.type === 'shell-menu' ? root && shell : root || item.visibility === 'always');
  const chromeActions = (groups: CompositionGroups, root: boolean): CompositionAction[] => groups.flatMap(group => group.items)
    .flatMap(item => item.type === 'shell-header' && (root || item.visibility === 'always')
      ? [item.quickLinksAction, item.profileAction] : item.type === 'button' && (root || item.visibility === 'always') ? plainActions(item.action, '').map(entry => entry.action) : []);
  function actions(nodes: CompositionNode[]): CompositionAction[] {
    return nodes.flatMap(node => {
      const own: CompositionAction[] = 'action' in node && node.action ? plainActions(node.action as ActionSlot, '').map(entry => entry.action) : [];
      if (node.type === 'row-collection' && node.props.rowAction) own.push(...plainActions(node.props.rowAction, '').map(entry => entry.action));
      if (node.type === 'settings-control' && node.props.destination) own.push(node.props.destination);
      if ((node.type === 'room-card' || node.type === 'room-chip') && node.props.action) own.push(node.props.action);
      if (node.type === 'state-tile' && node.props.roomFace?.action) own.push(node.props.roomFace.action);
      if (node.type === 'state-tile' && node.props.overviewFace?.action) own.push(...plainActions(node.props.overviewFace.action, '').map(entry => entry.action));
      if ((node.type === 'bedroom-control' || node.type === 'custom-light-control' || node.type === 'sprinkler-control')
        && 'action' in node.props && node.props.action) own.push(node.props.action);
      const navigationSource = navigationGridSourceId(node);
      if (navigationSource) {
        const source = document.dataSources.find(source => source.id === navigationSource);
        if (source?.kind === 'model' && source.model === 'room-navigation@1') own.push(...source.items.map(item => item.action));
      }
      if (node.type === 'room-device-control' && node.props.modalId)
        own.push({ type: 'present', modalId: node.props.modalId, arguments: {}, ifPresented: 'reject' });
      if (node.type === 'remote-control' && node.props.kind === 'card') own.push(node.props.action);
      if (node.type === 'vacuum-control') {
        const primitive = node.props.primitive;
        if (primitive.kind === 'target' || primitive.kind === 'report' || primitive.kind === 'card') own.push(primitive.destination);
        if (primitive.kind === 'area-editor') own.push(primitive.onUse, primitive.onDiscard);
        if (primitive.kind === 'map') for (const group of primitive.controls ?? []) for (const button of group.buttons)
          if (button.action.type !== 'map' && button.action.type !== 'source-command') own.push(button.action);
      }
      return [...own, ...actions(compositionChildren(node))];
    });
  }
  document.pages.forEach((page, i) => {
    if (page.toolbar.type === 'replace' && visible(page.toolbar.groups, true, true).length > 12) add('limit_exceeded', `/document/pages/${i}/toolbar`);
  });
  const roots = new Set([document.navigation.initialPageId, ...document.navigation.tabs.map(tab => tab.pageId)]);
  for (const id of roots) {
    const entry = pages.get(id);
    if (!entry) continue;
    const items = effective(entry.page.toolbar, document.navigation.chrome.groups).flatMap(group => group.items);
    if (items.length > 12) add('limit_exceeded', `/document/pages/${entry.index}/toolbar`);
    if (items.filter(item => item.type === 'shell-menu').length !== 1) add('invalid_combination', `/document/pages/${entry.index}/toolbar`);
  }
  const exits = new Map<string, Set<string>>();
  document.modals.forEach((modal, index) => {
    const groups = effective(modal.toolbar, []);
    if (visible(groups, true, false).length + 1 > 12) add('limit_exceeded', `/document/modals/${index}/toolbar`);
    const pending = [...actions(modal.components), ...chromeActions(groups, true)], seen = new Set<string>([modal.id]);
    while (pending.length) {
      const intent = pending.pop()!;
      if (intent.type === 'dismiss-then-push') {
        const destinations = exits.get(modal.id) ?? new Set<string>();
        destinations.add(intent.destination.pageId); exits.set(modal.id, destinations);
      }
      if (intent.type !== 'push' || seen.has(intent.pageId)) continue;
      seen.add(intent.pageId);
      const entry = pages.get(intent.pageId) ?? levels.get(intent.pageId) ?? modals.get(intent.pageId);
      if (!entry) continue;
      const childGroups = effective(entry.page.toolbar, groups);
      const hostItems = modal.presentation.close.visibility === 'all-depths' ? 2 : 1;
      if (visible(childGroups, false, false).length + hostItems > 12) add('limit_exceeded', `/document/${entry.kind}/${entry.index}/toolbar`);
      pending.push(...actions(entry.page.components), ...chromeActions(childGroups, false));
    }
  });
  for (const root of roots) {
    const pending = [root], seen = new Set<string>();
    while (pending.length) {
      const id = pending.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const entry = pages.get(id);
      if (!entry) continue;
      const atRoot = id === root, groups = effective(entry.page.toolbar, document.navigation.chrome.groups);
      if (visible(groups, atRoot, true).length + (atRoot ? 0 : 1) > 12) add('limit_exceeded', `/document/pages/${entry.index}/toolbar`);
      for (const intent of [...actions(entry.page.components), ...chromeActions(groups, atRoot)]) {
        if (intent.type === 'push') pending.push(intent.pageId);
        else if (intent.type === 'present') pending.push(...(exits.get(intent.modalId) ?? []));
      }
    }
  }
}
