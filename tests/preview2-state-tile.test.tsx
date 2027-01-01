// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatePreview } from '../src/preview2/render-context';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { installTemplate, lightTile, templateRef, templatePreview, templates, lightPower, switchPower, booleanPower } from '../src/shared/composition/templates';
import { lightSwipeEnabled, lightSwipeValue } from '../src/shared/composition/light-operands';
import { previewTile } from '../src/shared/composition/state-style-preview';
import { stylePreset, type StateStyleLibrary } from '../src/shared/composition/state-styles';

afterEach(cleanup);
const home = homeDomains.document as unknown as CompositionDocument;
const icon = { type: 'sf-symbol', name: 'circle', rendering: 'canonical', unavailable: 'fallback' } as const;
const tile = (binding: Record<string, unknown>): CompositionNode =>
  ({ id: 'tile-lock', title: 'Front lock', type: 'state-tile', layout: { span: 1 }, icon, props: {}, binding }) as unknown as CompositionNode;

/**
 * The clientX that lands `value` (of 0..100) on the tile's DRAWN track — the band and grabber's track, inset by whatever the tile
 * reserves, read from the face's own `--sh-track-*` variables. A tile that draws no track maps across its full width, and the
 * variables are absent, so this is the share of the width: the helper answers the intent (the value under the finger) either way.
 */
const xFor = (frame: HTMLElement, value: number) => {
  const drawn = frame.querySelector<HTMLElement>('.sh-state-tile');
  const leading = parseFloat(drawn?.style.getPropertyValue('--sh-track-leading') ?? '') || 0;
  const trailing = parseFloat(drawn?.style.getPropertyValue('--sh-track-trailing') ?? '') || 0;
  return leading + (value / 100) * ((frame.offsetWidth || 200) - leading - trailing);
};

/** Draws one state tile in a one-page document and returns the tile's element. */
function draw(binding: Record<string, unknown>, state: string, stateStyles?: StateStyleLibrary) {
  const base = home.pages[0];
  const document = { ...home, stateStyles: stateStyles ?? (binding.styleId === 'lock' ? { type: 'state-styles@1', styles: [stylePreset('lock')!] } : home.stateStyles), navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
    pages: [{ ...base, toolbar: { type: 'inherit' }, components: [tile(binding)] }], modals: [] } as unknown as CompositionDocument;
  const house = houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state }] });
  const view = render(<Preview2 document={document} mode="edit" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
  return view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!;
}

