// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatePreview } from '../src/preview2/render-context';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { installLightTemplates, lightTemplateRef } from '../src/shared/composition/light-templates';
import { previewTile } from '../src/shared/composition/state-style-preview';
import { builtInStyle, type StateStyleLibrary } from '../src/shared/composition/state-styles';

afterEach(cleanup);
const home = homeDomains.document as unknown as CompositionDocument;
const icon = { type: 'sf-symbol', name: 'circle', rendering: 'canonical', unavailable: 'fallback' } as const;
const tile = (binding: Record<string, unknown>): CompositionNode =>
  ({ id: 'tile-lock', title: 'Front lock', type: 'state-tile', layout: { span: 1 }, icon, props: {}, binding }) as unknown as CompositionNode;

/** Draws one state tile in a one-page document and returns the tile's element. */
function draw(binding: Record<string, unknown>, state: string, stateStyles?: StateStyleLibrary) {
  const base = home.pages[0];
  const document = { ...home, stateStyles, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
    pages: [{ ...base, toolbar: { type: 'inherit' }, components: [tile(binding)] }], modals: [] } as unknown as CompositionDocument;
  const house = houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state }] });
  const view = render(<Preview2 document={document} mode="edit" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
  return view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!;
}

describe('the state tile in the preview', () => {
  it('draws the words and class of the built-in style for the entity state', () => {
    const lock = draw({ entityId: 'lock.demo_front', builtIn: 'lock' }, 'jammed');
    expect(lock.textContent).toContain(previewTile(builtInStyle('lock')!, 'jammed').text);
    expect(lock.querySelector('.sh-class-error')).toBeTruthy();
  });
  it('lights a resting unlocked tile and leaves a locked one unlit', () => {
    expect(draw({ entityId: 'lock.demo_front', builtIn: 'lock' }, 'unlocked').querySelector('.sh-lit')).toBeTruthy();
    cleanup();
    expect(draw({ entityId: 'lock.demo_front', builtIn: 'lock' }, 'locked').querySelector('.sh-lit')).toBeNull();
  });
  it('puts an arc in the disc place for an in-progress state with no tap', () => {
    const lock = draw({ entityId: 'lock.demo_front', builtIn: 'lock' }, 'locking');
    expect(lock.querySelector('[data-testid="state-arc"]')).toBeTruthy();
    expect(lock.querySelector('.sh-effect-arc-spinner')).toBeTruthy();
  });
  it('honours a per-state text override', () => {
    const lock = draw({ entityId: 'lock.demo_front', builtIn: 'lock', overrides: [{ state: 'locked', text: 'Secured' }] }, 'locked');
    expect(lock.textContent).toContain('Secured');
  });
  it('prefers the library style by id over the built-in one', () => {
    const style = { ...builtInStyle('lock')!, id: 'house-lock', name: 'House lock', base: 'lock', rules: builtInStyle('lock')!.rules.map(rule => rule.states?.includes('locked') ? { ...rule, text: 'Bolted' } : rule) };
    const lock = draw({ entityId: 'lock.demo_front', styleId: 'house-lock', builtIn: 'lock' }, 'locked', { styles: [style] } as unknown as StateStyleLibrary);
    expect(lock.textContent).toContain('Bolted');
  });
  it('degrades to Unavailable when no style resolves', () => {
    const view = draw({ entityId: 'lock.demo_front', styleId: 'missing' }, 'locked');
    expect(view.textContent).toContain('Unavailable');
    expect(view.querySelector('.sh-tile')?.classList.contains('sh-unavailable')).toBe(true);
  });
  it('marks a provider face projection as native-only instead of deriving a face from a sensor state', () => {
    const face = draw({ sourceId: 'bed-demo', projection: 'tile-face@1' }, 'jammed');
    expect(face.querySelector('[data-testid="state-native-face"]')?.textContent).toBe('Native face');
    expect(face.textContent).not.toContain('jammed');
    expect(face.querySelector('.sh-class-error')).toBeNull();
  });
  it('previews a Wake face with authored title, icon and route, never a fabricated runtime subtitle', () => {
    const base = home.pages[0];
    const modal = home.modals[0];
    const wake = {
      ...tile({ sourceId: 'wake-demo', projection: 'wake-tile-face@1' }),
      title: 'Wake light', icon: { ...icon, name: 'sunrise' },
      props: { providerFeedback: { label: 'Wake light', unavailableText: 'Wake unavailable' } },
      action: { type: 'present', modalId: modal.id, arguments: {}, ifPresented: 'reject' },
    } as CompositionNode;
    const document = {
      ...home, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
      pages: [{ ...base, toolbar: { type: 'inherit' }, components: [wake] }],
    } as unknown as CompositionDocument;
    const onSurfaceChange = vi.fn();
    const house = houseFrom({ states: [{ entityId: 'sensor.demo_wake', name: 'Wake', state: 'ramping' }] });
    const view = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: base.id }} onSurfaceChange={onSurfaceChange}
      onSelect={vi.fn()} window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const face = view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!;
    expect(face.textContent).toContain('Wake light');
    expect(face.textContent).not.toContain('ramping');
    expect(face.textContent).not.toContain('Wake unavailable');
    expect(face.querySelector('[data-testid="state-native-face"]')?.textContent).toBe('Native Wake face');
    expect(face.querySelector('.sh-tile-glyph [data-icon]')?.getAttribute('data-icon')).toBe('sunrise');
    fireEvent.click(within(face).getByRole('button'));
    expect(onSurfaceChange).toHaveBeenCalledWith({ kind: 'modal', id: modal.id });
  });
});

