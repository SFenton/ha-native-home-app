import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronRight, Power } from 'lucide-react';
import { isEnabled, ruleHolds, tileFaces, tileProgress } from '../../shared/composition/evaluator';
import { onGroundInk, solidColor } from '../../shared/composition/fill-css';
import { useElementWidth } from '../useElementWidth';
import { useMinimumReport } from '../grid-groups';
import { discTileWidths, overviewTileWidths, stateTileWidths } from './tile-minimum';
import { tileFit } from './vacuum';
import { shownEntity, viewerResident } from '../projections';
import { useRender } from '../render-context';
import { isStateTileFaceBinding, isStateTileWakeFaceBinding, resolveTileStyle, ruleFor, type StateTileStyleBinding } from '../../shared/composition/state-styles';
import { isOverviewPowerPair } from '../../shared/composition/overview-tile-edit';
import { bubbleText } from '../tile-swipe';
import { APP_LAUNCH_PROJECTION } from '../../shared/composition/remote';
import { CAMERA_PREVIEW_PROJECTION } from '../../shared/composition/camera';
import { previewTile } from '../../shared/composition/state-style-preview';
import { families, familyLook, roomBackground, roomFace, type FamilyName } from '../room-face';
import { cardState, contactTileSubtitle, pluralCount, ventSubtitle, withUnit } from '../room-overview';
import type { NativeState } from '../../shared/native-state';
import { useEntity, UseButton } from './device-shared';
import { Face } from './tile-face';
import { AppLaunchFace } from './remote';
import { CameraTileFace } from './camera-tile';
import { evaluateOperand } from '../evaluate';
import { overviewLine } from '../state-words';
import { bandShare, SwipeFrame, swipeTrackMetrics, type SwipeSpec } from './swipe';
import { hasContinuousCall, useContinuousCommit } from '../continuous';
import { holdMsFor, isHolding } from '../../shared/composition/continuous-commit';
import { useContinuousFollow, useFollowLane } from '../continuous-follow';
import type { FollowLaneDispatch } from '../../shared/composition/continuous-follow';
import { Badge, isTrue, familyStyle, Glyph, Pressable, rgb, useBadge, useEnabled, useFill, useOperand, useSourceRead, useSourceText, useSymbol, type NodeOf, type SfSymbol } from './shared';

/** The state ids an alarm tile reads as having no value yet or none at all (`EntityState.isUnavailable`). */
const alarmGone = (state: unknown) => state === 'unavailable' || state === 'unknown';
/**
 * `navigation-tile`: opens a page or sheet. With an action it draws the app's trailing chevron, centred (`UKGlassTileView`); no action is the skeleton.
 * With `props.alarm` it draws the alarm's own look, the Security System tile: the icon, colour and words of the alarm's state, the fallback for a state
 * the document does not list, and its loading or unavailable words (`UKServerUIPage` `.navigationTile`). A solid fill is the coloured face: white ink, filled glyph.
 */
export function NavigationTileNode({ node }: { node: NodeOf<'navigation-tile'> }) {
  const alarm = node.props.alarm;
  const subtitle = useOperand(node.props.subtitle, '', `${node.id}/subtitle`);
  const own = rgb(useFill(node.props.presentation?.fill, 'fill', `${node.id}/fill`));
  const alarmState = useSourceRead(alarm?.sourceId, ['state']);
  const look = alarm ? alarm.states.find(item => alarmState.status === 'value' && item.state === alarmState.value)?.appearance ?? alarm.fallback : undefined;
  const fill = look ? rgb(look.fill) : own;
  const line = !alarm ? subtitle.text : alarmState.status === 'loading' ? alarm.loadingText : alarmState.status !== 'value' || alarmGone(alarmState.value) ? alarm.unavailableText : look!.text;
  const badge = useBadge(node.badge, `${node.id}/badge`);
  return <Face icon={look?.icon ?? node.icon} title={node.title} line={line} action={node.action} badge={badge}
    className={`${node.props.presentation?.layout === 'anchored-bottom' ? 'sh-anchored' : ''} ${fill ? 'sh-colored' : ''}`.trim()}
    style={{ ...familyStyle(node.props.family), ...(fill ? { '--fill': fill } : {}) } as CSSProperties} lit={Boolean(fill)}>
    {node.action && <ChevronRight className="sh-tile-chevron" size={14} aria-hidden="true"/>}
  </Face>;
}
/** `action-tile`: displays the canonical face for its typed action binding. */
export function ActionTileNode({ node }: { node: NodeOf<'action-tile'> }) {
  if (node.binding.projection === APP_LAUNCH_PROJECTION && node.props.appFace && node.feedback) {
    return <AppLaunchFace title={node.title} sourceId={node.binding.sourceId} icon={node.icon} face={node.props.appFace} loadingText={node.feedback.loadingText}/>;
  }
  return <PowerActionTile node={node}/>;
}

function PowerActionTile({ node }: { node: NodeOf<'action-tile'> }) {
  const state = useSourceText(node.binding.sourceId, 'Unavailable');
  const on = isTrue(useSourceRead(node.binding.sourceId, ['isOn']));
  const labels = node.props.powerLabels;
  const badge = useBadge(node.badge, `${node.id}/badge`);
  return <Face icon={node.icon} title={node.title} line={state.state === 'ready' && labels ? on ? labels.on : labels.off : state.text} action={node.action} badge={badge} lit={on} unavailable={state.state !== 'ready'} style={familyStyle(node.props.family ?? 'neutral')}/>;
}
/**
 * `state-tile` (`sh.state-style@1`): a tile whose icon, words, indicator and colour come from a state style, resolved the way the
 * app does (`previewTile`). The entity's state picks the rule; the library style by id wins over the built-in one. The disc's verb
 * is the tile's action and is not run here. With no resolved style the tile degrades to the unavailable look (`UKServerUIStateTileViews`).
 */
