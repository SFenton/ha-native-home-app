import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import type { CompositionActionSlot, CompositionDocument } from '../shared/composition/schema';
import type { Json } from '../shared/types';
import { httpCaptureVersion, subscribeHttpCapture } from '../shared/http-preview';
import { planAction, type ActionPlan } from './actions';
import { AlertOverlay } from './AlertOverlay';
import type { AlertSpec } from './alert';
import { DeviceFrame, STAGE_PADDING, useAutoFit } from './DeviceFrame';
import { usePreviewClock, useReadsSecondClock } from './clock';
import { applyCall, createEnvironment, localValue, shownEntity, type House, type Overlay } from './projections';
import { evaluateOperand } from './evaluate';
import { resolveAction } from '../shared/composition/evaluator';
import { attributeOf } from './projections';
import { buildDocumentIndex, type SelectionKey } from './model';
import { activeArguments, currentSurface, initialNav, navigateTo, openedPage, reduceNavigation, sameSurface, tabStack, type NavAction, type NavState, type NavSurface } from './navigation';
import { prunePageVisits, recordPageVisit } from '../shared/composition/page-visits';
import { apiUrl } from '../api';
import { createPreviewActionEngine, deliverCall, type ActionOutcomeMode } from './action-executor';
import { ActionToast } from './ActionToast';
import { ChooseSheetOverlay } from './ChooseSheetOverlay';
import type { ActionToastOffer } from '../shared/composition/action-engine';
import type { ActionStep } from '../shared/composition/action-schema';
import type { LiveHouse } from './live-house';
import { RenderCtx, type RenderContext, type StatePreview } from './render-context';
import type { ItemScope, UseRecords } from './flow-records';
import type { FormFlowSampleVariant } from '../workspace2/flow-form/sampleVariants';
import type { FlowHost } from '../shared/composition/form-flow-engine';
import { Screen } from './Screen';
import { SelectionLayer } from './SelectionLayer';
import { createSelectionStore } from './selection-store';
import { ComponentLibraryContext, OpenTemplateContext, previewSources } from './component-library';
import { libraryById } from '../shared/composition/components';
import { poseOfWindow, previewWindows, radiiCss, type PreviewWindow } from './windows';
import { DuoRig, type ScreenCopy } from './DuoRig';
import { footprintOf } from './rig-geometry';
import { useFoldToken, useReducedMotion } from './fold-motion';
import { markTitle, useUseMarker } from './use-marker';
import { useRepeatMark } from './repeat-marker';
import { PreviewInkContext, type PreviewInk } from './ink';
import { markPerson } from './grid-groups';
import { refreshFlow, rememberedRows, subscribeSourcePublishes } from '../workspace2/data/liveRun';
import { recordsSessionKey } from '../workspace2/data/useRecords';
import { splitGeometry } from './split';
import { FlowAnswers } from './FlowAnswers';
import './preview2.css';
import './duo-rig.css';
import './text-size.css';

/** The text scale from which the simulator counts as one of the largest sizes (the last step of the Studio's text control). */
const LARGEST_TEXT = 1.42;
const runtimeDocument = (document: CompositionDocument): CompositionDocument => ({ ...document, dataSources: previewSources(document) });

export { previewWindows, type PreviewWindow };
/** A page, a presented sheet, or a level shown in its sheet (`sheetId`). */
export type PreviewSurface = NavSurface;