/** The tile in Edit with a state forced on it, or in Use with the house's own state. */
function drawForced(binding: Record<string, unknown>, house: string, options: { forced?: StatePreview; mode?: 'edit' | 'use'; onCall?: (summary: string) => void } = {}) {
  const base = home.pages[0];
  const document = { ...home, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
    pages: [{ ...base, toolbar: { type: 'inherit' }, components: [tile(binding)] }], modals: [] } as unknown as CompositionDocument;
  const states = houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state: house }] });
  const element = (forced?: StatePreview) => <Preview2 document={document} mode={options.mode ?? 'edit'} surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} house={states} overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={options.onCall} statePreview={forced}/>;
  const view = render(element(options.forced));
  return { ...view, again: () => view.rerender(element()), tile: () => view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!, press: () => view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"] button, button[data-sel="node:tile-lock"]')! };
}

describe('the state tile in a state Show state forces', () => {
  const lock = { entityId: 'lock.demo_front', builtIn: 'lock' };
  const forced = (state: string, phase?: 'sending' | 'failed'): StatePreview => ({ nodeId: 'tile-lock', state, ...(phase ? { phase } : {}) });

  it.each([
    ['locked', undefined, 'a resting tile'], ['open', undefined, 'a warning'], ['jammed', undefined, 'an error'], ['locking', undefined, 'an in-progress state with a tap'],
    ['unlocking', undefined, 'an in-progress state with a tap'], ['unavailable', undefined, 'an unavailable state'],
    ['locked', 'sending', 'sending'], ['locked', 'failed', 'a request that did not answer'],
  ] as const)('draws what previewTile returns for %s (%s: %s)', (state, phase, _words) => {
    const look = previewTile(builtInStyle('lock')!, state, [], { inFlight: phase === 'sending', failed: phase === 'failed' }, 'circle');
    const drawn = drawForced(lock, 'unlocked', { forced: forced(state, phase) }).tile();
    expect(drawn.textContent).toContain(look.text);
    expect(drawn.querySelector(`.sh-class-${look.colour.class}`)).toBeTruthy();
    expect(drawn.querySelector(`.sh-effect-${look.indicator}`)).toBeTruthy();
    expect(Boolean(drawn.querySelector('[data-testid="state-arc"]'))).toBe(look.showsArc);
    expect(drawn.querySelector('[data-testid="state-voiceover"]')?.textContent).toBe(look.voiceOver);
  });

  it('draws an arc for an in-progress state with no tap, and not while it has one', () => {
    const arcStyle = { ...builtInStyle('lock')!, rules: builtInStyle('lock')!.rules.map(rule => rule.class === 'in-progress' ? { ...rule, action: undefined } : rule) };
    const library = { type: 'state-styles@1', styles: [{ ...arcStyle, id: 'no-tap', base: 'lock' }] } as unknown as StateStyleLibrary;
    const view = drawWithLibrary({ ...lock, styleId: 'no-tap' }, library, forced('locking'));
    expect(view.querySelector('[data-testid="state-arc"]')).toBeTruthy();
    cleanup();
    // A garage door that is opening can be stopped, so its disc stays and no arc stands in.
    expect(drawForced({ entityId: 'cover.demo_garage', builtIn: 'garage-door' }, 'closed', { forced: forced('opening') }).tile().querySelector('[data-testid="state-arc"]')).toBeNull();
  });

  it('applies the tile’s own override to the forced state', () => {
    const drawn = drawForced({ ...lock, overrides: [{ state: 'jammed', text: 'Stuck' }] }, 'locked', { forced: forced('jammed') }).tile();
    expect(drawn.textContent).toContain('Stuck');
  });

  it('ignores a state forced on another tile, and in Use', () => {
    const other = drawForced(lock, 'locked', { forced: { nodeId: 'someone-else', state: 'jammed' } }).tile();
    expect(other.querySelector('.sh-class-error')).toBeNull();
    cleanup();
    const use = drawForced(lock, 'locked', { forced: forced('jammed'), mode: 'use' }).tile();
    expect(use.querySelector('.sh-class-error')).toBeNull();
  });

  it('returns to the entity’s own state when nothing is forced', () => {
    const view = drawForced(lock, 'locked', { forced: forced('jammed') });
    expect(view.tile().querySelector('.sh-class-error')).toBeTruthy();
    view.again();
    expect(view.tile().querySelector('.sh-class-error')).toBeNull();
    expect(view.tile().querySelector('.sh-class-resting')).toBeTruthy();
  });
});