type IconStateTile = NodeOf<'state-tile'> & { icon: NonNullable<NodeOf<'state-tile'>['icon']> };

export function StateTileNode({ node: authored }: { node: NodeOf<'state-tile'> }) {
  const { house, mode } = useRender();
  // Edit keeps the authored title, which is the one being typed; Use reads as the viewer does (`sh.tile-body@1`).
  const personal = mode === 'use' ? authored.props.personalization : undefined;
  const viewer = personal && viewerResident(house);
  const node = personal && viewer ? { ...authored, title: viewer === personal.residentId ? personal.ownTitle : personal.otherTitle } : authored;
  const { sourceId, projection } = node.binding;
  if (projection === CAMERA_PREVIEW_PROJECTION) {
    if (!sourceId || !node.props.openHint || node.action?.type !== 'present' || node.action.ifPresented !== 'reject') {
      return <p role="status">{node.title}: invalid camera target.</p>;
    }
    return <CameraTileFace id={node.id} title={node.title} sourceId={sourceId} openHint={node.props.openHint} action={node.action}/>;
  }
  if (projection === 'status-overview@1' && sourceId && node.props.overviewFace) {
    const { action, ...face } = node.props.overviewFace;
    return <RoomOverviewTileNode node={{ ...node, type: 'room-overview-tile', action, props: { ...face, sourceId, words: node.props.words } }}/>;
  }
  const icon = node.icon;
  if (projection === 'room-state@1' && sourceId && node.props.roomFace) {
    if (!icon) return <p role="status">{node.title}: missing icon.</p>;
    return <RoomCardNode node={{ ...node, icon, type: 'room-card', binding: { sourceId, projection }, props: node.props.roomFace }}/>;
  }
  if (isStateTileFaceBinding(node.binding)) {
    if (!icon) return <p role="status">{node.title}: missing icon.</p>;
    return <NativeStateTileNode node={{ ...node, icon }}/>;
  }
  return <StyledStateTileNode node={{ ...node, binding: node.binding as StateTileStyleBinding }}/>;
}

/**
 * A provider face projection is resolved by Native Home. Studio keeps the authored title, icon, subtitle, navigation and tile parts
 * visible, but does not derive family, fill, power, signed level, availability or Hot Flash state from raw fixture entities.
 */
function NativeStateTileNode({ node }: { node: IconStateTile }) {
  const { env, mode } = useRender();
  const wake = isStateTileWakeFaceBinding(node.binding);
  const enabled = useEnabled(node.enabledWhen, `${node.id}/enabled`);
  const badge = useBadge(node.badge, `${node.id}/badge`);
  const subtitle = useOperand(node.props.subtitle, '', `${node.id}/subtitle`);
  const natural = node.cellFit === 'natural';
  const frame = useRef<HTMLDivElement>(null);
  const width = useElementWidth(frame);
  const discs = (node.props.discs ?? []).filter(disc => mode === 'edit' || ruleHolds(disc, env));
  const face = <Face icon={node.icon} title={node.title} line={wake ? '' : subtitle.text} action={node.action} badge={badge} enabled={enabled}
    className={`${natural ? 'sh-cell-natural' : ''} sh-native-tile-face`.trim()}>
    <span className="sh-tag" data-testid="state-native-face">Native {wake ? 'Wake ' : ''}face</span>
    <TileProgress operand={node.props.progress}/>
  </Face>;
  if (!discs.length && !node.action && !node.props.progress) return face;
  const fit = discs.length ? tileFit(width, discTileWidths(node.title, discs.length)) : 'natural';
  const reserve = discs.length * 44 + Math.max(0, discs.length - 1) * 8 + (node.action ? 28 : 0) + 22;
  return <div ref={frame} className="sh-tile-parts" data-fit={fit} data-native-projection=""
    data-cell-fit={natural ? 'natural' : undefined} style={{ '--reserve': `${fit === 'below' ? 14 : reserve}px` } as CSSProperties}>
    {face}
    {discs.length > 0 && <span className="sh-tile-discs">{discs.map(disc => <TileDisc key={disc.id} disc={disc} tile={node} enabled={enabled}/>)}</span>}
    {node.action && <ChevronRight className="sh-tile-chevron" size={14} aria-hidden="true"/>}
  </div>;
}