describe('the state tile in the preview', () => {
  it('renders every Ready-Made sample state through the real preview without missing glyphs', () => {
    for (const template of templates) for (const index of template.sample.states.keys()) {
      const preview = templatePreview(template, index);
      const page = preview.document.pages[0];
      const view = render(<Preview2 document={preview.document} mode="use" surface={{ kind: 'page', id: page.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
        window={previewWindows[0]} bezel={false} house={houseFrom({ states: [...preview.states] })} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
      expect(view.container.querySelector('[data-preview-root]')).not.toBeNull();
      expect(view.container.querySelector('[data-icon]')).not.toBeNull();
      expect(view.container.querySelector('[data-icon-missing]')).toBeNull();
      cleanup();
    }
  });
  it('draws the words and class of the built-in style for the entity state', () => {
    const lock = draw({ entityId: 'lock.demo_front', styleId: 'lock' }, 'jammed');
    expect(lock.textContent).toContain(previewTile(stylePreset('lock')!, 'jammed').text);
    expect(lock.querySelector('.sh-class-error')).toBeTruthy();
  });
  it('lights a resting unlocked tile and leaves a locked one unlit', () => {
    expect(draw({ entityId: 'lock.demo_front', styleId: 'lock' }, 'unlocked').querySelector('.sh-lit')).toBeTruthy();
    cleanup();
    expect(draw({ entityId: 'lock.demo_front', styleId: 'lock' }, 'locked').querySelector('.sh-lit')).toBeNull();
  });
  it('puts an arc in the disc place for an in-progress state with no tap', () => {
    const lock = draw({ entityId: 'lock.demo_front', styleId: 'lock' }, 'locking');
    expect(lock.querySelector('[data-testid="state-arc"]')).toBeTruthy();
    expect(lock.querySelector('.sh-effect-arc-spinner')).toBeTruthy();
  });
  it('honours a per-state text override', () => {
    const lock = draw({ entityId: 'lock.demo_front', styleId: 'lock', overrides: [{ state: 'locked', text: 'Secured' }] }, 'locked');
    expect(lock.textContent).toContain('Secured');
  });
  it('prefers the library style by id over the built-in one', () => {
    const style = { ...stylePreset('lock')!, id: 'house-lock', name: 'House lock', rules: stylePreset('lock')!.rules.map(rule => rule.states?.includes('locked') ? { ...rule, text: 'Bolted' } : rule) };
    const lock = draw({ entityId: 'lock.demo_front', styleId: 'house-lock' }, 'locked', { styles: [style] } as unknown as StateStyleLibrary);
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
function drawForced(binding: Record<string, unknown>, house: string, options: { forced?: StatePreview; mode?: 'edit' | 'use'; onCall?: (summary: string) => void; onOverlay?: (overlay: typeof emptyOverlay) => void; glyph?: 'disc' | 'leading' } = {}) {
  const base = home.pages[0];
  const node = tile(binding);
  if (options.glyph && node.type === 'state-tile') node.props.glyphPlacement = options.glyph;
  const document = { ...home, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
    pages: [{ ...base, toolbar: { type: 'inherit' }, components: [node] }], modals: [] } as unknown as CompositionDocument;
  const states = houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state: house }] });
  const element = (forced?: StatePreview) => <Preview2 document={document} mode={options.mode ?? 'edit'} surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} house={states} overlay={emptyOverlay} onOverlayChange={options.onOverlay ?? vi.fn()} onSimulatedCall={options.onCall} statePreview={forced}/>;
  const view = render(element(options.forced));
  return { ...view, again: () => view.rerender(element()), tile: () => view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!, press: () => view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"] button, button[data-sel="node:tile-lock"]')! };
}

describe('the state tile in a state Show state forces', () => {
  const lock = { entityId: 'lock.demo_front', styleId: 'lock' };
  const forced = (state: string, phase?: 'sending' | 'failed'): StatePreview => ({ nodeId: 'tile-lock', state, ...(phase ? { phase } : {}) });

  it.each([
    ['locked', undefined, 'a resting tile'], ['open', undefined, 'a warning'], ['jammed', undefined, 'an error'], ['locking', undefined, 'an in-progress state with a tap'],
    ['unlocking', undefined, 'an in-progress state with a tap'], ['unavailable', undefined, 'an unavailable state'],
    ['locked', 'sending', 'sending'], ['locked', 'failed', 'a request that did not answer'],
  ] as const)('draws what previewTile returns for %s (%s: %s)', (state, phase, _words) => {
    const look = previewTile(stylePreset('lock')!, state, [], { inFlight: phase === 'sending', failed: phase === 'failed' }, 'circle');
    const drawn = drawForced(lock, 'unlocked', { forced: forced(state, phase) }).tile();
    expect(drawn.textContent).toContain(look.text);
    expect(drawn.querySelector(`.sh-class-${look.colour.class}`)).toBeTruthy();
    expect(drawn.querySelector(`.sh-effect-${look.indicator}`)).toBeTruthy();
    expect(Boolean(drawn.querySelector('[data-testid="state-arc"]'))).toBe(look.showsArc);
    expect(drawn.querySelector('[data-testid="state-voiceover"]')?.textContent).toBe(look.voiceOver);
  });

  it('draws an arc for an in-progress state with no tap, and not while it has one', () => {
    const arcStyle = { ...stylePreset('lock')!, rules: stylePreset('lock')!.rules.map(rule => rule.class === 'in-progress' ? { ...rule, action: undefined } : rule) };
    const library = { type: 'state-styles@1', styles: [{ ...arcStyle, id: 'no-tap', base: 'lock' }] } as unknown as StateStyleLibrary;
    const view = drawWithLibrary({ ...lock, styleId: 'no-tap' }, library, forced('locking'));
    expect(view.querySelector('[data-testid="state-arc"]')).toBeTruthy();
    cleanup();
    // A garage door that is opening can be stopped, so its disc stays and no arc stands in.
    expect(drawForced({ entityId: 'cover.demo_garage', styleId: 'garage-door' }, 'closed', { forced: forced('opening') }).tile().querySelector('[data-testid="state-arc"]')).toBeNull();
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
  const lock = { entityId: 'lock.demo_front', styleId: 'lock' };

  it('plays the in-progress look while a tap declares a power-state intent, for a second at least, until the house confirms or the style settles', () => {
    const declaring = { ...stylePreset('lock')!, id: 'declares', request: { ...stylePreset('lock')!.request, pendingStates: { unlock: 'unlocked' } } };
    const library = { type: 'state-styles@1', styles: [declaring] } as unknown as StateStyleLibrary;
    const calls: string[] = [];
    const base = home.pages[0];
    const document = { ...home, stateStyles: library, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null }, pages: [{ ...base, toolbar: { type: 'inherit' }, components: [tile({ entityId: 'lock.demo_front', styleId: 'declares' })] }], modals: [] } as unknown as CompositionDocument;
    const view = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={houseFrom({ states: [{ entityId: 'lock.demo_front', name: 'Front', state: 'locked' }] })} overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={summary => calls.push(summary)}/>);
    const element = view.container.querySelector<HTMLElement>('[data-sel="node:tile-lock"]')!;
    expect(element.querySelector('.sh-class-in-progress')).toBeNull();
    act(() => { fireEvent.click(element.querySelector('button')!); });
    expect(calls).toEqual(['Front: unlock']);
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
    expect(calls).toEqual(['Front: unlock']);
  });

  it('uses the W06 lock pending states on a tap and notes the simulated call', () => {
    const calls: string[] = [];
    const view = drawForced(lock, 'locked', { mode: 'use', onCall: summary => calls.push(summary) });
    expect(view.tile().querySelector('.sh-class-in-progress')).toBeNull();
    act(() => { fireEvent.click(view.press()); });
    expect(calls).toEqual(['Front: unlock']);
    expect(view.tile().querySelector('.sh-class-in-progress')).toBeTruthy();
  });

  it.each(['disc', 'leading'] as const)('mutates the simulated entity for a %s glyph tap', glyph => {
    const overlay = vi.fn();
    const view = drawForced(lock, 'locked', { mode: 'use', glyph, onOverlay: overlay });
    act(() => { fireEvent.click(view.press()); });
    expect(overlay).toHaveBeenCalledWith(expect.objectContaining({ entities: { 'lock.demo_front': { state: 'unlocked' } } }));
  });

  it('asks first when the state’s tap asks, and plays only after Confirm', () => {
    const asking = { ...stylePreset('lock')!, id: 'asks', rules: stylePreset('lock')!.rules.map(rule => rule.states.includes('locked') ? { ...rule, action: { ...rule.action!, confirmation: { title: 'Unlock the door?', message: 'It will stay unlocked.', confirmVerb: 'Unlock' } } } : rule) };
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
    expect(calls).toEqual(['Front: unlock']);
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
    const preserved = installTemplate(home as unknown as CompositionDocument, lightTile).document;
    const preservedStyle = preserved.stateStyles?.styles.find(style => style.id === 'light-power');
    expect(preservedStyle).toEqual((home as unknown as CompositionDocument).stateStyles?.styles.find(style => style.id === 'light-power'));

    const prepared = {
      ...home,
      navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
      pages: [{
        ...base,
        toolbar: { type: 'inherit' },
        components: [],
      }],
      modals: [],
    } as unknown as CompositionDocument;
    const ready = installTemplate(prepared, lightTile);
    const withTemplates = { ...ready.document, pages: [{ ...ready.document.pages[0], components: [templateRef(lightTile, 'tile-dimmer', ready.installed, { entityId: 'light.demo_lamp', name: 'Lamp' })] }] };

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
      window.dispatchEvent(pointer('pointermove', 1, xFor(offView.frame, 70), 32));
    });
    expect(offTile().classList.contains('sh-filled')).toBe(true);
    expect(offTile().classList.contains('sh-glyph-tinted')).toBe(false);
    expect(offParts().getAttribute('data-face')).toBe('rest');
    act(() => { window.dispatchEvent(pointer('pointerup', 1, xFor(offView.frame, 70), 32)); });
    cleanup();

    // On at rest -> filled face; dragging down to 0 -> unfilled resting face.
    const onView = renderLamp('on', 128);
    const onTile = () => onView.view.container.querySelector<HTMLElement>('.sh-state-tile')!;
    const onParts = () => onView.view.container.querySelector<HTMLElement>('.sh-tile-parts')!;
    expect(onTile().classList.contains('sh-filled')).toBe(true);
    expect(onParts().getAttribute('data-face')).toBe('rest');
    act(() => {
      onView.frame.dispatchEvent(pointer('pointerdown', 2, 120, 32));
      window.dispatchEvent(pointer('pointermove', 2, xFor(onView.frame, 0), 32));
    });
    expect(onTile().classList.contains('sh-filled')).toBe(false);
    expect(onParts().getAttribute('data-face')).toBe('rest');
    act(() => { window.dispatchEvent(pointer('pointerup', 2, xFor(onView.frame, 0), 32)); });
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
      window.dispatchEvent(pointer('pointermove', 3, xFor(noBandView.frame, 70), 32));
    });
    expect(noBandTile().classList.contains('sh-filled')).toBe(false);
    expect(noBandTile().classList.contains('sh-glyph-tinted')).toBe(true);
    expect(noBandLine()).toBe('Off');
    act(() => { window.dispatchEvent(pointer('pointerup', 3, xFor(noBandView.frame, 70), 32)); });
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
      window.dispatchEvent(pointer('pointermove', 4, xFor(noFillView.frame, 70), 32));
    });
    expect(noFillTile().classList.contains('sh-filled')).toBe(false);
    expect(noFillTile().classList.contains('sh-glyph-tinted')).toBe(true);
    expect(noFillLine()).toBe('70%');
    act(() => { window.dispatchEvent(pointer('pointerup', 4, xFor(noFillView.frame, 70), 32)); });
  });
});