function drawWithLibrary(binding: Record<string, unknown>, library: StateStyleLibrary, forced: StatePreview) {
  const base = home.pages[0];
  const document = { ...home, stateStyles: library, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
    pages: [{ ...base, toolbar: { type: 'inherit' }, components: [tile(binding)] }], modals: [] } as unknown as CompositionDocument;
  const view = render(<Preview2 document={document} mode="edit" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} house={houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state: 'locked' }] })} overlay={emptyOverlay} onOverlayChange={vi.fn()} statePreview={forced}/>);
  return view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!;
}

describe('a tap on a state tile in Use', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const lock = { entityId: 'lock.demo_front', builtIn: 'lock' };

  it('plays the in-progress look while a tap declares a power-state intent, for a second at least, until the house confirms or the style settles', () => {
    const declaring = { ...builtInStyle('lock')!, id: 'declares', base: 'lock', request: { ...builtInStyle('lock')!.request, pendingStates: { unlock: 'unlocked' } } };
    const library = { type: 'state-styles@1', styles: [declaring] } as unknown as StateStyleLibrary;
    const calls: string[] = [];
    const base = home.pages[0];
    const document = { ...home, stateStyles: library, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null }, pages: [{ ...base, toolbar: { type: 'inherit' }, components: [tile({ entityId: 'lock.demo_front', styleId: 'declares' })] }], modals: [] } as unknown as CompositionDocument;
    const view = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state: 'locked' }] })} overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={summary => calls.push(summary)}/>);
    const element = view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!;
    expect(element.querySelector('.sh-class-in-progress')).toBeNull();
    act(() => { fireEvent.click(element.querySelector('button')!); });
    expect(calls).toEqual(['Front lock: Unlock']);
    expect(element.querySelector('.sh-class-in-progress')).toBeTruthy();
    expect(element.querySelector('[data-testid="state-arc"]')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(900); });
    expect(element.querySelector('.sh-class-in-progress')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(200); });
    // The house (a static snapshot here) has not confirmed the declared state, so the look outlasts the one-second flap guard.
    expect(element.querySelector('.sh-class-in-progress')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(900); });
    // The style's settle timeout (2 s) clears the pending declaration; the tile shows the entity's own state again.
    expect(element.querySelector('.sh-class-in-progress')).toBeNull();
    expect(element.querySelector('.sh-class-resting')).toBeTruthy();
    expect(calls).toEqual(['Front lock: Unlock']);
  });

  it('keeps the resting look for a tap whose style declares no power-state intent, and notes the simulated call', () => {
    const calls: string[] = [];
    const view = drawForced(lock, 'locked', { mode: 'use', onCall: summary => calls.push(summary) });
    expect(view.tile().querySelector('.sh-class-in-progress')).toBeNull();
    act(() => { fireEvent.click(view.press()); });
    expect(calls).toEqual(['Front lock: Unlock']);
    expect(view.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(view.tile().querySelector('.sh-class-resting')).toBeTruthy();
  });

  it('asks first when the state’s tap asks, and plays only after Confirm', () => {
    const asking = { ...builtInStyle('lock')!, id: 'asks', base: 'lock', rules: builtInStyle('lock')!.rules.map(rule => rule.states.includes('locked') ? { ...rule, action: { ...rule.action!, confirmation: { title: 'Unlock the door?', message: 'It will stay unlocked.', confirmVerb: 'Unlock' } } } : rule) };
    const library = { type: 'state-styles@1', styles: [asking] } as unknown as StateStyleLibrary;
    const calls: string[] = [];
    const base = home.pages[0];
    const document = { ...home, stateStyles: library, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null }, pages: [{ ...base, toolbar: { type: 'inherit' }, components: [tile({ entityId: 'lock.demo_front', styleId: 'asks' })] }], modals: [] } as unknown as CompositionDocument;
    const view = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state: 'locked' }] })} overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={summary => calls.push(summary)}/>);
    act(() => { fireEvent.click(view.container.querySelector('[data-sel="node:tile-lock"] button, button[data-sel="node:tile-lock"]')!); });
    expect(view.container.querySelector('.sh-alert-box')?.textContent).toContain('Unlock the door?');
    expect(calls).toEqual([]);
    act(() => { fireEvent.click([...view.container.querySelectorAll('.sh-alert-box button')].find(button => button.textContent === 'Unlock')!); });
    expect(calls).toEqual(['Front lock: Unlock']);
  });

  it('does nothing on a tap in Edit, and nothing on an unavailable state', () => {
    const calls: string[] = [];
    const edit = drawForced(lock, 'locked', { mode: 'edit', onCall: summary => calls.push(summary) });
    act(() => { fireEvent.click(edit.press() ?? edit.tile()); });
    cleanup();
    const gone = drawForced(lock, 'unavailable', { mode: 'use', onCall: summary => calls.push(summary) });
    act(() => { fireEvent.click(gone.press() ?? gone.tile()); });
    expect(calls).toEqual([]);
  });

  it('drops off-state glyph tint while swiping a light tile up from off, keeps band:false faces unchanged, and preserves custom styles by default', () => {
    const base = home.pages[0];
    // Default install preserves existing maker-authored styles with matching IDs.
    const preserved = installLightTemplates(home as unknown as CompositionDocument);
    const preservedStyle = preserved.stateStyles?.styles.find(style => style.id === 'light-power');
    expect(preservedStyle).toEqual((home as unknown as CompositionDocument).stateStyles?.styles.find(style => style.id === 'light-power'));

    const withTemplates = installLightTemplates({
      ...home,
      navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
      pages: [{
        ...base,
        toolbar: { type: 'inherit' },
        components: [lightTemplateRef('tile-dimmer', 'Lamp', 'light.demo_lamp')],
      }],
      modals: [],
    } as unknown as CompositionDocument, { overwrite: true });

    const renderLamp = (state: 'off' | 'on', brightness?: number, doc: CompositionDocument = withTemplates) => {
      const house = houseFrom({
        states: [{
          entityId: 'light.demo_lamp',
          name: 'Lamp',
          state,
          supportedColorModes: ['brightness'],
          ...(brightness !== undefined ? { brightness } : {}),
        }],
      });
      const view = render(<Preview2 document={doc} mode="use" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
        window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
      const frame = view.container.querySelector<HTMLElement>('[data-testid="swipe-frame"]')!;
      Object.defineProperty(frame, 'offsetWidth', { value: 200, configurable: true });
      frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 64, right: 200, bottom: 64, x: 0, y: 0, toJSON: () => ({}) });
      frame.setPointerCapture = vi.fn();
      frame.releasePointerCapture = vi.fn();
      return { view, frame };
    };

    const pointer = (type: string, pointerId: number, clientX: number, clientY: number) =>
      Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY }), { pointerId });

    // Off at rest -> neutral gray tint; dragging up -> filled amber face with no off-state glyph tint override.
    const offView = renderLamp('off');
    const offTile = () => offView.view.container.querySelector<HTMLElement>('.sh-state-tile')!;
    const offParts = () => offView.view.container.querySelector<HTMLElement>('.sh-tile-parts')!;
    expect(offTile().classList.contains('sh-filled')).toBe(false);
    expect(offTile().classList.contains('sh-glyph-tinted')).toBe(true);
    expect(offView.frame.getAttribute('role')).toBe('slider');
    act(() => {
      offView.frame.dispatchEvent(pointer('pointerdown', 1, 10, 32));
      window.dispatchEvent(pointer('pointermove', 1, 140, 32));
    });
    expect(offTile().classList.contains('sh-filled')).toBe(true);
    expect(offTile().classList.contains('sh-glyph-tinted')).toBe(false);
    expect(offParts().getAttribute('data-face')).toBe('rest');
    act(() => { window.dispatchEvent(pointer('pointerup', 1, 140, 32)); });
    cleanup();

    // On at rest -> filled face; dragging down to 0 -> unfilled resting face.
    const onView = renderLamp('on', 128);
    const onTile = () => onView.view.container.querySelector<HTMLElement>('.sh-state-tile')!;
    const onParts = () => onView.view.container.querySelector<HTMLElement>('.sh-tile-parts')!;
    expect(onTile().classList.contains('sh-filled')).toBe(true);
    expect(onParts().getAttribute('data-face')).toBe('rest');
    act(() => {
      onView.frame.dispatchEvent(pointer('pointerdown', 2, 120, 32));
      window.dispatchEvent(pointer('pointermove', 2, 0, 32));
    });
    expect(onTile().classList.contains('sh-filled')).toBe(false);
    expect(onParts().getAttribute('data-face')).toBe('rest');
    act(() => { window.dispatchEvent(pointer('pointerup', 2, 0, 32)); });
    cleanup();

    // band: false leaves the resting face (filled, glyph tint, subtitle) untouched during drag.
    const noBandDoc: CompositionDocument = {
      ...withTemplates,
      componentLibrary: (withTemplates.componentLibrary ?? []).map(entry =>
        entry.id !== 'tpl-light-tile' ? entry : {
          ...entry,
          node: { ...entry.node, props: { ...(entry.node as any).props, swipe: { ...(entry.node as any).props.swipe, band: false, rest: 'none' } } },
        }),
    };
    const noBandView = renderLamp('off', undefined, noBandDoc);
    const noBandTile = () => noBandView.view.container.querySelector<HTMLElement>('.sh-state-tile')!;
    const noBandLine = () => noBandView.view.container.querySelector<HTMLElement>('.sh-tile-line')?.textContent;
    expect(noBandTile().classList.contains('sh-filled')).toBe(false);
    expect(noBandTile().classList.contains('sh-glyph-tinted')).toBe(true);
    expect(noBandLine()).toBe('Off');
    act(() => {
      noBandView.frame.dispatchEvent(pointer('pointerdown', 3, 10, 32));
      window.dispatchEvent(pointer('pointermove', 3, 140, 32));
    });
    expect(noBandTile().classList.contains('sh-filled')).toBe(false);
    expect(noBandTile().classList.contains('sh-glyph-tinted')).toBe(true);
    expect(noBandLine()).toBe('Off');
    act(() => { window.dispatchEvent(pointer('pointerup', 3, 140, 32)); });
    cleanup();

    // band: true without filledWhen keeps the face but still shows the dragged subtitle.
    const noFilledWhenDoc: CompositionDocument = {
      ...withTemplates,
      componentLibrary: (withTemplates.componentLibrary ?? []).map(entry =>
        entry.id !== 'tpl-light-tile' ? entry : {
          ...entry,
          node: { ...(entry.node as any), filledWhen: undefined },
        }),
    };
    const noFillView = renderLamp('off', undefined, noFilledWhenDoc);
    const noFillTile = () => noFillView.view.container.querySelector<HTMLElement>('.sh-state-tile')!;
    const noFillLine = () => noFillView.view.container.querySelector<HTMLElement>('.sh-tile-line')?.textContent;
    expect(noFillTile().classList.contains('sh-filled')).toBe(false);
    expect(noFillTile().classList.contains('sh-glyph-tinted')).toBe(true);
    expect(noFillLine()).toBe('Off');
    act(() => {
      noFillView.frame.dispatchEvent(pointer('pointerdown', 4, 10, 32));
      window.dispatchEvent(pointer('pointermove', 4, 140, 32));
    });
    expect(noFillTile().classList.contains('sh-filled')).toBe(false);
    expect(noFillTile().classList.contains('sh-glyph-tinted')).toBe(true);
    expect(noFillLine()).toBe('70%');
    act(() => { window.dispatchEvent(pointer('pointerup', 4, 140, 32)); });
  });
});