function StyledStateTileNode({ node }: { node: NodeOf<'state-tile'> & { binding: StateTileStyleBinding } }) {
  const { house, overlay, stateStyles, mode, statePreview, ask, note, env, run, dispatch, surface = 'page' } = useRender();
  const binding = node.binding;
  const enabled = useEnabled(node.enabledWhen, `${node.id}/enabled`);
  const badge = useBadge(node.badge, `${node.id}/badge`);
  const subtitle = useOperand(node.props.subtitle, '', `${node.id}/subtitle`);
  const entity = shownEntity(house, overlay, binding.entityId);
  const style = resolveTileStyle(binding, stateStyles);
  // In Use a tap or a swipe commit that declares a power-state intent — the style's `request.pendingStates` (a tap) or the
  // call's `optimistic` entry (a swipe) — plays the in-progress look: while the declared state differs from the house's live
  // state (the overlay's no-op rule: a declaration equal to the live state keeps no pending value) the tile is in-progress,
  // held a second at least (the flap guard) and cleared when the house confirms or after the style's `settleTimeoutSeconds`
  // (45 default). A brightness-only commit that declares no power change never spins the disc.
  const liveState = house.states?.get(binding.entityId)?.state;
  const settleMs = (style?.request?.settleTimeoutSeconds ?? 45) * 1000;
  const [pending, setPending] = useState<{ value: string; startedAt: number } | null>(null);
  const [pendingTick, setPendingTick] = useState(0);
  const inFlight = pending !== null && (pending.value !== liveState || Date.now() - pending.startedAt < 1000);
  useEffect(() => {
    if (!pending) return;
    const timers = [window.setTimeout(() => setPendingTick(t => t + 1), 1000), window.setTimeout(() => { setPending(null); setPendingTick(t => t + 1); }, settleMs)];
    return () => { for (const timer of timers) window.clearTimeout(timer); };
  }, [pending, settleMs]);
  void pendingTick;
  const frame = useRef<HTMLDivElement>(null);
  const width = useElementWidth(frame);
  const forced = mode === 'edit' && statePreview?.nodeId === node.id ? statePreview : undefined;
  const state = forced ? forced.state : entity?.state;
  const request = forced ? { inFlight: forced.phase === 'sending', failed: forced.phase === 'failed' } : { inFlight };
  // The tile's own look conditions (`sh.tile-look@1`) override the style's class for their face.
  const look = style ? previewTile(style, state, binding.overrides ?? [], request, node.icon?.name ?? '', tileFaces(node, env)) : undefined;
  const unavailable = !look || look.stateClass === 'unknown';
  const usable = enabled && !unavailable;
  const error = look?.stateClass === 'error';
  const warning = usable && !error && look?.stateClass === 'warning';
  const ground = error || warning ? undefined : !usable ? node.disabledFill ?? node.offFill : node.offFill;
  const groundInk = onGroundInk(ground, surface);
  const groundTokens = groundInk ? {
    '--rest-ink': groundInk.primary, '--rest-line': groundInk.secondary, '--rest-glyph': groundInk.glyph,
    '--rest-disc-bg': groundInk.restDiscBg, '--rest-disc-glyph': groundInk.restDiscGlyph, '--rest-disc-on-glyph': groundInk.restDiscOnGlyph,
  } : {};
  const groundStyle = { ...(!error && !warning && node.offFill ? { '--off-fill': solidColor(node.offFill) } : {}), ...(!error && !warning && node.disabledFill ? { '--disabled-fill': solidColor(node.disabledFill) } : {}), ...groundTokens } as CSSProperties;
  // The rule's action, whatever the request phase: it names the disc's glyph and words, so a power transition keeps the disc
  // mounted (the arc crossfades over its glyph) instead of unmounting it. `action` is the tappable copy, gone while a request
  // is in flight or failed.
  const ruleAction = !style || !look || look.stateClass === 'unknown' ? undefined : ruleFor(style, state ?? 'unavailable').action;
  const action = ruleAction && !request.inFlight && !request.failed ? ruleAction : undefined;
  const play = () => {
    const start = () => {
      const declared = style?.request?.pendingStates?.[action?.service ?? ''];
      if (declared && declared !== liveState) setPending({ value: declared, startedAt: Date.now() });
      if (node.props.glyphPlacement === 'leading' && action?.service && style) run({ type: 'call-service', domain: style.domain, service: action.service, target: { entity_id: { type: 'literal', value: binding.entityId } } });
      else note?.(`${node.title}: ${action?.verb ?? ''}`.trim());
    };
    const confirmation = action?.confirmation;
    if (confirmation && ask) ask({ title: confirmation.title, message: confirmation.message || undefined, confirmLabel: confirmation.confirmVerb, cancelLabel: 'Cancel', destructive: false }, start);
    else start();
  };
  // The tile's own ink (`sh.tile-ink@1`). A face with a fill, or the filled face, keeps its white ink; an error face keeps its red glyph; an unavailable face keeps the muted grey (`TileFaceInk.glyphToken`). The icon tint is for the rest.
  // Swipe to adjust (`sh.tile-swipe@1`): the number the tile shows now, and a release that sends the authored call with the snapped value as `control`.
  const swipe = node.props.swipe;
  const swiped = swipe?.value ? evaluateOperand(swipe.value, env) : undefined;
  const current = swiped?.status === 'value' && typeof swiped.value === 'number' && Number.isFinite(swiped.value) ? swiped.value : undefined;
  const links = useContinuousFollow();
  const aggregated = Boolean(swipe?.follow && swipe.follow.display !== 'own');
  const effectiveLive = aggregated && links ? links.aggregate(node.id, current) : current;
  const followMode = swipe?.follow?.mode !== undefined && swipe.follow.mode !== 'none';
  const parentDrive = useRef(false);
  const continuous = useContinuousCommit({ site: node.id, live: effectiveLive, suppressed: () => followMode, config: { policy: swipe?.commit ?? 'release', ...(swipe?.range ?? { min: 0, max: 100, step: 1 }), detent: swipe?.detent, holdMs: holdMsFor(swipe?.action), hasZeroAction: Boolean(swipe?.zeroAction), hasAction: Boolean(swipe?.action), hasDragCall: hasContinuousCall(swipe?.onDragChange) }, slots: swipe,
    execute: (value, use, _values, done) => {
      const call = use === 'zero' ? swipe?.zeroAction : swipe?.action;
      // The call's `optimistic` entry that names the tile's own entity declares the power-state intent: pending while it
      // differs from the house's live state (the overlay's no-op rule). A declaration for another entity, or one that equals
      // the live state, keeps the disc quiet.
      let declared: string | undefined;
      if (call) for (const entry of call.optimistic ?? []) {
        const read = env.read(entry.sourceId, ['entityId']);
        if (read.status === 'value' && read.value === binding.entityId) { declared = entry.value; break; }
      }
      if (declared && declared !== liveState) setPending({ value: declared, startedAt: Date.now() });
      if (call && dispatch) dispatch(call, value, undefined, undefined, done);
      else { if (call) run(call, value); done?.(true); }
    } });
  const lastSwipeEnabled = useRef<boolean | undefined>(undefined);
  const swipeEnabled = swipe?.enabledWhen ? isEnabled(swipe.enabledWhen, env, lastSwipeEnabled.current) : true;
  useEffect(() => { lastSwipeEnabled.current = swipeEnabled; }, [swipeEnabled]);
  const followPreview = links?.getPreview(node.id);
  const shown = followPreview ?? continuous.shown;
  const handle = { range: swipe?.range ?? { min: 0, max: 100, step: 1 }, displayed: () => links?.getPreview(node.id) ?? continuous.displayedNow(), isHolding: () => continuous.isHoldingNow(), participates: () => Boolean(usable && swipeEnabled && effectiveLive !== undefined), isDragging: () => continuous.isDraggingNow(), feed: (input: FollowLaneDispatch['input']) => {
    if (input.type === 'begin') continuous.begin(input.value);
    else if (input.type === 'move') continuous.move(input.value);
    else if (input.type === 'release') continuous.release(input.value);
    else if (input.type === 'cancel') continuous.cancel();
    else continuous.step(input.value, undefined, input.from);
  }, setFollowPreview: () => {} };
  useFollowLane(node.id, handle, swipe?.follow, Boolean(swipe && binding.projection === undefined));
  const ownBegin = (value: number) => { if (links && !links.beginDrag(node.id)) return false; parentDrive.current = Boolean(followMode && links?.beginFollow(node.id, value)); continuous.begin(value); return true; };
  const ownMove = (value: number) => { if (parentDrive.current && links?.moveFollow(node.id, value)) { continuous.move(value); return; } continuous.move(value); };
  const ownRelease = (value: number) => { const drove = parentDrive.current && links?.releaseFollow(node.id, value); continuous.release(value); parentDrive.current = false; if (!drove) links?.endDrag(node.id); };
  const ownCancel = () => { const drove = parentDrive.current && links?.cancelFollow(node.id); continuous.cancel(); parentDrive.current = false; if (!drove) links?.endDrag(node.id); };
  const ownStep = (value: number) => {
    if (links && !links.canBegin(node.id)) return;
    if (followMode) { links?.driveStep(node.id, value); return; }
    continuous.step(value);
  };
  const spec: SwipeSpec | undefined = swipe ? {
    kind: 'state', swipe, current: shown, label: swipe.label ?? 'value', enabled: usable && swipeEnabled && effectiveLive !== undefined,
    commit: ownRelease, begin: ownBegin, move: ownMove, cancel: ownCancel, step: ownStep,
  } : undefined;
  const continuousActive = continuous.state.phase !== 'idle' || isHolding(continuous.state, Date.now());
  const overriding = followPreview !== undefined || continuousActive || (shown !== undefined && effectiveLive !== undefined && Math.abs(shown - effectiveLive) > (swipe?.range.step ?? 1) / 2) || aggregated;
  const liveLook = (shown?: number, dragging = false) => {
    const liveFill = Boolean(shown !== undefined && swipe && swipe.band !== false && node.filledWhen && (dragging || overriding || shown <= swipe.range.min));
    const active = liveFill && shown !== undefined && swipe ? shown > swipe.range.min : undefined;
    const zero = spec && shown !== undefined && bandShare(spec, shown) === 0;
    const filled = usable && !error && !warning && !zero && (active === undefined ? Boolean(look?.filled) : active);
    const hasFill = usable && !error && !warning && !zero && (filled || Boolean(look?.fill));
    const glyphTint = usable && !hasFill && look?.stateClass !== 'error' && look?.stateClass !== 'unknown' ? rgb(look?.glyphTint ?? node.glyphTint) : undefined;
    const discTint = !hasFill ? rgb(node.discGlyphTint) : undefined;
    return { active: !zero && (active === undefined ? usable && Boolean(look?.colour.active) : active && usable), filled, hasFill, glyphTint, discTint, liveFill };
  };
  const discs = (node.props.discs ?? []).filter(disc => mode === 'edit' || ruleHolds(disc, env));
  // A button that holds the in-progress look keeps its arc, and takes no tap, for as long as the state says so (`sh.tile-body@1`).
  const holds = (disc: Disc) => Boolean(disc.holdsProgress && look?.stateClass === 'in-progress');
  const bodyDisc = discs.find(disc => disc.id === node.props.bodyDiscId);
  const bodyRuns = Boolean(bodyDisc && usable && ruleHolds(bodyDisc, env) && isEnabled(bodyDisc.enabledWhen, env) && !request.inFlight && !holds(bodyDisc));
  const leading = node.props.glyphPlacement === 'leading' && ruleAction && ruleAction.tappable !== false;
  const natural = node.cellFit === 'natural';
  const count = discs.length + (leading ? 1 : 0);
  // A tile that runs its button carries no glyph of its own while the button trails the text (`TileActionPlacement.carriesGlyph`).
  const carried = Boolean(bodyDisc && node.props.glyphPlacement !== 'leading');
  const fit = count ? tileFit(width, stateTileWidths(node.title, count, !node.icon || carried, Boolean(node.action))) : 'natural';
  const reserve = count * 44 + Math.max(0, count - 1) * 8 + (node.action ? 28 : 0) + 22;
  const progress = tileProgress(node.props.progress, env);
  const track = swipeTrackMetrics({ fit, inlineDiscCount: count, showsChevron: Boolean(node.action) });
  const showsGrabber = Boolean(spec?.enabled && swipe?.rest === 'grabber' && swipe.band !== false && !error);
  const faceFor = (shown?: number, dragging = false) => {
    const { active, filled, glyphTint } = liveLook(shown, dragging);
    const share = !usable || error ? null : spec ? bandShare(spec, shown) : progress;
    const partial = share !== null && share > 0 && share < 1;
    const band = share !== null ? share > 0 : (filled || Boolean(look?.fill)) && usable && !error && !warning;
    const authoredFill = Boolean(look?.fill && usable && !error && !warning && band);
    const warmLit = Boolean(filled && usable && !error && !warning && !authoredFill);
    const bandClip = Boolean(band && share !== null);
    const bandFill = warning
      ? 'color-mix(in srgb, var(--warn) 32%, var(--sheet-cell, #141416))'
      : authoredFill
        ? (surface === 'sheet'
            ? solidColor(look!.fill!)
            : `linear-gradient(color-mix(in srgb, ${solidColor(look!.fill!)} 78%, transparent), color-mix(in srgb, ${solidColor(look!.fill!)} 78%, transparent)), rgba(28, 28, 30, .50)`)
        : warmLit
          ? 'linear-gradient(180deg, #FFF3DE, #FFE2B2)'
          : undefined;
    const bandInk = authoredFill ? '#fff' : warmLit ? '#1C1C1E' : undefined;
    const bandLine = authoredFill ? (look?.fillInk === 'soft' ? 'rgba(255, 255, 255, .92)' : '#fff') : warmLit ? 'color-mix(in srgb, #1C1C1E 85%, transparent)' : undefined;
    const bandGroundInk = authoredFill ? onGroundInk(look!.fill, surface)?.primary : bandInk;
    const bandSolidInk = authoredFill ? onGroundInk(look!.fill, 'sheet')?.primary : bandInk;
    const showsArc = Boolean(look?.showsArc && discs.length === 0 && !leading);
    const arcTrackW = showsGrabber ? Math.max(0, (width || 180) - track.leading - track.trailing) : (width || 180);
    const arcLogicalX = 27 - (showsGrabber ? track.leading : 0);
    const arcInBand = Boolean(showsArc && band && !error && (share === null || (share >= 1 && (!showsGrabber || arcLogicalX <= arcTrackW)) || (share > 0 && arcLogicalX >= 0 && arcLogicalX < arcTrackW * share)));
    const faceStyle = { ...groundStyle, ...(authoredFill ? { '--fill': rgb(look!.fill!) } : {}), ...(glyphTint ? { '--glyph': glyphTint } : {}),
      ...(share !== null ? { '--share': share } : {}), ...(bandFill ? { '--band-fill': bandFill } : {}),
      ...(bandInk ? { '--band-ink': bandInk } : {}), ...(bandLine ? { '--band-line': bandLine } : {}), ...(warmLit ? { '--band-glyph': '#D97A00' } : {}),
      ...(showsArc ? { '--arc-ink': arcInBand ? 'var(--band-ink, var(--neutral-ink, var(--ink)))' : 'var(--rest-ink, var(--neutral-ink, var(--ink)))' } : {}),
    } as CSSProperties;
    const line = shown !== undefined && swipe && swipe.band !== false && (dragging || overriding) && enabled && !unavailable && !error ? bubbleText('state', shown, swipe.format, swipe.zeroWord, swipe.range.min) : look ? subtitle.text || look.text : subtitle.text || 'Unavailable';
    const tappable = node.props.bodyDiscId !== undefined ? bodyRuns : Boolean(!node.action && look && action && action.tappable !== false && look.acceptsTaps);
    const flat = !node.action && !tappable && !discs.length && !leading && !showsGrabber;
    return <Face icon={!node.icon || (carried && fit !== 'below') ? undefined : (look ? { name: node.props.glyphPlacement === 'leading' ? look.leadingIcon : look.icon } : node.icon)} title={node.title} line={line} lit={active || authoredFill}
    style={Object.keys(faceStyle).length ? faceStyle : undefined} action={node.action} press={!tappable ? undefined : bodyDisc ? () => run(bodyDisc.action) : play}
    badge={badge} enabled={enabled} unavailable={unavailable} split={partial} bandClip={bandClip} bandInk={true} chevron={node.action ? <ChevronRight className="sh-tile-chevron" size={14} aria-hidden="true"/> : undefined}
    grabber={showsGrabber ? { track, level: share ?? 0, dragging, restInk: groundInk?.primary, restSolidInk: onGroundInk(ground, 'sheet')?.primary, bandInk: bandGroundInk, bandSolidInk, band, showsArc } : undefined}
    ornaments={(band || (!spec && progress !== null && usable && !error)) ? <span className={`sh-tile-band${spec ? ' sh-swipe-band' : ' sh-tile-progress'}`} data-testid={spec ? 'swipe-band' : 'tile-band'} aria-hidden={spec ? 'true' : undefined}
      {...(!spec && share !== null ? { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 1, 'aria-valuenow': share, 'aria-label': 'Progress' } : {})}/> : undefined}
    className={`sh-state-tile${look ? ` sh-class-${look.colour.class}${look.indicator === 'arc-spinner' && !showsArc ? '' : ` sh-effect-${look.indicator}`}${warmLit ? ' sh-filled' : ''}${authoredFill ? ` sh-fill-ink-${look.fillInk ?? 'white'}` : ''}` : ''}${glyphTint ? ' sh-glyph-tinted' : ''}${natural ? ' sh-cell-natural' : ''}${node.props.glyphPlacement === 'leading' ? ' sh-leading-glyph' : ''}${ground ? ' sh-custom-ground' : ''}${band ? ' sh-has-band' : ''}${flat ? ' sh-flat' : ''}${error ? ' sh-ground-error' : ''}${warning ? ' sh-ground-warning' : ''}`.trim()}>
    {look ? <span className="sh-state-spoken" data-testid="state-voiceover" hidden>{look.voiceOver}</span> : null}
    {showsArc ? <span className="sh-state-arc" data-testid="state-arc" data-region={arcInBand ? 'band' : 'rest'} aria-hidden="true"/> : null}
  </Face>;
  };
  const compose = (shown?: number, dragging = false) => {
  const { filled, hasFill, discTint } = liveLook(shown, dragging);
  const share = spec ? bandShare(spec, shown) : progress;
  const partial = usable && !error && share !== null && share > 0 && share < 1;
  const actionFace = showsGrabber ? 'rest' : partial && hasFill ? 'lit' : usable && !error && !warning && share !== 0 && look?.fill ? 'filled' : usable && !error && !warning && filled ? 'lit' : 'rest';
  const actionOn = usable && share !== 0 && Boolean(look?.active);
  const face = faceFor(shown, dragging);
  if (!discs.length && !leading && !node.action && !node.props.progress && !spec) return face;
  // The tile has parts: its buttons trail the text, then drop below it when the room is under the floor (`UKGlassTileView.fit(forWidth:)`).
  return <div ref={frame} className="sh-tile-parts" data-fit={fit} data-face={actionFace} data-cell-fit={natural ? 'natural' : undefined}
    style={{ ...groundStyle, '--reserve': `${fit === 'below' ? 14 : reserve}px`, ...(discTint ? { '--disc-glyph': discTint } : {}) } as CSSProperties}>
    {face}
    {discs.length > 0 && <span className="sh-tile-discs">{discs.map(disc => <TileDisc key={disc.id} disc={disc} tile={node} enabled={usable} face={actionFace} on={actionOn} inflight={request.inFlight || holds(disc)} held={holds(disc)}/>)}</span>}
    {leading && ruleAction && <span className="sh-tile-discs"><button type="button" className="sh-tile-disc" data-face={actionFace} data-on={actionOn ? '' : undefined} aria-label={ruleAction.verb} disabled={!usable} data-disabled={usable ? undefined : ''} data-inflight={request.inFlight ? '' : undefined} onClick={action && usable ? () => { mode === 'use' && play(); } : undefined}><Glyph symbol={{ name: ruleAction.icon }} size={18}/>{request.inFlight && <span className="sh-tile-disc-arc" data-testid="disc-arc" aria-hidden="true"/>}</button></span>}
  </div>;
  };
  const held = followMode && links?.hasActiveHold(node.id) || isHolding(continuous.state, Date.now());
  // The finger maps across the drawn track when the face draws one (the grabber's inset track); a tile with no grabber draws its band
  // across the full width, so its map is the full width too. The two gates are the same `showsGrabber`.
  return spec ? <SwipeFrame spec={spec} track={showsGrabber ? track : undefined} externalFrame={followPreview !== undefined ? { value: followPreview, source: 'follow' } : held && shown !== undefined ? { value: shown, source: 'hold' } : undefined}>{(shown, dragging) => compose(shown, dragging)}</SwipeFrame> : compose();
}
type Disc = NonNullable<NodeOf<'state-tile'>['props']['discs']>[number];
/**
 * One round button of a state tile. Its symbol and label follow their rule or expression (`sh.tile-disc-rules@1`); VoiceOver reads the label, and
 * the tile's title after it when the disc `namesTile`. A disc that is hidden by its rule still shows in Edit, dimmed.
 */
