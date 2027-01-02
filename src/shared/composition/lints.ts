/**
 * Authoring warnings for the generic grammar. They never block a save or a publish: the owner chose full control, and
 * the Studio only points out calls that are easy to regret.
 */
import { overflowNotices } from './surface-controls-fit';
import { dialControlWarnings } from './dial-control-edit';
import type { CompositionDocument } from './schema';
import { lowerSheetLevels, PAGE_CHROME_HIDE_CAPABILITY, PAGE_WIDE_OPEN_CAPABILITY, TABS_VISIBILITY_CAPABILITY } from './global-chrome';
import { lowerFormFlows } from './form-flow';
import { CONTINUOUS_COMMIT_CAPABILITY } from './continuous-commit';
import { CONTINUOUS_FOLLOW_CAPABILITY } from './continuous-follow';

export interface CompositionWarning { pointer: string; message: string; code?: 'form_flow_submit_without_idempotency' | 'form_flow_service_unknown' | 'form_flow_mutating_preview' | 'form_flow_title_ignored' | 'follow_unused_mode'; /** The capability the warning is about, when it is one the target build lacks. */ capability?: string }

/** Domains whose actions should ask first. */
export const confirmedDomains = ['lock', 'alarm_control_panel', 'cover'] as const;
const secretName = /(token|secret|password|passwd|api[_-]?key|webhook)/i;

/** Warnings for one `call-service` action (an object with `type: 'call-service'`). */
export function callServiceWarnings(call: unknown, pointer = '', confirmation = true): CompositionWarning[] {
  if (!call || typeof call !== 'object') return [];
  const value = call as { domain?: unknown; service?: unknown; retrySafe?: unknown; confirmation?: { type?: unknown }; data?: { fields?: Record<string, unknown> } };
  const warnings: CompositionWarning[] = [];
  if (confirmation && typeof value.domain === 'string' && (confirmedDomains as readonly string[]).includes(value.domain) && !(value.domain === 'cover' && value.service === 'stop_cover') && value.confirmation?.type !== 'additional')
    warnings.push({ pointer, message: `A ${value.domain}.${String(value.service)} call has no confirmation. Add one so a stray tap cannot change a lock, alarm or cover.` });
  if (value.retrySafe === true && typeof value.service === 'string' && value.service === 'toggle')
    warnings.push({ pointer: `${pointer}/retrySafe`, message: 'A toggle can change the state twice when a retry is sent. Remove Safe Retry unless the service is safe to repeat.' });
  for (const name of Object.keys(value.data?.fields ?? {})) {
    if (secretName.test(name)) warnings.push({ pointer: `${pointer}/data/fields/${name}`, message: `Data field "${name}" looks like a secret. The publication is readable by every signed-in user.` });
  }
  return warnings;
}

/**
 * A `choose` or `map` operand whose Otherwise is a text with nothing in it (`sh.rules@1`, a Logic Template's cases): when no case holds it says nothing. The
 * Studio's "How Many Are…" cases write one for a counted value that is not a whole number. An Otherwise that is not text, or that reads something, is not asked.
 */
export function emptyOtherwiseWarnings(operand: unknown, pointer = ''): CompositionWarning[] {
  if (!operand || typeof operand !== 'object') return [];
  const value = operand as { type?: unknown; otherwise?: { type?: unknown; value?: unknown }; cases?: unknown };
  if ((value.type !== 'choose' && value.type !== 'map') || !Array.isArray(value.cases)) return [];
  const blank = value.otherwise?.type === 'literal' && typeof value.otherwise.value === 'string' && value.otherwise.value.trim() === '';
  return blank ? [{ pointer: `${pointer}/otherwise`, message: 'Otherwise has no text, so nothing shows when no case holds. Add the text for Otherwise.' }] : [];
}

/** What a lint may be told about where the document is going. */
export interface WarningOptions {
  /** The capability ids of the build the document is published to. Absent: the target is not known, so no "Needs a newer app" lint is made. */
  target?: readonly string[];
  /** Connected Home Assistant service names. Omit while offline so unknown-service lints do not guess. */
  serviceNames?: ReadonlySet<string>;
}

/** The lint's words for a saved component that pushes from inside a sheet; a publication to a build without levels is refused with the same words. */
export const formFlowUnloweredWords = 'Add a fallback form, or wait until the app supports form flows.';
export const unloweredWords = 'Needs a newer app. This saved component opens a page from inside a sheet, and the app build this publishes to would open it inside the sheet instead of closing the sheet first. Use it on a page, or write the link as Close Sheet, Then Open.';

const newerApp = (what: string) => `Needs a newer app. The app build this publishes to ${what}, and it refuses a publication that uses the setting until it updates.`;

/**
 * The "Needs a newer app" lints of the global-chrome contract (`sh.page-chrome-hide@1`, `sh.page-wide-open@1`, `sh.tabs-visibility@1`): one for each place the document
 * uses a setting that the `target` build lacks. A page's levels (`sh.sheet-levels@1`) have none: they are written the old way for a build without them
 * ({@link lowerSheetLevels}), except a saved component that pushes from inside a sheet, which cannot be written two ways and says so.
 */
