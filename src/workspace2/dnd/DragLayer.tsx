import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MobileTouchSensor } from './mobile-drag';
import type { SelectionKey } from '../../preview2/model';
import { PreviewInkContext } from '../../preview2/ink';
import type { Destination } from '../add/insert';
import type { Workspace2 } from '../useWorkspace2';
import { cueFor, locateOnCanvas, type Cue, type Hit } from './geometry';
import { insertType } from '../add/insert';
import { tileType } from '../add/catalog';
import { useAdd } from '../add/AddHost';
import { insertPlace } from '../linked';
import { libraryById } from '../../shared/composition/components';
import { isRegisteredEntityTemplate } from '../../shared/composition/templates';
import { movedIntoProblems, moveToSlot, placementOf, spoken, validSlots } from './moves';
import { measureBefore, playSettle, settleGhost } from './settle';
import { SHEET_SNAP_EVENT } from '../editors/EditorRow';
import './dnd.css';

/** The mouse starts a drag after this many pixels (HIG: "once a selection moves about three points"; spec 6 says 4). */
export const MOUSE_SLOP = 4;
/** The touch long press: the existing sensor's values. */
export const TOUCH_DELAY = 220, TOUCH_TOLERANCE = 8;
/** Auto-scroll starts this close to an edge of the scroller. */
export const EDGE = 56;

/** A way to find where a pointer would drop. The canvas and "This Page" each have one. */
export type Locator = (x: number, y: number) => Hit | undefined;

/** What a source gives when it starts a drag. */
export interface BeginArgs {
  key: SelectionKey;
  mode: 'mouse' | 'touch' | 'keyboard';
  point: { x: number; y: number };
  locate: Locator;
  /** The element to copy into the drag image. */
  ghostOf?: HTMLElement | null;
  /** A new node of this catalog type is being carried (from the library); it is added at the drop, not moved. */
  carry?: string;
}

/** The drag API sources use. */
export interface DragApi {
  begin(args: BeginArgs): void;
  move(x: number, y: number): void;
  end(): void;
  cancel(): void;
  /** Picks a node up by keyboard: arrows step through every valid slot, Space drops, Esc cancels. */
  startKeyboard(key: SelectionKey, locate?: (destination: Destination) => Cue | undefined, within?: (destination: Destination) => boolean): void;
  /** A locator that finds where a new node of a catalog type would drop on the canvas. */
  locateNew(type: string): Locator;
  readonly active: boolean;
}
const DragContext = createContext<DragApi | undefined>(undefined);
/** The drag API, or undefined outside the layer. */
export const useDrag = () => useContext(DragContext);

interface Session { carry?: string; key: SelectionKey; mode: BeginArgs['mode']; hit?: Hit; point: { x: number; y: number }; box: { width: number; height: number; dx: number; dy: number }; ghost?: HTMLElement; scale: number }

/** Copies an element into a drag image: the node itself at the preview's scale, lifted and 90% opaque. */
function makeGhost(source: HTMLElement): { element: HTMLElement; width: number; height: number; scale: number } {
  const rect = source.getBoundingClientRect();
  const scale = source.offsetWidth > 0 ? rect.width / source.offsetWidth : 1;
  const wrapper = document.createElement('div');
  wrapper.className = 'sh-preview2 w2-ghost-inner';
  const copy = source.cloneNode(true) as HTMLElement;
  copy.removeAttribute('data-sel'); copy.removeAttribute('data-selected');
  copy.querySelectorAll('[data-sel], .sh-handle-slot, .sh-add-slot').forEach(node => { node.removeAttribute('data-sel'); if (node.matches('.sh-handle-slot, .sh-add-slot')) node.remove(); });
  copy.style.width = `${source.offsetWidth}px`;
  wrapper.append(copy);
  Object.assign(wrapper.style, { width: `${source.offsetWidth}px`, height: `${source.offsetHeight}px`, transform: `scale(${scale})`, transformOrigin: 'top left', overflow: 'visible' });
  return { element: wrapper, width: rect.width, height: rect.height, scale };
}