// MARK: Slider power spin — the disc's arc follows the pending power state in both swipe directions

describe('a power-state swipe in Use', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const entity = 'light.demo_slider';
  const raw = 'src-raw-slider';
  const style = lightPower;
  const base = home.pages[0];
  // The operator's tile shape (the published `tpl-light-tile`): the `light-power` style with a live-commit brightness
  // swipe whose `action` (turn_on) and `zeroAction` (turn_off) each carry an `optimistic` entry naming the tile's own
  // entity — the installed template's `service()` helper declares none, so the test authors its own.
  const sliderTile = {
    id: 'tile-slider', title: 'Study Lights', type: 'state-tile', layout: { span: 1 }, icon,
    binding: { entityId: entity, styleId: 'light-power' },
    props: {
      glyphPlacement: 'leading',
      swipe: {
        axis: 'horizontal', range: { min: 0, max: 100, step: 1 },
        commit: { mode: 'live', intervalMs: 500, minDelta: 5 },
        value: lightSwipeValue(raw),
        action: { type: 'call-service', domain: 'light', service: 'turn_on', target: { entity_id: { type: 'literal', value: entity } },
          data: { type: 'object', fields: { brightness_pct: { type: 'control' }, transition: { type: 'literal', value: 0.6 } } },
          optimistic: [{ sourceId: raw, value: 'on', revertAfterSeconds: 4, failsOnTimeout: false }] },
        zeroAction: { type: 'call-service', domain: 'light', service: 'turn_off', target: { entity_id: { type: 'literal', value: entity } },
          optimistic: [{ sourceId: raw, value: 'off', revertAfterSeconds: 4, failsOnTimeout: false }] },
        enabledWhen: lightSwipeEnabled(raw),
        label: 'brightness', format: '{value}%', zeroWord: 'Off', rest: 'grabber', detent: 10,
      },
    },
  } as unknown as CompositionNode;
  const document = {
    ...home, stateStyles: { type: 'state-styles@1', styles: [style] },
    dataSources: [...home.dataSources, { id: raw, kind: 'ha-entity', entityId: { type: 'literal', value: entity } }],
    navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
    pages: [{ ...base, toolbar: { type: 'inherit' }, components: [sliderTile] }], modals: [],
  } as unknown as CompositionDocument;
  const houseFor = (state: 'off' | 'on', brightness: number) =>
    houseFrom({ states: [{ entityId: entity, name: 'Study Lights', state, supportedColorModes: ['brightness'], brightness }] });
  const drawSlider = (calls: string[], state: 'off' | 'on', brightness: number) => {
    const element = (house: ReturnType<typeof houseFor>) => <Preview2 document={document} mode="use" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={summary => calls.push(summary)} />;
    const view = render(element(houseFor(state, brightness)));
    const frame = view.container.querySelector<HTMLElement>('[data-testid="swipe-frame"]')!;
    Object.defineProperty(frame, 'offsetWidth', { value: 200, configurable: true });
    frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 64, right: 200, bottom: 64, x: 0, y: 0, toJSON: () => ({}) });
    frame.setPointerCapture = vi.fn();
    frame.releasePointerCapture = vi.fn();
    return { view, frame,
      tile: () => view.container.querySelector<HTMLElement>('[data-sel="node:tile-slider"]')!,
      disc: () => view.container.querySelector<HTMLElement>('button.sh-tile-disc')!,
      /** The house confirms the call: the same mounted tile, with the entity's new state pushed down (a live stream's update). */
      confirmed: (next: 'off' | 'on', brightness: number) => act(() => { view.rerender(element(houseFor(next, brightness))); }) };
  };
  const pointer = (type: string, pointerId: number, clientX: number) =>
    Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY: 32 }), { pointerId });

  it('off to on: the disc arcs from the first mid-drag commit and rests when the house confirms', () => {
    const calls: string[] = [];
    const s = drawSlider(calls, 'off', 0);
    expect(s.disc().getAttribute('aria-label')).toBe('Turn On');
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(s.tile().querySelector('[data-testid="disc-arc"]')).toBeNull();
    // Drag up from zero: the first live commit sends `turn_on` mid-drag, declaring `on` — the house's live `off` differs,
    // so the pending spins the disc from that first commit, through the release, until the house confirms.
    act(() => {
      s.frame.dispatchEvent(pointer('pointerdown', 1, 10));
      window.dispatchEvent(pointer('pointermove', 1, xFor(s.frame, 70)));
    });
    expect(calls).toHaveLength(1);
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeTruthy();
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    // The house has not confirmed: the live state is still off, and the disc keeps its rule's action ("Turn On").
    expect(s.disc().getAttribute('aria-label')).toBe('Turn On');
    act(() => { window.dispatchEvent(pointer('pointerup', 1, xFor(s.frame, 70))); });
    // The release at 70 sends nothing new — the drag already sent it — and the arc is still up.
    expect(calls).toHaveLength(1);
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    // The house confirms `on`: the pending matches the live state, but the one-second flap guard still holds the look...
    s.confirmed('on', 128);
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    // ...until it expires: the tile rests on the confirmed state, the disc ends power-OFF ("Turn Off"), no arc remains.
    act(() => { vi.advanceTimersByTime(1000); });
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(s.tile().querySelector('[data-testid="disc-arc"]')).toBeNull();
    expect(s.disc().getAttribute('aria-label')).toBe('Turn Off');
    expect(s.tile().querySelector('.sh-class-resting')).toBeTruthy();
  });

  it('off to on: the band follows the finger across the boundary while the turn-on is in flight — it never freezes', () => {
    const calls: string[] = [];
    const s = drawSlider(calls, 'off', 0);
    const band = () => Number(s.frame.getAttribute('aria-valuenow'));
    expect(band()).toBe(0); // at rest off, the band sits at the bottom
    // Drag up across the boundary in steps, the finger never lifting. The first move past the bottom flushes turn_on — the
    // optimistic `on` is declared while the house is still off — and the band's shown value must be at the finger at every
    // step. Native's forced configure cross-dissolved the face here and froze the band's look until it completed (the
    // operator's "the track stops following the finger"); Studio re-renders the band per move, so it never freezes.
    act(() => { s.frame.dispatchEvent(pointer('pointerdown', 1, 10)); });
    act(() => { window.dispatchEvent(pointer('pointermove', 1, xFor(s.frame, 30))); });
    expect(band()).toBeCloseTo(30, 0); // the band is at the finger as the boundary is crossed
    expect(calls).toContain('Study Lights: turn on'); // the boundary crossed: the turn-on is in flight
    act(() => { window.dispatchEvent(pointer('pointermove', 1, xFor(s.frame, 60))); });
    expect(band()).toBeCloseTo(60, 0); // the band keeps following the finger, the call still in flight
    act(() => { window.dispatchEvent(pointer('pointermove', 1, xFor(s.frame, 80))); });
    expect(band()).toBeCloseTo(80, 0);
    act(() => { window.dispatchEvent(pointer('pointerup', 1, xFor(s.frame, 80))); });
  });

  it('on to off: the drag to zero keeps the disc quiet mid-drag and arcs when the zeroAction declares off', () => {
    const calls: string[] = [];
    const s = drawSlider(calls, 'on', 128);
    expect(s.disc().getAttribute('aria-label')).toBe('Turn Off');
    // Drag down to zero: the mid-drag commit sends `turn_on` — a declaration equal to the live `on` keeps no pending
    // (the overlay's no-op rule), so the disc stays quiet through the drag.
    act(() => {
      s.frame.dispatchEvent(pointer('pointerdown', 2, 100));
      window.dispatchEvent(pointer('pointermove', 2, xFor(s.frame, 0)));
    });
    expect(calls).toHaveLength(1);
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(s.tile().querySelector('[data-testid="disc-arc"]')).toBeNull();
    // The release at the zero boundary sends `turn_off`, declaring `off` — the live `on` differs, so the disc arcs from
    // that declaration until the house confirms.
    act(() => { window.dispatchEvent(pointer('pointerup', 2, xFor(s.frame, 0))); });
    expect(calls).toHaveLength(2);
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeTruthy();
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    s.confirmed('off', 0);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(s.tile().querySelector('[data-testid="disc-arc"]')).toBeNull();
    expect(s.disc().getAttribute('aria-label')).toBe('Turn On');
  });

  it('the full cycle: a release a couple of steps short of the mapped zero turns the light off, and the up-drag lands the dragged brightness', () => {
    const calls: string[] = [];
    const s = drawSlider(calls, 'on', 128);
    expect(s.disc().getAttribute('aria-label')).toBe('Turn Off');
    // On -> off: the finger stops at the band's visual edge — two steps short of the mapped zero (the mapped zero is a
    // sub-pixel target, so a release "at the bottom" lands a few steps short of it). The zero window reads the release
    // as the minimum: the mid-drag commit sends `turn_on`, the release sends `turn_off` (never the dim `turn_on` the
    // house clamps to the light's minimum), the optimistic face says the zero word at once, and the pending `off` arcs
    // the disc until the house confirms. (Before the fix this released `turn_on@2`: the light stayed on, dim.)
    act(() => {
      s.frame.dispatchEvent(pointer('pointerdown', 1, 100));
      window.dispatchEvent(pointer('pointermove', 1, xFor(s.frame, 2)));
    });
    expect(calls).toEqual(['Study Lights: turn on']);
    act(() => { window.dispatchEvent(pointer('pointerup', 1, xFor(s.frame, 2))); });
    expect(calls).toEqual(['Study Lights: turn on', 'Study Lights: turn off']);
    // The optimistic face says the zero word: the shown value snapped to the minimum, the house's live 128 differs.
    expect(s.tile().querySelector('.sh-tile-line')?.textContent).toBe('Off');
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeTruthy();
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    s.confirmed('off', 0);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(s.disc().getAttribute('aria-label')).toBe('Turn On');
    // Off -> on: the drag up from the bottom across turns — the first live commit sends `turn_on` mid-drag, the release
    // lands the dragged value, and the optimistic face shows the dragged brightness while the house is still off.
    act(() => {
      s.frame.dispatchEvent(pointer('pointerdown', 2, 4));
      window.dispatchEvent(pointer('pointermove', 2, xFor(s.frame, 60)));
    });
    expect(calls).toEqual(['Study Lights: turn on', 'Study Lights: turn off', 'Study Lights: turn on']);
    expect(s.tile().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    act(() => { window.dispatchEvent(pointer('pointerup', 2, xFor(s.frame, 60))); });
    // The release at 60 sends nothing new — the drag already sent it — and the face still reads the dragged brightness.
    expect(calls).toHaveLength(3);
    expect(s.tile().querySelector('.sh-tile-line')?.textContent).toBe('60%');
    // The house confirms `on` at the clamped brightness: the tile rests, the disc ends power-OFF, the arc is gone.
    s.confirmed('on', 153);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(s.tile().querySelector('[data-testid="disc-arc"]')).toBeNull();
    expect(s.disc().getAttribute('aria-label')).toBe('Turn Off');
  });

  it('a sustained hold at the bottom fires the zero action while the finger is still down, and the release adds nothing new', () => {
    const calls: string[] = [];
    const s = drawSlider(calls, 'on', 128);
    expect(s.disc().getAttribute('aria-label')).toBe('Turn Off');
    // Drag to the bottom and HOLD: the first move flushes the dim turn-on (the mid-drag clamp maps exact zero to one
    // step — the house sits at 1% while the hold begins). The zero window's dwell — one live interval at the bottom —
    // then fires the zero action while the finger never lifts: the face says the zero word and the pending `off` arcs
    // the disc. (Before the fix the hold only ever sent the dim turn-on: the house sat at 1% for the whole hold.)
    act(() => {
      s.frame.dispatchEvent(pointer('pointerdown', 1, 100));
      window.dispatchEvent(pointer('pointermove', 1, xFor(s.frame, 0)));
    });
    expect(calls).toEqual(['Study Lights: turn on']);
    act(() => { vi.advanceTimersByTime(500); }); // the dwell wake: 500 ms at the bottom is the live interval
    expect(calls).toEqual(['Study Lights: turn on', 'Study Lights: turn off']);
    expect(s.tile().querySelector('.sh-tile-line')?.textContent).toBe('Off');
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeTruthy();
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    // The release at the bottom adds nothing new: the zero already fired, so the in-flight one takes the final.
    act(() => { window.dispatchEvent(pointer('pointerup', 1, xFor(s.frame, 0))); });
    expect(calls).toHaveLength(2);
    s.confirmed('off', 0);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(s.disc().getAttribute('aria-label')).toBe('Turn On');
  });

  it('the held face says the zero word while the dwell zero is out, not the value under the finger', () => {
    const calls: string[] = [];
    const s = drawSlider(calls, 'on', 128);
    // Drag into the zero window and rest at value 2 — inside the window (5 on this range), above the mapped minimum.
    // The finger is down, but the dwell has not elapsed: the face still draws the value under the finger.
    act(() => {
      s.frame.dispatchEvent(pointer('pointerdown', 1, 100));
      window.dispatchEvent(pointer('pointermove', 1, xFor(s.frame, 2)));
    });
    expect(calls).toEqual(['Study Lights: turn on']);
    expect(s.tile().querySelector('.sh-tile-line')?.textContent).toBe('2%');
    // The dwell fires the zero action while the finger never lifts: the engine's shown snaps to the minimum and the
    // face says the zero word — native's face reads the engine's displayed value, so Studio must too (the face used
    // to draw the dragged "2%" through the whole hold). The zero call is out: the pending `off` arcs the disc until
    // the house confirms, and the release at the bottom adds nothing new.
    act(() => { vi.advanceTimersByTime(500); });
    expect(calls).toEqual(['Study Lights: turn on', 'Study Lights: turn off']);
    expect(s.tile().querySelector('.sh-tile-line')?.textContent).toBe('Off');
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeTruthy();
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeTruthy();
    expect(s.disc().getAttribute('aria-label')).toBe('Turn On');
    act(() => { window.dispatchEvent(pointer('pointerup', 1, xFor(s.frame, 2))); });
    expect(calls).toHaveLength(2);
    s.confirmed('off', 0);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(s.disc().getAttribute('aria-label')).toBe('Turn On');
  });

  it('a transient dip into the zero window fires no zero action: back up out of it within the dwell and the light never blinks off', () => {
    const calls: string[] = [];
    const s = drawSlider(calls, 'on', 128);
    // 60 -> 2: the dip enters the zero window, but the finger is moving — no dwell. The flush at value 2 declares `on`,
    // equal to the live state: no pending, no arc.
    act(() => {
      s.frame.dispatchEvent(pointer('pointerdown', 2, 120));
      window.dispatchEvent(pointer('pointermove', 2, xFor(s.frame, 1)));
    });
    expect(calls).toEqual(['Study Lights: turn on']);
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeNull();
    // The transient dip draws the value under the finger, not the zero word: the face says the zero word only once
    // the dwell has fired, and this dip never dwells.
    expect(s.tile().querySelector('.sh-tile-line')?.textContent).toBe('1%');
    act(() => { vi.advanceTimersByTime(300); }); // less than the dwell (500 ms)
    act(() => { window.dispatchEvent(pointer('pointermove', 2, xFor(s.frame, 60))); }); // back up out of the window: the dwell resets
    expect(calls).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(200); }); // the due flush of the move back up lands (500 ms past the first)
    expect(calls).toEqual(['Study Lights: turn on', 'Study Lights: turn on']); // no turn-off anywhere in the dip
    act(() => { window.dispatchEvent(pointer('pointerup', 2, xFor(s.frame, 60))); });
    expect(calls).toHaveLength(2); // the release at 60 dedupes against the flush
    expect(s.tile().querySelector('.sh-class-in-progress')).toBeNull();
    expect(s.disc().querySelector('[data-testid="disc-arc"]')).toBeNull();
  });
});