export function chromeCapabilityWarnings(document: CompositionDocument, target: readonly string[]): CompositionWarning[] {
  const warnings: CompositionWarning[] = [];
  const lacks = (capability: string) => !target.includes(capability);
  document.pages.forEach((page, index) => {
    if (page.hides !== undefined && lacks(PAGE_CHROME_HIDE_CAPABILITY))
      warnings.push({ pointer: `/document/pages/${index}/hides`, capability: PAGE_CHROME_HIDE_CAPABILITY, message: newerApp('cannot hide the tab bar or a header button for a page') });
    if (page.wideOpen !== undefined && lacks(PAGE_WIDE_OPEN_CAPABILITY))
      warnings.push({ pointer: `/document/pages/${index}/wideOpen`, capability: PAGE_WIDE_OPEN_CAPABILITY, message: newerApp('does not know how a page opens in a wide window') });
  });
  if (document.navigation.tabsVisibility !== undefined && lacks(TABS_VISIBILITY_CAPABILITY))
    warnings.push({ pointer: '/document/navigation/tabsVisibility', capability: TABS_VISIBILITY_CAPABILITY, message: newerApp('does not know when the tab bar shows') });
  for (const pointer of lowerSheetLevels(document, target).unlowered)
    warnings.push({ pointer, message: unloweredWords });
  for (const pointer of lowerFormFlows(document, target).unlowered)
    warnings.push({ pointer, message: formFlowUnloweredWords });
  return warnings;
}

/** Contract warnings for authored form flows. They never make a valid configuration unpublishable. */
export function formFlowWarnings(document: unknown, options: WarningOptions = {}): CompositionWarning[] {
  if (!document || typeof document !== 'object') return [];
  const warnings: CompositionWarning[] = [];
  const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
  const visit = (value: unknown, pointer: string, modal: boolean): void => {
    if (Array.isArray(value)) { value.forEach((item, index) => visit(item, `${pointer}/${index}`, modal)); return; }
    if (!isRecord(value)) return;
    const props = isRecord(value.props) ? value.props : undefined;
    const flow = value.type === 'form' && props && isRecord(props.flow) ? props.flow : undefined;
    if (flow) {
      const flowPointer = `${pointer}/props/flow`;
      if (modal && flow.title !== undefined) warnings.push({ pointer: `${flowPointer}/title`, message: 'The sheet title replaces this flow title, so this copy will not show.', code: 'form_flow_title_ignored' });
      const operations = Array.isArray(flow.operations) ? flow.operations.filter(isRecord) : [];
      const submit = isRecord(flow.submit) ? flow.submit : undefined;
      const submitOperation = operations.find(operation => operation.id === submit?.operation);
      if (submitOperation && submitOperation.idempotencyKey === undefined) warnings.push({
        pointer: `${flowPointer}/operations/${operations.indexOf(submitOperation)}/idempotencyKey`,
        message: 'The submit operation has no idempotency key. Add one if its service accepts an idempotency field.',
        code: 'form_flow_submit_without_idempotency',
      });
      operations.forEach((operation, index) => {
        if (typeof operation.service !== 'string') return;
        if (options.serviceNames && !options.serviceNames.has(operation.service)) warnings.push({
          pointer: `${flowPointer}/operations/${index}/service`, message: `Home Assistant does not list ${operation.service}. Check the service name before publishing.`,
          code: 'form_flow_service_unknown',
        });
        warnings.push({ pointer: `${flowPointer}/operations/${index}/service`,
          message: `Preview simulates ${operation.service}; it does not change the house.`, code: 'form_flow_mutating_preview' });
      });
    }
    for (const [key, child] of Object.entries(value)) visit(child, `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`, modal);
  };
  const draft = document as CompositionDocument;
  draft.pages?.forEach((page, index) => visit(page.components, `/document/pages/${index}/components`, false));
  draft.modals?.forEach((modal, index) => visit(modal.components, `/document/modals/${index}/components`, true));
  draft.levels?.forEach((level, index) => visit(level.components, `/document/levels/${index}/components`, false));
  draft.componentLibrary?.forEach((entry, index) => visit(entry.node, `/document/componentLibrary/${index}/node`, false));
  return warnings;
}