/** Props of {@link Preview2}. See `build/design/studio-ux/preview2-contract.md`. */
export interface Preview2Props {
  /** The last document that compiled. */
  document: CompositionDocument;
  mode: 'edit' | 'use';
  /** The page (or presented sheet) shown. */
  surface: PreviewSurface;
  /** Use navigation, and tab taps in Edit. */
  onSurfaceChange(next: PreviewSurface): void;
  selection?: SelectionKey;
  /** Edit only. Esc selects the parent, then undefined. */
  onSelect(next: SelectionKey | undefined): void;
  window: PreviewWindow;
  /** False on narrow widths: full width, top corners rounded. */
  bezel: boolean;
  /** From `useHouseStates`; undefined while loading. Ignored when `live` is given. */
  house?: House;
  /**
   * The house as per-entity boxes (`useHouseStates().live`). Given, the preview draws from it and a change to one entity draws
   * only the nodes that read that entity; it never draws the page again for a change of state.
   */
  live?: LiveHouse;
  overlay: Overlay;
  /** Simulated calls and `set-local` in Use. */
  onOverlayChange(next: Overlay): void;
  /** For example `Kitchen light: turn on`. */
  onSimulatedCall?(summary: string): void;
  /** Scrolls this node into view. */
  revealKey?: SelectionKey;
  /** Edit: the link badge of a template place opens the template in the editor. */
  onOpenTemplate?(componentId: string): void;
  /** The piece the Repeated Pieces proposal is about: a dashed outline and a tag ("1 of 14"). */
  repeatMark?: { key: SelectionKey; label: string };
  /** Pixels covered by a narrow sheet; the revealed node stays above them. */
  bottomInset?: number;
  /** The text size simulated, as a fraction of the app's default (the simulator's Smaller Text and Larger Text); 1 when absent. */
  textScale?: number;
  deviceDelay?: number;
  deviceEcho?: { mode: 'delay' | 'ramp'; delayMs: number };
  /** The Studio's Appearance setting when it is Light or Dark: a sheet that declares `system` is drawn in it. Absent when the Studio follows the system. */
  appearance?: 'light' | 'dark';
  /** Overrides the shared workspace ink. Without a provider, the shipped primary default is used (`tile-ink-gate.ts`). */
  ink?: PreviewInk;
  /** Canned form-flow answers supplied by an explicit fixture or host, never selected by node id. */
  formFlowSamples?: Readonly<Record<string, readonly FormFlowSampleVariant[]>>;
  formFlowHttp?: FlowHost['http'];
  /** Runs the flow of a source and gives its records, for `repeat` (`sh.repeat@1`). Absent: a repeat draws its placeholder. A hook, so it must not change between renders. */
  records?: UseRecords;
  /** An alert to draw over the screen as a preview (Edit): the words of the Ask First page while a field has focus. */
  alert?: AlertSpec;
  /** The state forced on the selected state tile in Edit. */
  statePreview?: StatePreview;
  /** Reads a vacuum map camera's PNG for the live map (`RenderContext.mapPicture`); without it the map is a schematic. */
  mapPicture?: RenderContext['mapPicture'];
  entityPicture?: RenderContext['entityPicture'];
  staticPicture?: RenderContext['staticPicture'];
  httpConnected?: boolean;
  streamPhase?: string;
  scheduleRequest?: RenderContext['scheduleRequest'];
  actionOutcome?: ActionOutcomeMode;
}

const loadingHouse: House = {};

/** Moves a scroller, smoothly unless motion is reduced. */
function scrollTo(scroller: HTMLElement, top: number) {
  const smooth = typeof matchMedia === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  else scroller.scrollTop = top;
}

/**
 * The Studio 2.0 preview: the app's pages, header, floating tab bar and sheets drawn from the validated document, with the
 * app's own dark look under `.sh-` classes. Edit selects what is clicked; Use navigates and simulates calls, never reaching a
 * real service. It never fetches: data arrives through `house` and `overlay`.
 */