/** The nearest ancestor of `anchor` (itself included, the page's body excluded) that scrolls along `axis`. */
function scrollerOf(anchor: Element, axis: 'x' | 'y'): HTMLElement | undefined {
  for (let at: Element | null = anchor; at && at !== window.document.body; at = at.parentElement) {
    const style = getComputedStyle(at), overflow = axis === 'y' ? style.overflowY : style.overflowX;
    if (/auto|scroll|overlay/.test(overflow) && (axis === 'y' ? at.scrollHeight > at.clientHeight : at.scrollWidth > at.clientWidth)) return at as HTMLElement;
  }
  return undefined;
}
/**
 * How far a scroller must move, in its own pixels, to bring `start`..`end` (screen pixels along `axis`) into the band a person can see, and 0 when it is there.
 * Vertically the band is the scroller's box inset by its padding, which is where the bars drawn over it end (the preview's navigation and tab bars are padding).
 */
function shortfall(scroller: HTMLElement, axis: 'x' | 'y', start: number, end: number): number {
  const box = scroller.getBoundingClientRect(), size = axis === 'y' ? scroller.clientHeight : scroller.clientWidth;
  if (!size) return 0;
  const scale = (axis === 'y' ? box.height : box.width) / size, style = getComputedStyle(scroller);
  const lead = axis === 'y' ? (parseFloat(style.paddingTop) || 0) * scale : 0, trail = axis === 'y' ? (parseFloat(style.paddingBottom) || 0) * scale : 0;
  const from = (axis === 'y' ? box.top : box.left) + lead, to = (axis === 'y' ? box.bottom : box.right) - trail;
  return (start < from ? start - from : end > to ? end - to : 0) / scale;
}
/**
 * The cue of the slot the keyboard stands on, drawn where the slot is once it is in view. The scrollers that contain the slot (its cue's `anchor`: the nearest
 * one each way) move first, by the least that puts the bar inside the band a person can see and not at all when it is there, and the cue is measured after that:
 * a cue taken before it would be drawn at the old position. A cue with no anchor, or a slot in no scroller, scrolls nothing; no other scroller is ever moved for it.
 */
function revealSlot(destination: Destination, cueOf?: (destination: Destination) => Cue | undefined): Cue | undefined {
  let cue = cueOf?.(destination);
  if (!cue?.anchor) return cue;
  const anchor = cue.anchor;
  const down = scrollerOf(anchor, 'y');
  if (down) {
    const delta = shortfall(down, 'y', cue.line.top, cue.line.top + cue.line.height);
    if (delta) { down.scrollTop += delta; cue = cueOf?.(destination) ?? cue; }
  }
  const across = scrollerOf(anchor, 'x');
  if (across) {
    const delta = shortfall(across, 'x', cue.line.left, cue.line.left + cue.line.width);
    if (delta) { across.scrollLeft += delta; cue = cueOf?.(destination) ?? cue; }
  }
  return cue;
}

/**
 * Drag and drop for the canvas and "This Page" (spec section 6). Sources call `begin`; this layer finds the slot under the
 * pointer, draws the drop cue where the pointer is (an outline on the target container and a bar where the node lands), the
 * drag image, scrolls a scroller near its edge, and on release makes the move: one undo step, the node stays selected.
 * `stage` is the preview's host; mouse and touch (the existing long-press sensor) start on a node there.
 */