/** Every warning in a document, with the pointer of the offending action. Pass the `target` build to add the "Needs a newer app" lints. */
export function compositionWarnings(document: unknown, options: WarningOptions = {}): CompositionWarning[] {
  const warnings: CompositionWarning[] = [];
  const walk = (value: unknown, pointer: string, noConfirmation = false) => {
    if (Array.isArray(value)) { value.forEach((item, index) => walk(item, `${pointer}/${index}`, noConfirmation)); return; }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (record.type === 'sequence' && Array.isArray(record.steps)) {
      let seenConfirm = noConfirmation;
      record.steps.forEach((step, index) => {
        if (step && typeof step === 'object' && step.type === 'confirm' && step.when === undefined) seenConfirm = true;
        walk(step, `${pointer}/steps/${index}`, seenConfirm);
      });
      for (const [key, child] of Object.entries(record)) if (key !== 'steps') walk(child, `${pointer}/${key}`, noConfirmation);
      return;
    }
    if (record.type === 'call-service') warnings.push(...callServiceWarnings(record, pointer, !noConfirmation));
    // A choose or map case with an empty Otherwise text (a Logic Template's count cases write one).
    warnings.push(...emptyOtherwiseWarnings(record, pointer));
    // A map whose buttons do not all fit a family: a note, never a refusal (the app puts the rest behind More).
    if (record.type === 'picture-surface' && record.props && typeof record.props === 'object' && 'controls' in record.props && Array.isArray(record.props.controls))
      for (const message of overflowNotices({ controls: record.props.controls as never, height: 300 })) warnings.push({ pointer: `${pointer}/controls`, message });
    // A dial control (`sh.dial-control@1`): the notes that need no house (a stopper with no value, a rim under 3 to 1, a first stopper above the second).
    if (record.type === 'dial-control' && record.props && typeof record.props === 'object' && 'range' in record.props && 'stoppers' in record.props)
      warnings.push(...dialControlWarnings(record as unknown as Parameters<typeof dialControlWarnings>[0], pointer));
    const props = record.props as Record<string, unknown> | undefined;
    const swipe = props?.swipe as Record<string, unknown> | undefined;
    const follow = (swipe?.follow ?? props?.follow) as { mode?: unknown; targets?: unknown } | undefined;
    if (follow?.mode === 'none' && Array.isArray(follow.targets) && follow.targets.length)
      warnings.push({ pointer: `${pointer}/props/${swipe?.follow ? 'swipe/' : ''}follow/mode`, code: 'follow_unused_mode', message: 'No Follow keeps linked controls saved without moving them.' });
    const policy = swipe?.commit ?? props?.commit ?? record.commit;
    for (const [key, child] of Object.entries(record)) {
      if (record.axis !== undefined && (key === 'action' || key === 'zeroAction') && pointer.endsWith('/swipe')) { walk(child, `${pointer}/${key}`, true); continue; }
      const event = key === 'onDragChange' || key === 'onRelease';
      const nonrelease = (record.type === 'state-tile' || record.type === 'dial-control' || record.type === 'bound-control' || record.axis === 'horizontal' || record.axis === 'vertical') && policy !== undefined && policy !== 'release';
      const primary = key === 'action' || key === 'zeroAction' || (key === 'stoppers' && record.type === 'dial-control');
      walk(child, `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`, noConfirmation || event || (Boolean(nonrelease) && primary));
    }
  };
  walk(document, '/document');
  if (document && typeof document === 'object' && Array.isArray((document as CompositionDocument).pages)) {
    warnings.push(...formFlowWarnings(document, options));
    if (options.target) warnings.push(...chromeCapabilityWarnings(document as CompositionDocument, options.target));
  }
    if (options.target && !options.target.includes(CONTINUOUS_COMMIT_CAPABILITY)) {
      const walkCommit = (value: unknown, at: string) => {
        if (Array.isArray(value)) { value.forEach((child, index) => walkCommit(child, `${at}/${index}`)); return; }
        if (!value || typeof value !== 'object') return;
        const item = value as Record<string, unknown>, props = item.props as Record<string, unknown> | undefined, swipe = props?.swipe as Record<string, unknown> | undefined;
        const policy = swipe?.commit ?? props?.commit;
        if ((item.type === 'state-tile' || item.type === 'dial-control' || item.type === 'bound-control') && ((policy !== undefined && policy !== 'release') || (swipe?.onDragChange !== undefined || swipe?.onRelease !== undefined || item.onDragChange !== undefined || item.onRelease !== undefined) || (item.type === 'bound-control' && (props?.range !== undefined || props?.format !== undefined) && props?.kind === 'slider')))
          warnings.push({ pointer: at, capability: CONTINUOUS_COMMIT_CAPABILITY, message: 'Continuous controls need a newer app. Use When Released and remove the drag events and slider range or format.' });
        for (const [key, child] of Object.entries(item)) walkCommit(child, `${at}/${key}`);
      };
      walkCommit(document, '/document');
    }
    if (options.target && !options.target.includes(CONTINUOUS_FOLLOW_CAPABILITY)) {
      const walkFollow = (value: unknown, at: string) => {
        if (Array.isArray(value)) { value.forEach((child, index) => walkFollow(child, `${at}/${index}`)); return; }
        if (!value || typeof value !== 'object') return;
        for (const [key, child] of Object.entries(value)) {
          if (key === 'follow') warnings.push({ pointer: `${at}/${key}`, capability: CONTINUOUS_FOLLOW_CAPABILITY, message: 'Linked controls need a newer app. Remove the linked controls to publish to this build.' });
          walkFollow(child, `${at}/${key}`);
        }
      };
      walkFollow(document, '/document');
    }
  return warnings;
}