function TileDisc({ disc, tile, enabled, face = 'rest', on: tileOn, inflight = false, held = false }: { disc: Disc; tile: NodeOf<'state-tile'>; enabled: boolean; face?: string; on?: boolean; inflight?: boolean; /** Inert while the tile's state is in progress; it does not dim. */ held?: boolean }) {
  const { env } = useRender();
  const symbol = useSymbol(disc.icon, `${tile.id}/disc/${disc.id}/icon`);
  const words = useOperand(typeof disc.label === 'string' ? { type: 'literal', value: disc.label } : disc.label, '', `${tile.id}/disc/${disc.id}/label`).text;
  const holds = ruleHolds(disc, env), on = isEnabled(disc.enabledWhen, env) && enabled;
  const label = disc.namesTile ? `${words} ${tile.title}`.trim() : words;
  return <Pressable action={disc.action} enabled={on && !held} label={label} className="sh-tile-disc" style={holds ? undefined : { opacity: .45 }} data-face={face} data-on={tileOn ? '' : undefined} data-inflight={inflight ? '' : undefined}><Glyph symbol={symbol} size={18}/>{inflight && <span className="sh-tile-disc-arc" data-testid="disc-arc" aria-hidden="true"/>}</Pressable>;
}
/** The fill from the tile's leading edge to a fraction (`sh.tile-parts@1`): a lighter band, a `progressbar` only while it has a number. */
function TileProgress({ operand }: { operand: NodeOf<'state-tile'>['props']['progress'] }) {
  const { env } = useRender();
  const fraction = tileProgress(operand, env);
  if (fraction === null) return null;
  return <span className="sh-tile-band sh-tile-progress" role="progressbar" aria-valuemin={0} aria-valuemax={1} aria-valuenow={fraction} aria-label="Progress" style={{ '--share': fraction } as CSSProperties}/>;
}
/**
 * How a room card or chip is coloured (`RoomTileFace.resolve`, `RoomFormat.background`, `TileFaceStyle.resolve`): the kind's colour family on the
 * glyph, and the family's face while the entity is active (`activeStates`, else `RoomFormat.isActive`): the lights family is the warm lit tile,
 * any other family its fill with white ink. A `stateColors` entry paints the fill instead.
 */