export default function Preview2(props: Preview2Props) {
  const ink = useContext(PreviewInkContext);
  const { document, mode, surface, window: win, bezel, live, overlay, selection, revealKey, bottomInset = 0 } = props;
  const house = live ? live.house : props.house;
  const index = useMemo(() => buildDocumentIndex(document), [document]);

  // Navigation: the surface prop is the shell's choice; Use moves on its own and reports where it went.
  const [nav, setNav] = useState<NavState>(() => navigateTo(document, initialNav(document), surface, mode === 'edit'));
  const [seen, setSeen] = useState(surface);
  if (!sameSurface(seen, surface)) {
    setSeen(surface);
    if (!sameSurface(currentSurface(document, nav), surface)) setNav(navigateTo(document, nav, surface, mode === 'edit'));
  }
  const latest = useRef({ ...props, nav });
  latest.current = { ...props, nav };
  const completionTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const echoTimers = useRef(new Map<string, Set<ReturnType<typeof setTimeout>>>());
  const echoPrevious = useRef(new Map<string, number>());
  const [toast, setToast] = useState<ActionToastOffer>();
  const [failure, setFailure] = useState<string>();
  const [choose, setChoose] = useState<{ step: Extract<ActionStep, { type: 'choose-sheet' }>; message?: string; resolve(value?: string): void }>();
  const executor = useRef<ReturnType<typeof createPreviewActionEngine> | undefined>(undefined);
  const execution = useRef<{ control?: Json; controlValues?: Record<string, Json>; scope?: ItemScope; sender?: string; presentationId?: number; frameIndex?: number }>({});
  const recordRows = useRef(new Map<string, readonly Json[]>());
  const refreshes = useRef(new Map<string, () => Promise<void>>());
  const declarations = useRef(new Map<string, number>());
  const [revision, setRevision] = useState(0);
  useEffect(() => { setRevision(value => value + 1); }, [document]);
  useEffect(() => () => {
    for (const timer of completionTimers.current) clearTimeout(timer);
    for (const timers of echoTimers.current.values()) for (const timer of timers) clearTimeout(timer);
  }, []);
  /** Lays a plan's change over the house, and takes each declared state off again after its time. */
  const lay = useCallback((plan: ActionPlan) => {
    if (!plan.overlay) return;
    const write = (overlay: Overlay) => { latest.current = { ...latest.current, overlay }; latest.current.onOverlayChange(overlay); };
    write(plan.overlay);
  }, []);
  const commit = useCallback((next: NavState) => {
    const from = latest.current;
    if (next === from.nav) return;
    latest.current = { ...from, nav: next };
    setNav(next);
    const before = currentSurface(from.document, from.nav), after = currentSurface(from.document, next);
    const page = openedPage(from.document, from.nav, next);
    if (from.mode === 'use' && page && from.document.dataSources.some(source => source.kind === 'model' && source.model === 'app-state@1' && source.inputs.topic === 'page-visits')) {
      const overlay = { ...from.overlay, visits: recordPageVisit(prunePageVisits(from.overlay.visits ?? {}, from.document.pages.map(page => page.id)), page) };
      latest.current = { ...latest.current, overlay };
      from.onOverlayChange(overlay);
    }
    if (!sameSurface(before, after)) { if (before.kind === 'modal' && from.overlay.streams) { const streams = Object.fromEntries(Object.entries(from.overlay.streams).map(([id, state]) => [id, { ...state, muted: true }])); const overlay = { ...latest.current.overlay, streams }; latest.current = { ...latest.current, overlay }; from.onOverlayChange(overlay); } from.onSurfaceChange(after); }

  }, []);
  useEffect(() => {
    if (mode !== 'use' || !document.dataSources.some(source => source.kind === 'model' && source.model === 'app-state@1' && source.inputs.topic === 'page-visits')) return;
    const current = latest.current, surface = currentSurface(document, current.nav);
    if (surface.kind !== 'page' || current.overlay.visits?.[surface.id]) return;
    const overlay = { ...current.overlay, visits: recordPageVisit(prunePageVisits(current.overlay.visits ?? {}, document.pages.map(page => page.id)), surface.id) };
    latest.current = { ...current, overlay };
    current.onOverlayChange(overlay);
  }, [mode, document]);
  const ensureExecutor = useCallback(() => {
    const get = () => latest.current;
    if (!executor.current) executor.current = createPreviewActionEngine({
      mode: () => get().actionOutcome ?? 'auto', onChange: () => setRevision(value => value + 1),
      environment: () => { const current = execution.current; const env = createEnvironment(runtimeDocument(get().document), get().live?.house ?? get().house ?? loadingHouse, { ...get().overlay, optimistic: executor.current?.store }, current.control); if (current.scope) { env.item = current.scope.item; env.index = current.scope.index; } if (current.controlValues) env.controlValues = current.controlValues; return env; },
      liveEnvironment: () => { const current = execution.current; const env = createEnvironment(runtimeDocument(get().document), get().live?.house ?? get().house ?? loadingHouse, { entities: {}, local: {} }, current.control); if (current.scope) { env.item = current.scope.item; env.index = current.scope.index; } return env; },
      target: id => { const source = previewSources(get().document).find(item => item.id === id); return source?.kind === 'ha-entity' && source.entityId.type === 'literal' ? source.entityId.value : id.includes('.') ? id : undefined; },
      rows: id => recordRows.current.get(id) ?? rememberedRows(id),
      pipelineKey: id => { const current = get(), sources = previewSources(current.document), source = sources.find(item => item.id === id); return source?.kind === 'model' && source.model === 'pipeline@1' ? recordsSessionKey(id, source.inputs, sources, execution.current.presentationId, execution.current.frameIndex) : id; },
      refresh: target => { const id = target.sourceId ?? target.providerId; return id ? refreshes.current.get(id)?.() ?? refreshFlow(id) : Promise.resolve(); },
      field: id => get().document.localState?.find(field => field.id === id),
      local: id => localValue(get().document, get().overlay, id)?.value, setLocal: (id, value) => { const current = get(); if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') current.onOverlayChange({ ...current.overlay, local: { ...current.overlay.local, [id]: { type: typeof value, value } as import('../shared/composition/shell').LocalValue } }); },
      navigate: nav => { if (nav.type === 'back' || nav.type === 'dismiss') commit(reduceNavigation(get().document, get().nav, nav, execution.current.sender)); else if (nav.type === 'push' || nav.type === 'present' || nav.type === 'select-tab' || nav.type === 'dismiss-then-push') commit(reduceNavigation(get().document, get().nav, nav as NavAction, execution.current.sender)); },
      confirm: (step, message) => new Promise(resolve => setPending({ alert: { title: step.title, message, confirmLabel: step.confirmLabel, cancelLabel: 'Cancel', destructive: step.destructive }, then: () => resolve(true), onComplete: ok => resolve(ok) })),
      choose: (step, message) => new Promise(resolve => setChoose({ step, message, resolve })),
      player: async (sourceId, command) => { const current = get(); const previous = current.overlay.streams?.[sourceId] ?? {}; current.onOverlayChange({ ...current.overlay, streams: { ...current.overlay.streams, [sourceId]: { ...previous, ...(command === 'mute' || command === 'unmute' ? { muted: command === 'mute' } : command === 'start-pip' || command === 'stop-pip' ? { pipActive: command === 'start-pip' } : command === 'save-frame' ? { snapshotState: 'saved' } : { phase: 'connecting' }) } } }); return { state: 'succeeded' }; },
      failure: message => { setFailure(message); setTimeout(() => setFailure(undefined), 4000); },
      onCall: (call, id) => {
        if (id.startsWith('plain:')) return;
        const current = get(), house = current.live?.house ?? current.house ?? loadingHouse;
        if (!call.entityIds.length) return;
        const overlay = applyCall(house, current.overlay, call);
        if (overlay !== current.overlay) lay({ overlay });
        const store = executor.current?.store;
        for (const id of call.entityIds) for (const layer of store?.entityLayers(id) ?? []) {
          if (layer.target.type !== 'entity') continue;
          const entity = shownEntity(house, overlay, id);
          if (layer.target.path.length === 1 && layer.target.path[0] === 'state' && entity) store?.live(layer.target, entity.state);
        }
        current.onSimulatedCall?.(`${call.domain}.${call.service}`);
      },
    });
    return executor.current;
  }, [commit]);
  // Use mode: an action that asks first waits for the person's answer to the alert.
  const [pending, setPending] = useState<{ action?: CompositionActionSlot; nav?: NavAction; control?: Json; controlValues?: Record<string, Json>; scope?: ItemScope; sender?: string; alert: AlertSpec; then?: () => void; onComplete?: (ok: boolean) => void }>();
  const execute = useCallback((action: CompositionActionSlot, control: Json | undefined, confirmed: boolean, scope?: ItemScope, controlValues?: Record<string, Json>, sender?: string, onComplete?: (ok: boolean) => void) => {
    const now = latest.current;
    if (now.mode !== 'use') { onComplete?.(true); return; }
    const sheet = now.nav.sheets.find(item => item.modalId === (now.surface.kind === 'page' ? '' : now.surface.sheetId ?? now.surface.id));
    execution.current = { control, controlValues, scope, sender, presentationId: scope?.presentationId ?? sheet?.id, frameIndex: scope?.frameIndex ?? (sheet ? Math.max(0, sheet.pages.indexOf(now.surface.id)) : 0) };
    const document = runtimeDocument(now.document);
    const environment = createEnvironment(document, now.live?.house ?? now.house ?? loadingHouse, now.overlay, control);
    if (controlValues) environment.controlValues = controlValues;
    if (scope) { environment.item = scope.item; environment.index = scope.index; }
    const leaf = resolveAction(action, environment);
    if (leaf?.type === 'player') { const previous = now.overlay.streams?.[leaf.sourceId] ?? {}; const command = leaf.command; const streams = { ...now.overlay.streams, [leaf.sourceId]: { ...previous, ...(command === 'mute' || command === 'unmute' ? { muted: command === 'mute' } : command === 'start-pip' || command === 'stop-pip' ? { pipActive: command === 'start-pip' } : command === 'save-frame' ? { snapshotState: 'saved' } : { phase: 'connecting' }) } }; lay({ overlay: { ...now.overlay, streams } }); onComplete?.(true); return; }
    if (leaf?.type === 'sequence' || leaf?.type === 'call-service' || leaf?.type === 'domain') {
      const runtime = ensureExecutor();
      if (leaf.type === 'sequence') {
        const key = sender ?? 'sequence';
        void runtime.engine.sequence(leaf, { controlKey: key, visualSite: key.split('#')[0], toast: setToast }).then(outcome => onComplete?.(outcome.state === 'succeeded'));
        return;
      }
    }
    const delay = onComplete ? (now.deviceDelay ?? 0) : 0;
    const echo = onComplete ? now.deviceEcho : undefined;
    const plan = planAction(action, { document, house: now.live?.house ?? now.house ?? loadingHouse, overlay: now.overlay, control, controlValues, confirmed, scope, presentArgs: activeArguments(now.document, now.nav) }, delay > 0 || Boolean(echo));
    if (plan.confirm) { setPending({ action, nav: plan.nav, control, controlValues, scope, sender, alert: plan.confirm, onComplete }); return; }
    markPerson();
    if (leaf?.type === 'http-request' && plan.kind === 'simulate-http') {
      void ensureExecutor().engine.http(leaf, { controlKey: sender ?? leaf.requestId, visualSite: sender ?? leaf.requestId });
    }
    if (plan.call) {
      const call = plan.call;
      const overlay = now.overlay, house = now.live?.house ?? now.house ?? loadingHouse;
      const env = createEnvironment(document, house, overlay, control);
      if (controlValues) env.controlValues = controlValues;
      if (scope) { env.item = scope.item; env.index = scope.index; }
      const resolved = resolveAction(action, env), authored = resolved?.type === 'call-service' ? resolved : undefined;
      const next = applyCall(house, overlay, call);
      if (!delay && !echo) lay({ overlay: next === overlay ? undefined : next });
      if (executor.current) {
        const target: Record<string, Json> = {};
        for (const [name, operand] of Object.entries(authored?.target ?? {})) if (operand) { const found = evaluateOperand(operand, env); if (found.status === 'value') target[name] = found.value; }
        if (call.entityIds.length && !target.entity_id) target.entity_id = call.entityIds.length === 1 ? call.entityIds[0] : call.entityIds;
        const optimistic = authored?.optimistic?.filter(entry => 'target' in entry || delay > 0 || echo || plan.held?.some(held => { const value = env.read(entry.sourceId, ['entityId']); return value.status === 'value' && value.value === held.entityId; }) || call.entityIds.some(id => { const value = env.read(entry.sourceId, ['entityId']); return value.status === 'value' && value.value === id; }));
        const key = sender ?? `${call.domain}.${call.service}`;
        void executor.current.engine.call({ id: `plain:${call.domain}.${call.service}`, domain: call.domain, service: call.service, target: Object.keys(target).length ? target : undefined, data: call.data, response: false, timeoutMs: authored?.timeoutSeconds === undefined ? undefined : authored.timeoutSeconds * 1000, optimistic }, { controlKey: key, visualSite: key.includes('/check') || key.includes('/swipe/') ? key : key.split('#')[0], policy: control !== undefined ? 'latest' : 'ignore', environment: env });
      }
      deliverCall(call);
    } else lay(plan);
    if (plan.simulated) now.onSimulatedCall?.(plan.simulated);
    if (plan.nav) commit(reduceNavigation(now.document, latest.current.nav, plan.nav, sender, Boolean(splitGeometry(now.window))));
    if (plan.call && (delay || echo)) {
      const call = plan.call;
      const apply = (value: Json | undefined) => {
        const current = latest.current;
        const input = { document: runtimeDocument(current.document), house: current.live?.house ?? current.house ?? loadingHouse, overlay: current.overlay, control: value, controlValues, confirmed, scope };
        const next = planAction(action, input);
        if (next.call) lay({ overlay: applyCall(input.house, input.overlay, next.call) });
      };
      const site = call.entityIds.join(',') || `${call.domain}.${call.service}`;
      for (const timer of echoTimers.current.get(site) ?? []) clearTimeout(timer);
      echoTimers.current.delete(site);
      if (echo) {
        const timers = new Set<ReturnType<typeof setTimeout>>();
        echoTimers.current.set(site, timers);
        const target = typeof control === 'number' ? control : typeof call.data.control === 'number' ? call.data.control : undefined;
        const previous = echoPrevious.current.get(site);
        if (target !== undefined) echoPrevious.current.set(site, target);
        const schedule = (at: number, value: Json | undefined) => {
          const timer = setTimeout(() => { timers.delete(timer); if (!timers.size && echoTimers.current.get(site) === timers) echoTimers.current.delete(site); apply(value); }, at);
          timers.add(timer);
        };
        if (echo.mode === 'ramp' && previous !== undefined && target !== undefined) {
          if (echo.delayMs > 150) schedule(delay + 150, previous + (target - previous) * 0.35);
          if (echo.delayMs > 350) schedule(delay + 350, previous + (target - previous) * 0.65);
        }
        schedule(delay + echo.delayMs, control);
      }
      if (delay) {
        const timer = setTimeout(() => { completionTimers.current.delete(timer); if (!echo) apply(control); onComplete?.(true); }, delay);
        completionTimers.current.add(timer);
      } else { if (!echo) apply(control); onComplete?.(true); }
    } else onComplete?.(true);
  }, [commit, lay, ensureExecutor]);
  /** Navigation that Edit keeps live: Back in the sheet's bar and rail steps out of a level. Everything else in Edit selects. */
  const navigate = useCallback((action: NavAction) => commit(reduceNavigation(latest.current.document, latest.current.nav, action, undefined, Boolean(splitGeometry(latest.current.window)))), [commit]);
  const run = useCallback((action: CompositionActionSlot, control?: Json, scope?: ItemScope, controlValues?: Record<string, Json>, sender?: string) => execute(action, control, false, scope, controlValues, sender), [execute]);
  const dispatch = useCallback((action: CompositionActionSlot, control?: Json, scope?: ItemScope, controlValues?: Record<string, Json>, onComplete?: (ok: boolean) => void, sender?: string) => execute(action, control, false, scope, controlValues, sender, onComplete), [execute]);
  const declare = useCallback((site: string, id: string, value: string, revertMs: number) => {
    const store = ensureExecutor().store, current = latest.current, house = current.live?.house ?? current.house ?? loadingHouse;
    const generation = (declarations.current.get(site) ?? 0) + 1; declarations.current.set(site, generation);
    store.commit({ target: { type: 'entity', id, path: ['state'] }, owner: { visualSite: site, controlKey: site, generation }, value, revertMs, clearOn: 'liveChange', holdMs: 1000 }, house.states?.get(id)?.state);
  }, [ensureExecutor]);
  const answer = (confirmed: boolean) => {
    const held = pending; setPending(undefined);
    if (!held) return;
    if (!confirmed) { held.onComplete?.(false); return; }
    if (held.then) held.then();
    else if (held.nav) { const now = latest.current; commit(reduceNavigation(now.document, latest.current.nav, held.nav, held.sender, Boolean(splitGeometry(now.window)))); held.onComplete?.(true); }
    else if (held.action) execute(held.action, held.control, true, held.scope, held.controlValues, held.sender, held.onComplete);
  };
  const ask = useCallback((alert: AlertSpec, then: () => void) => { if (latest.current.mode === 'use') setPending({ alert, then }); }, []);
  const note = useCallback((summary: string) => latest.current.onSimulatedCall?.(summary), []);
  useEffect(() => { if (props.mode !== 'use') setPending(undefined); }, [props.mode]);

  // What the nodes read. Built from the sources, not the whole document, so an edit to one title leaves it unchanged.
  const store = useMemo(createSelectionStore, []);
  const previous = useRef(new Map<string, boolean>()).current;
  const kept = useRef(new Map<string, unknown>()).current;
  const resolvedHouse = house ?? loadingHouse;
  // The sources the places of a template own are read like any other (`previewSources`).
  const dataSources = useMemo(() => previewSources(document), [document.dataSources, document.pages, document.modals, document.componentLibrary]); // eslint-disable-line react-hooks/exhaustive-deps
  const flows = useMemo(() => dataSources.flatMap(source => source.kind === 'model' && source.model === 'pipeline@1' && source.inputs.request.type !== 'none' && (source.inputs.output.kind === 'record' || source.inputs.output.kind === 'scalar') ? [{ id: source.id, inputs: source.inputs }] : []), [dataSources]);
  // The clock `clock` and `date` operands read; it ticks once a second only while the document reads `now-second` (`sh.countdown@1`).
  const clock = usePreviewClock(useReadsSecondClock(document));
  const displayOverlay = useMemo(() => ({ ...overlay, optimistic: executor.current?.store }), [overlay, executor.current ? revision : 0]);
  const displayHouse = useMemo(() => {
    if (execution.current.control !== 0 || !executor.current?.store || !resolvedHouse.states) return resolvedHouse;
    const states = new Map(resolvedHouse.states);
    for (const [id, entity] of states) for (const layer of executor.current.store.entityLayers(id)) {
      if (layer.target.type === 'entity' && layer.target.path.length === 1 && layer.target.path[0] === 'state' && typeof layer.value === 'string') states.set(id, { ...entity, state: layer.value });
    }
    return { ...resolvedHouse, states };
  }, [resolvedHouse, displayOverlay, revision]);
  const displayLive = useMemo(() => {
    if (!live || displayHouse === resolvedHouse || !displayHouse.states) return live;
    const facade = Object.create(live) as LiveHouse;
    Object.defineProperty(facade, 'states', { value: displayHouse.states });
    return facade;
  }, [live, displayHouse, resolvedHouse]);
  useEffect(() => { if (toast?.site && executor.current?.store.isFailed(toast.site)) setToast(undefined); }, [toast, revision]);
  const clearLive = useCallback((ids?: readonly string[]) => {
    const store = executor.current?.store;
    if (!store || !house?.states) return;
    for (const id of ids ?? house.states.keys()) {
      const entity = house.states.get(id);
      if (!entity) continue;
      for (const layer of store.entityLayers(id)) {
        if (layer.target.type !== 'entity') continue;
        const path = layer.target.path;
        let value: Json | undefined = path.length === 1 && path[0] === 'state' ? entity.state : path[0] === 'attributes' && path[1] ? attributeOf(entity, path[1]) : undefined;
        for (const segment of path.slice(2)) value = value && typeof value === 'object' && !Array.isArray(value) ? value[segment] : undefined;
        if (value !== undefined) store.live(layer.target, value);
      }
    }
  }, [house]);
  useEffect(() => { clearLive(); }, [clearLive, revision]);
  useEffect(() => live?.subscribe(clearLive), [live, clearLive]);
  useEffect(() => subscribeSourcePublishes((source, rows, change, complete) => { recordRows.current.set(source, rows); executor.current?.store.sourcePublished(source, rows, change, complete); }), []);
  const captureVersion = useSyncExternalStore(subscribeHttpCapture, httpCaptureVersion, () => 0);
  const localState = document.localState;
  const env = useMemo(() => createEnvironment({ dataSources, localState }, resolvedHouse, displayOverlay, undefined, clock, undefined, win), [dataSources, localState, resolvedHouse, displayOverlay, clock, captureVersion, win]); // eslint-disable-line react-hooks/exhaustive-deps
  const stateStyles = document.stateStyles;
  const library = useMemo(() => libraryById(document), [document.componentLibrary]);
  const context = useMemo<RenderContext>(() => ({
    mode, env, house: displayHouse, entityPicture: props.entityPicture, staticPicture: props.staticPicture, httpConnected: props.httpConnected, streamPhase: props.streamPhase, overlay: displayOverlay, optimistic: executor.current?.store, declare, run, dispatch, deviceDelay: props.deviceDelay, navigate, store, previous, kept, stateStyles, formFlowSamples: props.formFlowSamples, formFlowHttp: props.formFlowHttp, sources: dataSources, localState, ask, note, statePreview: mode === 'edit' ? props.statePreview : undefined, mapPicture: props.mapPicture, appearance: props.appearance, largeText: (props.textScale ?? 1) >= LARGEST_TEXT, textScale: props.textScale, records: props.records ? { sources: dataSources, use: props.records } : undefined,
    assetUrl: id => { const asset = document.assets.find(item => item.id === id); return asset ? apiUrl(`/native${asset.source.path}`) : undefined; },
    isSelected: slot => {
      const action = resolveAction(slot, env); if (!action) return false;
      if (action.type === 'select-tab') return nav.tabId === action.tabId;
      if (action.type === 'present') return nav.sheets.at(-1)?.modalId === action.modalId;
      if (action.type === 'push') {
        const sheet = nav.sheets.at(-1);
        const stack = sheet ? [sheet.modalId, ...sheet.pages] : tabStack(document, nav);
        const at = typeof action.pageId === 'string' ? stack.indexOf(action.pageId) : -1;
        return at >= 0 && at > stack.indexOf(currentSurface(document, nav).id);
      }
      return false;
    },
    live: displayLive ? { store: displayLive, dataSources } : undefined, scheduleRequest: props.scheduleRequest,
    field: id => localState?.find(item => item.id === id),
    local: id => localValue({ localState }, overlay, id),
  }), [mode, env, displayHouse, displayOverlay, executor.current ? revision : 0, declare, run, dispatch, props.deviceDelay, navigate, store, previous, kept, localState, stateStyles, ask, note, props.statePreview, props.mapPicture, props.entityPicture, props.staticPicture, props.httpConnected, props.streamPhase, props.scheduleRequest, props.appearance, props.textScale, props.records, props.formFlowSamples, props.formFlowHttp, displayLive, dataSources, document.dataSources, document.assets, nav]);

  // Selection lives in the store; a local tab that holds the selection or the reveal target must show it.
  const tabs = useMemo(() => {
    const hints: Record<string, string> = {};
    for (const key of [selection, revealKey, props.repeatMark?.key]) {
      if (!key) continue;
      for (const part of [...index.ancestors(key), key]) {
        const entry = part.startsWith('local-tab:') ? index.get(part) : undefined;
        // The area's tabs, comma-joined (an identifier holds no comma): the container keeps the tab on show when it is one of them.
        if (entry?.tabs) hints[entry.id.slice(0, entry.id.indexOf('/'))] = entry.tabs.join(',');
      }
    }
    return hints;
  }, [index, selection, revealKey, props.repeatMark?.key]);
  store.put(selection, tabs);
  useLayoutEffect(() => store.notify(), [store, selection, tabs]);

  // Size: the window scaled to fit its container; without a bezel it fills the width and takes the height that is left.
  const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const measure = useCallback(() => {
    const element = host.current;
    if (element) setBox(old => old.w === element.clientWidth && old.h === element.clientHeight ? old : { w: element.clientWidth, h: element.clientHeight });
  }, []);
  useAutoFit(host, true, measure);
  // The body the window draws around itself: its bezel, and the hinge strip that stands outside the folded Duo's body.
  const frame = bezel ? win.frame : undefined;
  // The Duo with a bezel is the 3D rig: its model is the part of the open body the pose shows, and the stage moves on the transition's own token.
  const pose = bezel ? poseOfWindow(win) : undefined;
  const reduced = useReducedMotion();
  const token = useFoldToken(pose, reduced);
  const footprint = pose ? footprintOf(pose) : undefined;
  const modelWidth = footprint ? footprint.width : win.width + (frame ? 2 * frame.bezel + (frame.hingeStrip?.outside ?? 0) : 0), modelHeight = footprint ? footprint.height : win.height + (frame ? 2 * frame.bezel : 0);
  const bodyStyle = frame && !pose ? {
    '--sh-bezel': `${frame.bezel}px`, '--sh-outside': `${frame.hingeStrip?.outside ?? 0}px`, '--sh-screen-radius': radiiCss(frame.screenRadii), '--sh-body-radius': radiiCss(frame.bodyRadii),
    ...(frame.hingeStrip ? { '--sh-strip-w': `${frame.hingeStrip.width}px`, '--sh-strip-h': `${frame.hingeStrip.height}px`, '--sh-strip-r': `${frame.hingeStrip.radius}px` } : {}),
  } as CSSProperties : undefined;
  let zoom = 1, height = modelHeight;
  if (box.w > 0) {
    if (bezel) zoom = Math.max(.25, Math.min(1.2, (box.w - STAGE_PADDING.x) / modelWidth, box.h > 0 ? (box.h - STAGE_PADDING.y) / modelHeight : Infinity));
    else { zoom = box.w / win.width; if (box.h > 0) height = Math.max(240, box.h / zoom); }
  }

  // Use: the selected element carries corner marks and a name tag (L-mark); `marked` is its name for the status line.
  const marked = useUseMarker(host, mode === 'use', selection, useMemo(() => selection ? markTitle(document, selection) : undefined, [document, selection]), zoom);

  // Repeated Pieces: the dashed mark and its tag on the place on show.
  useRepeatMark(host, props.repeatMark?.key, props.repeatMark?.label, zoom);

  // Bring the reveal target into view above a narrow sheet.
  useEffect(() => {
    if (!revealKey) return;
    const target = [...(host.current?.querySelectorAll('[data-sel]') ?? [])].find(element => element.getAttribute('data-sel') === revealKey);
    const scroller = target?.closest<HTMLElement>('.sh-scroll');
    if (!target || !scroller) return;
    const view = scroller.getBoundingClientRect(), box = target.getBoundingClientRect();
    const scale = scroller.clientHeight > 0 && view.height > 0 ? view.height / scroller.clientHeight : zoom;
    const top = view.top + (scroller.closest('.sh-sheet') ? 56 : win.safeTop + 48) * scale, bottom = view.bottom - bottomInset, margin = 16 * scale;
    if (box.bottom > bottom) scrollTo(scroller, scroller.scrollTop + (box.bottom - bottom + margin) / scale);
    else if (box.top < top) scrollTo(scroller, Math.max(0, scroller.scrollTop - (top - box.top + margin) / scale));
  }, [revealKey, bottomInset, surface.kind, surface.id, zoom, win.safeTop]);

  const onTab = useCallback((tabId: string) => {
    const tab = latest.current.document.navigation.tabs.find(item => item.id === tabId);
    if (tab) latest.current.onSurfaceChange({ kind: 'page', id: tab.pageId });
  }, []);
  // One screen: the selection layer, the app's screen and the alert. The rig draws it once, or twice (each half of a partly folded Duo) and on the cover's back.
  const renderScreen = (shown: PreviewWindow, _copy: ScreenCopy) => <SelectionLayer mode={mode} index={index} selection={selection} onSelect={props.onSelect} onTab={onTab}>
    <Screen document={document} nav={nav} window={shown}/>
    <AlertOverlay alert={mode === 'use' ? pending?.alert : props.alert} live={mode === 'use' && Boolean(pending)} onCancel={() => answer(false)} onConfirm={() => answer(true)}/>
    {choose && <ChooseSheetOverlay step={choose.step} message={choose.message} onChoose={value => { choose.resolve(value); setChoose(undefined); }}/>}
    <ActionToast offer={toast} failure={failure} onDismiss={() => { setToast(undefined); setFailure(undefined); }}/>
  </SelectionLayer>;
  const style = { '--sh-inset': `${bottomInset / zoom}px`, '--sh-zoom': zoom, ...(props.textScale && props.textScale !== 1 ? { '--sh-text-scale': props.textScale } : {}) } as CSSProperties;
  return <div ref={host} className="sh-preview2" data-preview-root data-ink={props.ink ?? ink} data-mode={mode} data-text-scale={props.textScale && props.textScale !== 1 ? props.textScale : undefined} data-bezel={bezel ? '' : undefined} style={style}>
    <RenderCtx.Provider value={context}><ComponentLibraryContext.Provider value={library}><OpenTemplateContext.Provider value={props.onOpenTemplate}>
      {props.records && <FlowAnswers flows={flows} store={live}/>}
      <DeviceFrame width={modelWidth} height={height} zoom={zoom} pan={mode === 'use'} padding={bezel ? STAGE_PADDING : { x: 0, y: 0 }}
        stageClassName={pose ? 'sh-rig-stage' : ''} stageProps={pose ? { style: { '--sh-fold-ms': `${token.ms}ms`, '--sh-fold-ease': token.ease } as CSSProperties } : undefined}
        modelClassName={pose ? 'sh-model sh-rig-model' : `sh-model ${bezel ? 'sh-bezel' : 'sh-flat'}`} modelStyle={bodyStyle} modelProps={frame?.hingeStrip && !pose ? { 'data-strip': '' } : undefined}>
        {pose ? <DuoRig pose={pose} token={token} reduced={reduced} renderScreen={renderScreen}/> : renderScreen(win, 'primary')}
      </DeviceFrame>
    </OpenTemplateContext.Provider></ComponentLibraryContext.Provider></RenderCtx.Provider>
    {mode === 'use' && <span className="sh-use-status" role="status">{marked ? `Showing ${marked} in the simulator.` : ''}</span>}
  </div>;
}
