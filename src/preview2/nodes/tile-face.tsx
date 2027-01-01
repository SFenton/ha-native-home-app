import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { CompositionActionSlot } from '../../shared/composition/schema';
import { useRender } from '../render-context';
import { faceState, useFaceReport } from '../grid-groups';
import { Badge, Glyph, Pressable, type BadgeFace, type SfSymbol } from './shared';
import { grabberFrostedSprite, grabberInBand, grabberInkPolarity, grabberPlacement, grabberScissorSplit, grabberSharpSprite, swipeTrackStyle, useGrabberLayout, type SwipeTrackInsets } from './swipe';

/** The tile face: glyph, title and a line of state, in the tinted-glass finish. `lit` is the active state. */
export function Face({ icon, title, line, action, press, lit, style, className = '', children, ornaments, badge, enabled = true, unavailable = false, split = false, bandClip = false, bandInk, chevron, grabber, selected, artwork }: {
  icon?: SfSymbol; title: string; line?: string; action?: CompositionActionSlot; /** A tap that is not a document action (a state tile's own). */ press?: () => void; lit?: boolean; style?: CSSProperties; className?: string; children?: ReactNode;
  ornaments?: ReactNode;
  grabber?: { track: SwipeTrackInsets; level: number; dragging: boolean; restInk?: string; restSolidInk?: string; bandInk?: string; bandSolidInk?: string; band: boolean; showsArc?: boolean };
  /** The count in the corner: nothing for none, 0 or no value. */ badge?: BadgeFace | null;
  /** False while the tile's `enabledWhen` does not hold (`sh.enabled-when@1`). */ enabled?: boolean;
  /** The tile's entity cannot answer: its icon keeps the muted grey at 50% and its line the secondary ink (`sh.tile-ink-default@1`). */ unavailable?: boolean;
  split?: boolean; bandClip?: boolean; bandInk?: boolean; chevron?: ReactNode;
  selected?: boolean;
  artwork?: { placement: 'icon' | 'fill'; image?: ReactNode };
}) {
  const { mode, surface = 'page' } = useRender();
  const [tile, setTile] = useState<HTMLElement | null>(null);
  const layout = useGrabberLayout(tile, grabber?.track, `${icon?.name ?? ''}\0${title}\0${line ?? ''}\0${grabber?.showsArc ? 1 : 0}`, Boolean(grabber?.dragging));
  const rtl = layout.rtl;
  const pill = grabber ? grabberPlacement({ level: grabber.level, tileWidth: layout.width, tileHeight: layout.height, track: grabber.track, dragging: grabber.dragging, rtl }) : undefined;
  const prevPill = useRef<{ x: number; width: number; level: number } | undefined>(undefined);
  const glideTimer = useRef<number | undefined>(undefined);
  const [glide, setGlide] = useState<{ minX: number; maxX: number } | undefined>(undefined);
  useEffect(() => () => { window.clearTimeout(glideTimer.current); }, []);
  useLayoutEffect(() => {
    if (!grabber || !pill?.visible || grabber.dragging) {
      prevPill.current = pill?.visible ? { x: pill.x, width: pill.width, level: grabber?.level ?? 0 } : undefined;
      window.clearTimeout(glideTimer.current);
      glideTimer.current = undefined;
      setGlide(undefined);
      return;
    }
    const previous = prevPill.current;
    prevPill.current = { x: pill.x, width: pill.width, level: grabber.level };
    const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!previous || reduced || previous.level === grabber.level || previous.x === pill.x) return;
    setGlide(current => ({
      minX: Math.min(current ? current.minX : Infinity, previous.x, pill.x),
      maxX: Math.max(current ? current.maxX : -Infinity, previous.x + previous.width, pill.x + pill.width),
    }));
    window.clearTimeout(glideTimer.current);
    glideTimer.current = window.setTimeout(() => { glideTimer.current = undefined; setGlide(undefined); }, 240);
  }, [Boolean(grabber), grabber?.dragging, grabber?.level, pill?.visible, pill?.x, pill?.width]);
  const activeGlide = !grabber?.dragging ? glide : undefined;
  const scissor = pill && grabber ? grabberScissorSplit({
    pillX: pill.x, pillWidth: pill.width, zoneMinX: layout.zone?.minX, zoneMaxX: layout.zone?.maxX, tileWidth: layout.width, rtl, available: pill.visible,
    sweepMinX: activeGlide?.minX, sweepMaxX: activeGlide?.maxX,
  }) : undefined;
  const inBand = grabber && grabber.band && grabberInBand(grabber.level, layout.width, grabber.track.trailing, rtl, grabber.track.leading, grabber.dragging);
  const grabberInk = grabber ? (inBand
    ? (layout.solid ? grabber.bandSolidInk ?? grabber.bandInk : grabber.bandInk) ?? (surface === 'sheet' ? undefined : '#FFFFFF')
    : (layout.solid ? grabber.restSolidInk ?? grabber.restInk : grabber.restInk)) : undefined;
  const polarity = grabber ? grabberInkPolarity(grabberInk, layout.dark, surface) : undefined;
  const sharpSprite = grabber && pill && polarity ? grabberSharpSprite(pill.width, pill.height, polarity, grabber.dragging) : undefined;
  const sharpContrastSprite = grabber && pill && polarity ? grabberSharpSprite(pill.width, pill.height, polarity, grabber.dragging, true) : undefined;
  const frostedSprite = grabber && pill && polarity ? grabberFrostedSprite(pill.width, pill.height, polarity, grabber.dragging) : undefined;
  useFaceReport(faceState(unavailable, Boolean(lit)));
  const foreground = <>
    {icon && <span className="sh-tile-glyph">{artwork?.placement === 'icon' ? artwork.image : <Glyph symbol={icon} size={24}/>}</span>}
    <span className="sh-tile-title"><span className="sh-tile-text-ink">{title}</span></span>
    {line ? <span className="sh-tile-line"><span className="sh-tile-text-ink">{line}</span></span> : null}
    {chevron}
  </>;
  const host = grabber && pill && scissor ? <span className="sh-swipe-grabber-host" data-region={inBand ? 'band' : 'rest'} data-swiping={grabber.dragging ? 'true' : undefined}
    data-grabber-polarity={polarity} hidden={!pill.visible} aria-hidden="true" style={{ '--sh-grabber-x': `${pill.x}px`, '--sh-grabber-y': `${pill.y}px`,
      '--sh-grabber-width': `${pill.width}px`, '--sh-grabber-height': `${pill.height}px`,
      ...(sharpSprite ? { '--sh-grabber-sharp-sprite': `url("${sharpSprite}")` } : {}),
      ...(sharpContrastSprite ? { '--sh-grabber-sharp-contrast-sprite': `url("${sharpContrastSprite}")` } : {}),
      ...(frostedSprite ? { '--sh-grabber-frosted-sprite': `url("${frostedSprite}")` } : {}) } as CSSProperties}>
    <span className="sh-swipe-grabber-sharp-clip" data-visible={scissor.sharp.visible} style={{ clipPath: scissor.sharp.clip }}><span className="sh-swipe-grabber-pill" data-grabber-layer="sharp" onTransitionEnd={event => { if (event.propertyName === 'left') { window.clearTimeout(glideTimer.current); glideTimer.current = undefined; setGlide(undefined); } }}/></span>
    <span className="sh-swipe-grabber-frosted-clip" data-visible={scissor.frosted.visible} style={{ clipPath: scissor.frosted.clip }}><span className="sh-swipe-grabber-pill" data-grabber-layer="frosted"/></span>
  </span> : null;
  const body = <>
    {artwork?.placement === 'fill' && artwork.image}
    {ornaments}
    {host}
    {bandInk ? <><div className="sh-tile-body">{foreground}</div>{bandClip && <div className="sh-tile-band-ink" aria-hidden="true" inert>{foreground}</div>}</> : foreground}
    {children}
    <Badge badge={badge}/>
  </>;
  // A tile that does nothing is flat: no sheen or outline (`TileBehavior.inert`).
  const flat = !action && !press && !grabber && !className.includes('sh-state-tile');
  const tileStyle = grabber ? { ...style, ...swipeTrackStyle(grabber.track) } : style;
  const extra = { 'data-partial': split ? 'true' : undefined, 'data-band-clip': bandClip ? 'true' : undefined, 'data-swipe-track': grabber ? 'bounded' : undefined, 'data-selected': selected ? 'true' : undefined, 'aria-current': selected ? 'page' as const : undefined };
  if (press) return <button ref={setTile as Ref<HTMLButtonElement>} type="button" className={`sh-tile ${lit ? 'sh-lit' : ''} ${unavailable ? 'sh-unavailable' : ''} sh-pressable ${className}`.trim()} style={tileStyle} disabled={!enabled} data-disabled={enabled ? undefined : ''} {...extra}
    onClick={() => { if (mode === 'use' && enabled) press(); }}>{body}</button>;
  return <Pressable elementRef={setTile} action={action} enabled={enabled} className={`sh-tile ${lit ? 'sh-lit' : ''} ${unavailable ? 'sh-unavailable' : ''} ${action ? 'sh-pressable' : ''} ${flat ? 'sh-flat' : ''} ${className}`.trim()} style={tileStyle} {...extra}>{body}</Pressable>;
}