function useRoomLook(props: NodeOf<'room-card'>['props'], bindingSourceId: string, icon: string): { style: CSSProperties; lit: boolean; className: string; entity: NativeState | undefined } {
  const entityId = useSourceRead(bindingSourceId, ['entityId']);
  const entity = useEntity(entityId.status === 'value' && typeof entityId.value === 'string' ? entityId.value : undefined);
  const face = roomFace(props.kind, icon, entity, props.activeStates, props.disabledStates), look = familyLook(face.family, face.active);
  const own = face.active ? roomBackground(props, entity) : undefined, fill = own ?? look.fill;
  return { entity, lit: Boolean(fill) || look.className === 'sh-lit-warm', className: own ? 'sh-lit-filled' : look.className,
    style: { '--glyph': look.glyph, ...(fill ? { '--fill': fill } : {}) } as CSSProperties };
}
/** The entities of a list of sources, as the house shows them. One hook however many sources, so a card with more or fewer sources keeps its hooks. */
function useSourceEntities(sourceIds: readonly string[]): (NativeState | undefined)[] {
  const { env, house, overlay } = useRender();
  return sourceIds.map(id => {
    const read = env.read(id, ['entityId']);
    return read.status === 'value' && typeof read.value === 'string' ? shownEntity(house, overlay, read.value) : undefined;
  });
}
/**
 * The state line of a room card (`UKServerUIRooms.bind`): the sources' states with their units joined by " • ", else the card's state when it
 * asks for it (`RoomFormat.cardState`, a vent's `ClimateLogic.ventSubtitle` while it has no label for the state). A contact card with no action,
 * no power, no sources and no state asks for none, but still says Unavailable or Unknown (`RoomFormat.contactTileSubtitle`).
 */
