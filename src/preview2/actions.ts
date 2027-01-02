import type { CompositionActionSlot, CompositionDocument } from '../shared/composition/schema';
import { asksFirst, resolveAction } from '../shared/composition/evaluator';
import { acceptsLocalValue } from '../shared/composition/shell';
import type { Json } from '../shared/types';
import { alertOf, type AlertSpec } from './alert';
import { evaluateOperand } from './evaluate';
import { isNavAction, type NavAction } from './navigation';
import { applyCall, applyLocal, applyOptimistic, createEnvironment, shownEntity, type House, type OptimisticState, type Overlay, type ResolvedCall, resolveCall } from './projections';
import { fitsParameter, parameterDefaults } from '../shared/composition/present-action';

/** What an action does in the preview. Every field is optional: an action the preview does not simulate plans nothing. */
export interface ActionPlan {
  /** A navigation action for the reducer. */
  nav?: NavAction;
  /** The overlay after a simulated change, only when it differs from the one passed in. */
  overlay?: Overlay;
  /** The declared states in `overlay` that go back by themselves when nothing confirms them. */
  held?: OptimisticState[];
  /** The line for the Checks pill, such as `Kitchen light: turn on`. */
  simulated?: string;
  kind?: 'simulate-http';
  simulateHttp?: string;
  /** The resolved call behind `simulated`, handed to `deliverCall` (which only ever simulates it). */
  call?: ResolvedCall;
  /** The alert to show first, when the action asks first. Nothing else is planned until it is confirmed. */
  confirm?: AlertSpec;
}
/** What planning needs from the document and the house. */
export interface ActionInput {
  document: Pick<CompositionDocument, 'dataSources' | 'localState'>;
  house: House;
  overlay: Overlay;
  /** The new value of the control that sent the action. */
  control?: Json;
  /** The new value of each stopper of a dial control, by id (`control` with a `stopper`). */
  controlValues?: Record<string, Json>;
  /** The person already answered the alert: plan the action itself. */
  confirmed?: boolean;
  /** The cell of a repeat the action is in: `item` and `index` read it. */
  scope?: { item: Json; index: number };
  presentArgs?: Readonly<Record<string, Json>>;
}

/** `turn_on` as "turn on". */
const serviceWords = (service: string) => service.replace(/_/g, ' ');
const domainWords = (domain: string) => { const text = domain.replace(/_/g, ' '); return text.charAt(0).toUpperCase() + text.slice(1); };

/**
 * The line for a simulated call, in words: the entity's friendly name and what happened to it ("Kitchen light: toggle").
 * Several entities read "Kitchen light and 2 more: turn off"; a call with no entity reads "Light: turn on".
 */
export function callSummary(call: ResolvedCall, house: House, overlay: Overlay): string {
  const names = call.entityIds.map(id => shownEntity(house, overlay, id)?.name || domainWords(id.split('.').slice(1).join(' ').replace(/_/g, ' ') || id));
  const who = names.length === 0 ? domainWords(call.domain) : names.length === 1 ? names[0] : `${names[0]} and ${names.length - 1} more`;
  return `${who}: ${serviceWords(call.service)}`;
}
const summary = (call: ResolvedCall, input: ActionInput) => callSummary(call, input.house, input.overlay);

/**
 * Plans what a Use-mode action does. A `call-service` resolves its operands through `resolveCall` and lays the result over
 * the house with `applyCall`; a power `domain` action toggles its source's entity the same way; `set-local` writes the scene
 * value if the field accepts it. Nothing here calls a real service.
 */