export default function DragLayer({ ws, stage, narrow, onError, children }: { ws: Workspace2; stage: HTMLElement | null; narrow: boolean; onError: (message: string) => void; children: ReactNode }) {
  const ink = useContext(PreviewInkContext);
  const [session, setSession] = useState<Session>();
  const [announcement, setAnnouncement] = useState('');
  const live = useRef<Session | undefined>(undefined);
  const add = useAdd();
  const latest = useRef({ ws, onError, add });
  latest.current = { ws, onError, add };
  const locator = useRef<Locator>(() => undefined);
  const scrollRef = useRef({ speed: 0, scroller: null as HTMLElement | null, frame: 0 });
  const keyboard = useRef<{ slots: Destination[]; cursor: number; cue?: (destination: Destination) => Cue | undefined } | undefined>(undefined);
  const ghostHost = useRef<HTMLDivElement>(null);

  const update = useCallback((next: Session | undefined) => { live.current = next; setSession(next); }, []);
  const stopScroll = () => { cancelAnimationFrame(scrollRef.current.frame); scrollRef.current = { speed: 0, scroller: null, frame: 0 }; };
  const snapSheet = (to: 'peek' | 'half') => { if (narrow) window.dispatchEvent(new CustomEvent(SHEET_SNAP_EVENT, { detail: to })); };

  const find = useCallback((x: number, y: number) => {
    const current = live.current;
    if (!current) return;
    update({ ...current, point: { x, y }, hit: locator.current(x, y) });
  }, [update]);

  const tickScroll = useCallback(() => {
    const state = scrollRef.current;
    if (!state.scroller || !state.speed) { state.frame = 0; return; }
    state.scroller.scrollTop += state.speed;
    const point = live.current?.point;
    if (point) find(point.x, point.y);
    state.frame = requestAnimationFrame(tickScroll);
  }, [find]);
  const autoScroll = useCallback((x: number, y: number) => {
    // Only while the drag stays inside a scroller (HIG): the one under the pointer, faster nearer its edge.
    const scroller = document.elementsFromPoint(x, y).find((element): element is HTMLElement => element instanceof HTMLElement && (element.classList.contains('sh-scroll') || element.classList.contains('w2-pages-scroll') || element.classList.contains('w2-this-page-list') || element.classList.contains('w2-level-scroll') || element.classList.contains('w2-lib-scroll'))) ?? null;
    const state = scrollRef.current;
    if (!scroller) { state.speed = 0; return; }
    const box = scroller.getBoundingClientRect();
    const top = y - box.top, bottom = box.bottom - y;
    state.scroller = scroller;
    state.speed = top < EDGE ? -Math.ceil((EDGE - top) / EDGE * 14) : bottom < EDGE ? Math.ceil((EDGE - bottom) / EDGE * 14) : 0;
    if (state.speed && !state.frame) state.frame = requestAnimationFrame(tickScroll);
  }, [tickScroll]);

  const begin = useCallback((args: BeginArgs) => {
    if (live.current) return;
    locator.current = args.locate;
    const ghost = args.ghostOf ? makeGhost(args.ghostOf) : undefined;
    const rect = args.ghostOf?.getBoundingClientRect();
    // Selecting here would open the properties card and move the canvas under the pointer; the drop selects.
    snapSheet('peek');
    update({ carry: args.carry, key: args.key, mode: args.mode, point: args.point, hit: args.locate(args.point.x, args.point.y), ghost: ghost?.element, scale: ghost?.scale ?? 1,
      box: { width: ghost?.width ?? 0, height: ghost?.height ?? 0, dx: rect ? args.point.x - rect.left : 0, dy: rect ? args.point.y - rect.top : 0 } });
    const entry = latest.current.ws.index?.get(args.key);
    if (args.carry?.startsWith('component:')) setAnnouncement(`Picked up ${libraryById(latest.current.ws.document ?? {}).get(args.carry.slice(10))?.name ?? 'a component'}.`);
    else if (args.carry) setAnnouncement(`Picked up ${tileType(args.carry, latest.current.ws.document)?.name ?? 'a new item'}.`);
    else if (entry?.node && args.mode !== 'keyboard') setAnnouncement(`Picked up ${entry.node.title}.`);
  }, [update]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = useCallback((commit: boolean) => {
    const current = live.current;
    stopScroll(); keyboard.current = undefined;
    update(undefined); snapSheet('half');
    if (!current) return;
    const { ws: workspace, onError: fail } = latest.current;
    const document = workspace.document;
    if (!commit || !current.hit || !document) { setAnnouncement(spoken.cancelled); return; }
    const title = workspace.index?.get(current.key)?.node?.title ?? 'item';
    if (current.carry?.startsWith('component:')) {
      const entry = libraryById(document).get(current.carry.slice(10));
      if (entry && isRegisteredEntityTemplate(entry)) {
        latest.current.add?.open(current.hit.destination, undefined, entry.id);
        return;
      }
      // A saved component: a linked place is added at the drop.
      try {
        const added = insertPlace(document, current.carry.slice(10), current.hit.destination);
        workspace.studio.apply(added.document);
        workspace.select(added.key);
        setAnnouncement(`Added ${libraryById(document).get(current.carry.slice(10))?.name ?? 'component'}.`);
      } catch (error) { fail(error instanceof Error ? error.message : String(error)); setAnnouncement(spoken.cancelled); }
      return;
    }
    if (current.carry) {
      // A type that needs an entity or a source asks for it first; the picker then adds the node at the drop.
      const kind = tileType(current.carry, document);
      if (kind && (kind.domains || kind.asks)) { latest.current.add?.open(current.hit.destination, undefined, kind.key); return; }
      // A new node from the library: it is added at the drop, selected, and is one undo step.
      try {
        const added = insertType(document, current.hit.destination, current.carry);
        workspace.studio.apply(added.document);
        workspace.select(added.key);
        setAnnouncement(`Added ${tileType(current.carry, document)?.name ?? 'item'}.`);
      } catch (error) { fail(error instanceof Error ? error.message : String(error)); setAnnouncement(spoken.cancelled); }
      return;
    }
    try {
      const entry = workspace.index?.get(current.key);
      const at = entry ? Number(entry.path.at(-1)) : -1;
      const same = entry && entry.path.slice(0, -1).join('/') === current.hit.destination.list.join('/');
      if (same && (current.hit.destination.index === at || current.hit.destination.index === at + 1)) { workspace.select(current.key); return; }
      // The drop reflows in the next frame: the move is made and shown first, and the compiler's say on it comes after (it is
      // too slow on a large document to wait for), undoing the move if it made the document worse.
      const roots = [stage, window.document.querySelector<HTMLElement>('.w2-this-page-list, .w2-level-list, .w2-tree-list')];
      const before = measureBefore(roots);
      const image = ghostHost.current?.firstElementChild ? ghostHost.current.cloneNode(true) as HTMLElement : undefined;
      if (image) { image.removeAttribute('data-testid'); window.document.body.append(image); }
      const result = moveToSlot(document, current.key, current.hit.destination, { validate: false });
      workspace.studio.apply(result.document);
      startTransition(() => workspace.select(result.key));
      setAnnouncement(spoken.moved(title, result.placement));
      requestAnimationFrame(() => {
        playSettle(roots, before);
        if (image) settleGhost(image, stage?.querySelector(`[data-sel="${result.key}"]`) ?? roots[1]?.querySelector(`[data-row="${result.key}"]`));
        setTimeout(() => {
          if (!movedIntoProblems(document, result.document) || !latest.current.ws.studio.revert(result.document)) return;
          latest.current.onError(`${title} cannot go there`); setAnnouncement(spoken.cancelled);
        }, 60);
      });
    } catch (error) { fail(error instanceof Error ? error.message : String(error)); setAnnouncement(spoken.cancelled); }
  }, [update]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = useCallback((x: number, y: number) => { find(x, y); autoScroll(x, y); }, [find, autoScroll]);
  const cancel = useCallback(() => finish(false), [finish]);
  const end = useCallback(() => finish(true), [finish]);

  const startKeyboard = useCallback((key: SelectionKey, cueOf?: (destination: Destination) => Cue | undefined, within?: (destination: Destination) => boolean) => {
    const document = latest.current.ws.document, index = latest.current.ws.index;
    const entry = index?.get(key);
    if (!document || !entry?.node || live.current) return;
    // A source that moves within one list (the phone's level sheet) limits the slots to it.
    const slots = within ? validSlots(document, key).filter(within) : validSlots(document, key);
    if (within && !slots.length) return;
    keyboard.current = { slots, cursor: -1, cue: cueOf ?? (destination => stage ? cueFor(stage, document, destination) : undefined) };
    live.current = undefined;
    const placement = { position: Number(entry.path.at(-1)) + 1, of: (document.pages.flatMap(p => p.components) as unknown[]).length, title: '' };
    void placement;
    const siblings = (index?.children(entry.parent ?? key) ?? []).length;
    const parentTitle = entry.parent ? index?.get(entry.parent)?.node?.title ?? (document.pages.find(p => `page:${p.id}` === entry.parent)?.title ?? document.modals.find(m => `modal:${m.id}` === entry.parent)?.title ?? '') : '';
    update({ key, mode: 'keyboard', point: { x: 0, y: 0 }, box: { width: 0, height: 0, dx: 0, dy: 0 }, scale: 1 });
    setAnnouncement(spoken.pickedUp(entry.node.title, { position: Number(entry.path.at(-1)) + 1, of: siblings, title: parentTitle }));
  }, [update, stage]);

  // Keyboard: arrows step through every valid slot in document order across containers, Space drops, Esc cancels.
  useEffect(() => {
    if (!session || session.mode !== 'keyboard') return;
    const listener = (event: KeyboardEvent) => {
      const state = keyboard.current, document = latest.current.ws.document;
      if (!state || !document) return;
      const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
      if (step) {
        event.preventDefault(); event.stopPropagation();
        const entry = latest.current.ws.index?.get(session.key);
        const index = latest.current.ws.index;
        const home = entry ? [index?.keys.indexOf(entry.parent ?? session.key) ?? 0, Number(entry.path.at(-1))] : [0, 0];
        const order = (slot: Destination) => [index?.keys.indexOf(slot.owner) ?? 0, slot.index];
        const after = (a: number[], b: number[]) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
        if (state.cursor === -1) {
          const first = step > 0 ? state.slots.findIndex(slot => after(order(slot), home)) : state.slots.map((slot, i) => after(home, order(slot)) ? i : -1).reduce((a, b) => Math.max(a, b), -1);
          // Nothing further that way (the last node pressed down, the first pressed up): it stays where it is rather than jumping to the other end.
          if (first === -1) return;
          state.cursor = first;
        } else state.cursor += step;
        state.cursor = Math.max(0, Math.min(state.slots.length - 1, state.cursor));
        const destination = state.slots[state.cursor];
        if (!destination) return;
        const hit = { destination, cue: revealSlot(destination, state.cue) ?? { line: { left: 0, top: 0, width: 0, height: 0 }, name: '', vertical: false } };
        update({ ...(live.current ?? session), hit });
        setAnnouncement(spoken.over(placementOf(document, session.key, destination)));
      } else if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); finish(true); }
      else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
    };
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, [session?.key, session?.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mouse and touch start on a node in the preview. A click without movement still selects, as before.
  useEffect(() => {
    if (!stage || ws.mode !== 'edit') return;
    const nodeAt = (target: EventTarget | null) => {
      if (!(target instanceof Element) || target.closest('.sh-handle-slot, .sh-add-slot, .sh-link-badge, input, textarea, select')) return undefined;
      const element = target.closest<HTMLElement>('[data-sel^="node:"]');
      return element ? { element, key: element.getAttribute('data-sel') as SelectionKey } : undefined;
    };
    const locate: Locator = (x, y) => ws.document && live.current ? locateOnCanvas(stage, ws.document, live.current.key, x, y) : undefined;
    const suppressClick = () => { const block = (event: MouseEvent) => { event.stopPropagation(); event.preventDefault(); }; window.addEventListener('click', block, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', block, true), 80); };
    const down = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.button !== 0 || live.current) return;
      const found = nodeAt(event.target);
      if (!found) return;
      const start = { x: event.clientX, y: event.clientY };
      let started = false;
      const moved = (e: PointerEvent) => {
        if (!started) {
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < MOUSE_SLOP) return;
          started = true;
          begin({ key: found.key, mode: 'mouse', point: start, locate: (x, y) => ws.document ? locateOnCanvas(stage, ws.document, found.key, x, y) : undefined, ghostOf: found.element });
        }
        e.preventDefault();
        move(e.clientX, e.clientY);
      };
      const up = () => { cleanup(); if (started) { suppressClick(); end(); } };
      const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && started) { cleanup(); suppressClick(); cancel(); } };
      const cleanup = () => { window.removeEventListener('pointermove', moved); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('keydown', key, true); };
      window.addEventListener('pointermove', moved); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); window.addEventListener('keydown', key, true);
    };
    const touch = (event: TouchEvent) => {
      if (event.touches.length !== 1 || live.current) return;
      const found = nodeAt(event.target);
      if (!found) return;
      const point = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      try {
        // The existing long-press sensor: 220 ms within 8 px, then drag; a quick swipe scrolls.
        new MobileTouchSensor({
          event, active: found.key, options: { activationConstraint: { delay: TOUCH_DELAY, tolerance: TOUCH_TOLERANCE } },
          onPending() {}, onAbort() {},
          onStart: (initial?: { x: number; y: number }) => begin({ key: found.key, mode: 'touch', point: initial ?? point, locate: (x, y) => ws.document ? locateOnCanvas(stage, ws.document, found.key, x, y) : undefined, ghostOf: found.element }),
          onMove: (coordinates: { x: number; y: number }) => move(coordinates.x, coordinates.y), onEnd: () => end(), onCancel: () => cancel(),
        } as unknown as ConstructorParameters<typeof MobileTouchSensor>[0]);
      } catch { /* a second finger */ }
    };
    void locate;
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('touchstart', touch, { passive: true });
    return () => { stage.removeEventListener('pointerdown', down); stage.removeEventListener('touchstart', touch); };
  }, [stage, ws.mode, ws.document, begin, move, end, cancel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => stopScroll(), []);
  // The Duo's 3D rig flattens only while a drag runs (`duo-rig.css`), so drop targets can be hit-tested to the pixel.
  useEffect(() => { stage?.toggleAttribute('data-dragging', Boolean(session)); return () => stage?.removeAttribute('data-dragging'); }, [stage, session]);
  // The rig's flatten moves every box under a pointer that holds still, and under a cue drawn by an arrow key: when a half's transform settles, the drop is found again where the pointer is
  // (a keyboard drag redraws the cue of the slot it stands on), since no move or key will say so.
  const dragging = Boolean(session);
  useEffect(() => {
    if (!stage || !dragging) return;
    const settled = (event: TransitionEvent) => {
      const current = live.current;
      if (event.propertyName !== 'transform' || !(event.target as Element).matches?.('.sh-half') || !current) return;
      if (current.mode !== 'keyboard') { find(current.point.x, current.point.y); return; }
      const state = keyboard.current, destination = state && state.cursor >= 0 ? state.slots[state.cursor] : undefined, cue = destination && revealSlot(destination, state?.cue);
      if (destination && cue) update({ ...current, hit: { destination, cue } });
    };
    stage.addEventListener('transitionend', settled);
    return () => stage.removeEventListener('transitionend', settled);
  }, [stage, dragging, find, update]);
  useEffect(() => { const host = ghostHost.current; if (host && session?.ghost) { session.ghost.dataset.ink = ink; host.replaceChildren(session.ghost); } else host?.replaceChildren(); }, [session?.ghost, ink]);

  const locateNew = useCallback((type: string): Locator => (x, y) => stage && latest.current.ws.document ? locateOnCanvas(stage, latest.current.ws.document, 'node:__new__' as SelectionKey, x, y, type) : undefined, [stage]);
  const api = useMemo<DragApi>(() => ({ begin, move, end, cancel, startKeyboard, locateNew, get active() { return Boolean(live.current); } }), [begin, move, end, cancel, startKeyboard, locateNew]);
  const hit = session?.hit;
  return <DragContext.Provider value={api}>
    {children}
    {createPortal(<>
      <div className="w2-sr" role="status" aria-live="assertive" data-testid="drag-announcement">{announcement}</div>
      {session && session.mode !== 'keyboard' && <div ref={ghostHost} className="w2-ghost" data-valid={hit ? '' : undefined} style={{ left: session.point.x - session.box.dx, top: session.point.y - session.box.dy, width: session.box.width, height: session.box.height, opacity: hit ? 0.9 : 0.5, cursor: hit ? 'grabbing' : 'not-allowed' }}/>}
      {session && hit && <>
        {hit.cue.container && <div className="w2-cue-container" data-testid="drop-container" style={{ left: hit.cue.container.left, top: hit.cue.container.top, width: hit.cue.container.width, height: hit.cue.container.height }}><span className="w2-cue-tag">{hit.cue.name}</span></div>}
        <div className="w2-cue-line" data-testid="drop-cue" data-vertical={hit.cue.vertical || undefined} style={{ left: hit.cue.line.left, top: hit.cue.line.top, width: hit.cue.line.width, height: hit.cue.line.height }}/>
      </>}
    </>, window.document.body)}
  </DragContext.Provider>;
}