export function roomCardLine(props: NodeOf<'room-card'>['props'], entity: NativeState | undefined, sources: readonly (NativeState | undefined)[]): string {
  if (sources.length) return sources.map(withUnit).join(' • ');
  if (props.showState) {
    return props.kind === 'vent' && !props.stateLabels.some(item => item.state === entity?.state) ? ventSubtitle(entity) : cardState(props.stateLabels, entity);
  }
  return props.kind === 'contact' && !props.action && !props.power ? contactTileSubtitle(entity) : '';
}
/** `room-card`: a room with its glyph and its state line, in its kind's colour family. */
export function RoomCardNode({ node }: { node: NodeOf<'room-card'> }) {
  const look = useRoomLook(node.props, node.binding.sourceId, node.icon.name);
  const sources = useSourceEntities(node.props.subtitleSourceIds);
  const badge = useBadge(node.badge, `${node.id}/badge`);
  const { action, power } = node.props;
  const isOn = useSourceRead(power?.sourceId, ['isOn']);
  const phase = useSourceRead(power?.sourceId, ['phase']);
  const powerReady = phase.status === 'value' && phase.value === 'ready';
  const unavailable = !look.entity || alarmGone(look.entity.state);
  const enabled = !unavailable && !node.props.disabledStates.includes(look.entity?.state ?? '');
  const frame = useRef<HTMLDivElement>(null);
  const width = useElementWidth(frame);
  const face = <Face icon={node.icon} title={node.title} line={roomCardLine(node.props, look.entity, sources)}
    action={action ?? power} enabled={action ? enabled : powerReady} unavailable={unavailable || Boolean(action && !enabled)}
    badge={badge} lit={look.lit} style={look.style} className={look.className}/>;
  if (!power || !action) return face;
  const fit = tileFit(width, discTileWidths(node.title, 1));
  return <div ref={frame} className="sh-tile-parts" data-fit={fit} style={{ '--reserve': `${fit === 'below' ? 14 : 44 + 28 + 22}px` } as CSSProperties}>
    {face}
    <span className="sh-tile-discs"><Pressable action={power} enabled={powerReady} label={`${isTrue(isOn) ? 'Turn Off' : 'Turn On'} ${node.title}`} className="sh-tile-disc">
      <Glyph symbol={node.icon} size={18}/>
    </Pressable></span>
    <ChevronRight className="sh-tile-chevron" size={14} aria-hidden="true"/>
  </div>;
}
/** `room-chip`: the compact form of a room card. */
export function RoomChipNode({ node }: { node: NodeOf<'room-chip'> }) {
  const line = useSourceText(node.props.subtitleSourceIds[0], '');
  const look = useRoomLook(node.props, node.binding.sourceId, node.icon.name);
  const badge = useBadge(node.badge, `${node.id}/badge`);
  // The chip has no lit face of its own: the lights family fills it with its amber.
  const fill = (look.style as Record<string, string>)['--fill'] ?? (look.className === 'sh-lit-warm' ? families.lights.fill : undefined);
  return <Pressable action={node.props.action} className={`sh-chip ${node.props.action ? 'sh-pressable' : ''}`}
    style={{ ...look.style, ...(fill ? { background: fill } : {}) }}><span className="sh-chip-glyph"><Glyph symbol={node.icon} size={18}/></span><span className="sh-chip-text"><strong>{node.title}</strong>{line.text && <span>{line.text}</span>}</span><Badge badge={badge}/></Pressable>;
}
/** The state a chip or overview tile shows: the matching `states` entry, else the fallback appearance. */
function useAppearance(nodeId: string, props: NodeOf<'status-chip'>['props']) {
  const state = useSourceRead(props.sourceId, ['state']);
  const text = useSourceText(props.sourceId, '');
  const match = state.status === 'value' ? props.states.find(item => item.state === String(state.value)) : undefined;
  const chosen = match?.appearance ?? props.fallback;
  // A slot that follows a rule or an entity keeps what it showed while its value is loading; a color is clamped to read (`sh.rules@1`).
  const appearance = {
    icon: useSymbol(chosen.icon, `${nodeId}/icon`), glyph: useFill(chosen.glyph, 'glyph', `${nodeId}/glyph`),
    fill: useFill(chosen.fill, 'fill', `${nodeId}/fill`) ?? { type: 'standard' as const },
  };
  return { appearance, text: text.text, override: match?.text, loading: state.status === 'loading' };
}
/**
 * `status-chip`: one chip of the status rail. The title sits over the state, as the app's chip stacks them (`UKStatusChipView.layoutValues`);
 * the capsule is at least 48 points tall (`StatusChipStyle.minHeight`) and grows with its text.
 */