export function planAction(slot: CompositionActionSlot, input: ActionInput, delay = false): ActionPlan {
  const env = createEnvironment(input.document, input.house, input.overlay, input.control, undefined, input.presentArgs);
  if (input.controlValues) env.controlValues = input.controlValues;
  if (input.scope) { env.item = input.scope.item; env.index = input.scope.index; }
  // An action chosen by rule runs the case that holds now; a rule that is stalled, or whose answer is `none`, runs nothing (`sh.action-rules@1`).
  const action = resolveAction(slot, env);
  if (!action) return {};
  if (isNavAction(action)) {
    if (action.type !== 'present') return {nav:action as NavAction};
    const target = 'modals' in input.document ? (input.document as CompositionDocument).modals.find(modal => modal.id === action.modalId) : undefined;
    const args: Record<string,Json> = parameterDefaults(target?.parameters);
    for (const [name,operand] of Object.entries(action.arguments)) {
      const answer = evaluateOperand(operand,env);
      if (answer.status !== 'value' || answer.value === null) {
        if (target?.parameters?.[name] && !target.parameters[name].optional && target.parameters[name].default === undefined) return {simulated:`Argument ${name} is unavailable`};
        continue;
      }
      if (target?.parameters?.[name] && !fitsParameter(answer.value,target.parameters[name])) return {simulated:`Argument ${name} is unavailable`};
      args[name] = answer.value;
    }
    for (const [name,parameter] of Object.entries(target?.parameters ?? {})) if (!parameter.optional && parameter.default === undefined && !Object.hasOwn(args,name)) return {simulated:`Argument ${name} is unavailable`};
    const nav = { ...action, frozen: args };
    if (!input.confirmed && 'confirmation' in action && action.confirmation && typeof action.confirmation === 'object') {
      const confirmation = action.confirmation as { type: string; title?: string; message?: string; confirmLabel?: string; cancelLabel?: string; destructive?: boolean; when?: Parameters<typeof asksFirst>[0] };
      const confirm = alertOf(confirmation);
      if (confirm && asksFirst(confirmation.when, env)) return { nav, confirm };
    }
    return { nav };
  }
  // An action that asks first plans only the alert; a `policy` confirmation is the app's own decision and shows none. A `when` that does not hold
  // holds the question back; one that cannot be answered asks (`sh.confirm-when@1`).
  if (!input.confirmed && (action.type === 'call-service' || action.type === 'domain' || action.type === 'http-request')) {
    const alert = alertOf(action.confirmation);
    if (alert && asksFirst(action.confirmation?.type === 'additional' ? action.confirmation.when : undefined, env)) return { confirm: alert };
  }
  switch (action.type) {
    case 'player': return { simulated: `Player: ${action.command}` };
    case 'http-request': return { kind: 'simulate-http', simulated: `HTTP request: ${action.requestId}`, simulateHttp: action.requestId };
    case 'call-service': {
      const resolved = resolveCall(action, env);
      if (!resolved) return {};
      if (delay) return { simulated: summary(resolved, input), call: resolved };
      const { overlay: next, held } = applyOptimistic(input.house, input.overlay, applyCall(input.house, input.overlay, resolved), action, env);
      return { simulated: summary(resolved, input), call: resolved, overlay: next === input.overlay ? undefined : next, ...(held.length ? { held } : {}) };
    }
    case 'domain': {
      const source = input.document.dataSources.find(item => item.id === action.sourceId);
      if (source?.kind !== 'model' || source.model !== 'bedroom-provider@1' || source.inputs.kind !== 'bed-side') return {};
      const found = env.read(source.id, ['entityId']);
      if (found.status !== 'value' || typeof found.value !== 'string') return {};
      const current = env.read(source.id, ['isOn']);
      const call: ResolvedCall = { domain: found.value.split('.')[0], service: current.status === 'value' && current.value === true ? 'turn_off' : 'turn_on', entityIds: [found.value], data: {} };
      const next = delay ? undefined : applyCall(input.house, input.overlay, call);
      return { simulated: summary(call, input), call, overlay: next === input.overlay ? undefined : next };
    }
    case 'set-local': {
      const field = input.document.localState?.find(item => item.id === action.stateId);
      if (!field || !acceptsLocalValue(field, action.value)) return {};
      return { overlay: applyLocal(input.overlay, action.stateId, action.value) };
    }
    default: return {};
  }
}