export function StatusChipNode({ node }: { node: NodeOf<'status-chip'> }) {
  const { appearance, text, override, loading } = useAppearance(node.id, node.props);
  const badge = useBadge(node.badge, `${node.id}/badge`);
  const fill = rgb(appearance.fill), glyph = rgb(appearance.glyph);
  return <Pressable action={node.action} className={`sh-chip ${node.action ? 'sh-pressable' : ''}`} style={{ ...(fill ? { background: fill } : {}), ...(glyph ? { '--glyph': glyph } : {}) } as CSSProperties}>
    <span className="sh-chip-glyph"><Glyph symbol={appearance.icon} size={16}/></span>
    <span className="sh-chip-text"><strong>{node.title}</strong><span data-state={loading ? 'loading' : undefined}>{override ?? text}</span></span>
    <Badge badge={badge}/>
  </Pressable>;
}
/** The states a contact overview reads as "the contact sensors are fine to show quietly" (`UKServerUIPage` `hiddenSubtitle`). */
const quietContactStates = ['idle', 'open-home', 'open-away', 'open-armed'];
/**
 * `room-overview-tile`: a room's overview as a tile with its state line, in the colour family its source's projection names (lights,
 * contacts), lit while the source is active or an authored fill is set (`UKServerUIPage` `.roomOverviewTile`,
 * `UKGlassTileModel.isActive`). An authored solid fill is the coloured face. A contact overview may hide its line (`hidesContactSubtitle`).
 */
export function RoomOverviewTileNode({ node }: { node: NodeOf<'room-overview-tile'> }) {
  const { run, sources, textScale } = useRender();
  const power = sources?.find(source => source.id === node.props.powerSourceId);
  const status = sources?.find(source => source.id === node.props.sourceId);
  const sourceReady = isTrue(useSourceRead(node.props.powerSourceId, ['roomPowerReady']));
  const powerReady = sourceReady && isOverviewPowerPair(status, power);
  const powerOn = isTrue(useSourceRead(node.props.powerSourceId, ['roomPowerOn']));
  const frame = useRef<HTMLDivElement>(null);
  const width = useElementWidth(frame);
  const { appearance, text, override } = useAppearance(node.id, node.props);
  const badge = useBadge(node.badge, `${node.id}/badge`);
  const familyName = useSourceRead(node.props.sourceId, ['family']);
  const active = useSourceRead(node.props.sourceId, ['isActive']), state = useSourceRead(node.props.sourceId, ['state']), phase = useSourceRead(node.props.sourceId, ['phase']);
  const facts = { projection: useSourceRead(node.props.sourceId, ['projection']), format: useSourceRead(node.props.sourceId, ['format']), count: useSourceRead(node.props.sourceId, ['count']), total: useSourceRead(node.props.sourceId, ['total']),
    unavailableCount: useSourceRead(node.props.sourceId, ['unavailableCount']) };
  const hasAggregate = isTrue(useSourceRead(node.props.sourceId, ['hasAggregate']));
  const said = (read: { status: string; value?: unknown }) => read.status === 'value' ? read.value : undefined;
  const words = override ?? overviewLine(node.props.words, { projection: said(facts.projection), format: said(facts.format), count: said(facts.count), total: said(facts.total), phase: said(phase), hasAggregate }, text);
  const missing = said(facts.unavailableCount);
  const unavailableWord = node.props.words?.unavailable ?? (status?.kind === 'model' && status.model === 'home-status@1' ? status.labels.unavailable : 'Unavailable');
  // Members that cannot be read are said, not shown (`ServerUIHomeStatus.projectState`, `spoken`).
  const missingNote = said(phase) === 'ready' && typeof missing === 'number' && missing > 0
    ? said(facts.projection) === 'contacts' && said(facts.format) === 'room' && unavailableWord === 'Unavailable' ? `${pluralCount(missing, 'sensor')} unavailable` : `${missing} ${unavailableWord}` : undefined;
  const name = (familyName.status === 'value' && typeof familyName.value === 'string' && familyName.value in families ? familyName.value : 'neutral') as FamilyName;
  const unavailable = phase.status === 'value' && phase.value === 'unavailable';
  const fill = unavailable ? undefined : rgb(appearance.fill), glyph = unavailable ? undefined : rgb(appearance.glyph);
  const lit = !unavailable && (isTrue(active) || Boolean(fill));
  const look = familyLook(name, lit && !fill);
  const hidden = node.props.hidesContactSubtitle && name === 'contact' && state.status === 'value' && quietContactStates.includes(String(state.value));
  const paint = fill ?? look.fill;
  const withPower = Boolean(node.action && node.props.powerSourceId);
  // An Automatic width (`layout.span` unset) is sized by the words the tile shows, and they stay on one line (`UKGlassTileView.isContentAware`).
  const automatic = node.layout.span === undefined;
  const widths = overviewTileWidths(node.title, hidden ? '' : words, { chevron: Boolean(node.action), power: withPower, textScale });
  useMinimumReport(widths.minimum);
  const chevron = node.action && <ChevronRight className="sh-tile-chevron" size={14} aria-hidden="true"/>;
  const face = <Face icon={appearance.icon} title={node.title} line={hidden ? '' : words} action={node.action} badge={badge} unavailable={unavailable} lit={Boolean(paint) || look.className === 'sh-lit-warm'}
    className={`${fill ? 'sh-colored' : look.className} ${automatic ? 'sh-one-line' : ''}`.trim()}
    style={{ ...(!unavailable ? { '--glyph': glyph ?? look.glyph } : {}), ...(paint ? { '--fill': paint } : {}) } as CSSProperties}>
    {missingNote && <span className="sh-visually-hidden" data-testid="overview-missing-spoken">{`, ${missingNote}`}</span>}
    {!withPower && chevron}
  </Face>;
  if (!withPower) return face;
  const fit = tileFit(width, widths);
  return <div ref={frame} className="sh-tile-parts" data-fit={fit} style={{ '--reserve': `${fit === 'below' ? 14 : 44 + 28 + 22}px` } as CSSProperties}>
    {face}
    <span className="sh-tile-discs"><UseButton className="sh-tile-disc" label={`${powerOn ? 'Turn Off' : 'Turn On'} ${node.title} lights`} disabled={!powerReady} onPress={() => {
      if (!powerReady || power?.kind !== 'model' || power.model !== 'home-light@1') return;
      const target = power.inputs.entityId.value;
      const members = power.inputs.memberEntityIds?.map(member => member.value) ?? [];
      // Only the Preview overlay fans the aggregate change out to its members.
      run({ type: 'call-service', domain: target.split('.')[0], service: powerOn ? 'turn_off' : 'turn_on',
        target: { entity_id: { type: 'literal', value: [...new Set([target, ...members])] } } });
    }}><Power size={18}/></UseButton></span>
    {chevron}
  </div>;
}
