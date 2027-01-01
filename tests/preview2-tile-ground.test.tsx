// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { tilecontractStory } from '../src/preview2/fixtures/tilecontract-story';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { BrightnessTile } from '../src/preview2/nodes/custom-lights';
import { grabberFrostedSprite, grabberInBand, grabberInkPolarity, grabberPlacement, grabberScissorSplit, grabberSharpSprite, measureGrabberInk, swipeTrackMetrics } from '../src/preview2/nodes/swipe';
import { RenderCtx } from '../src/preview2/render-context';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { stylePreset } from '../src/shared/composition/state-style-presets';

afterEach(cleanup);
const draw = (edit?: (document: CompositionDocument) => void) => {
  const { document, house } = tilecontractStory();
  edit?.(document);
  const view = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
  const tile = (id: string) => view.container.querySelector<HTMLElement>(`[data-sel="node:${id}"]`)!;
  return { ...view, tile };
};

describe('Preview2 tile ground', () => {
  it('derives bounded track insets from inline discs and chevron in either direction', () => {
    for (const rtl of [false, true]) {
      for (const [inlineDiscCount, showsChevron, trailing] of [[0, false, 3], [1, false, 64], [2, false, 116], [0, true, 40], [1, true, 84]] as const) {
        expect(swipeTrackMetrics({ inlineDiscCount, showsChevron, rtl })).toEqual({ top: 3, bottom: 3, leading: 3, trailing });
      }
      expect(swipeTrackMetrics({ discs: [{}, {}], fit: 'below', rtl })).toEqual({ top: 3, bottom: 52, leading: 3, trailing: 3 });
      expect(swipeTrackMetrics({ discs: [{}, {}], fit: 'below', showsChevron: true, rtl })).toEqual({ top: 3, bottom: 52, leading: 3, trailing: 40 });
    }
    const { tile } = draw();
    const face = tile('tc-ground-twenty').querySelector<HTMLElement>('.sh-tile')!;
    expect(face.getAttribute('data-swipe-track')).toBe('bounded');
    expect(face.style.getPropertyValue('--sh-track-top')).toBe('3px');
    expect(face.style.getPropertyValue('--sh-track-bottom')).toBe('3px');
    expect(face.style.getPropertyValue('--sh-track-leading')).toBe('3px');
    expect(face.style.getPropertyValue('--sh-track-trailing')).toBe('64px');
    const blinds = tile('tc-ground-blinds');
    expect(blinds.querySelector<HTMLElement>('.sh-tile')!.style.getPropertyValue('--sh-track-trailing')).toBe('64px');
    expect(blinds.querySelector('.sh-tile-disc')).not.toBeNull();
    expect(tile('tc-ground-progress').querySelector<HTMLElement>('.sh-tile')!.hasAttribute('data-swipe-track')).toBe(false);
  });
  it('places and clamps the rest/drag pill, mirroring RTL without changing the track', () => {
    const track = swipeTrackMetrics({ inlineDiscCount: 1 });
    const place = (level: number, rtl = false, dragging = false) => grabberPlacement({ level, tileWidth: 180, tileHeight: 72, track, rtl, dragging });
    expect(place(.5)).toEqual({ x: 43.5, y: 21, width: 11, height: 30, trackWidth: 113, trackHeight: 66, visible: true });
    expect(place(.5, true)).toEqual({ ...place(.5), x: 125.5 });
    expect(place(0)).toMatchObject({ x: 9, width: 11, height: 30 });
    expect(place(1)).toMatchObject({ x: 99, width: 11 });
    expect(place(.5, false, true)).toEqual({ x: 41.5, y: 18, width: 13, height: 36, trackWidth: 113, trackHeight: 66, visible: true });
    expect(place(.5, true, true)).toMatchObject({ x: 125.5, width: 13 });
    const short = swipeTrackMetrics({ fit: 'below' });
    expect(grabberPlacement({ level: .5, tileWidth: 180, tileHeight: 72, track: short })).toMatchObject({ y: 3 + (17 - 16) / 2, height: 16 });
    expect(grabberPlacement({ level: .5, tileWidth: 180, tileHeight: 72, track: short, dragging: true })).toMatchObject({ y: 2.5, height: 18 });
    expect(grabberPlacement({ level: .5, tileWidth: 25, tileHeight: 72, track }).visible).toBe(false);
    expect(grabberPlacement({ level: .5, tileWidth: 180, tileHeight: 21, track }).visible).toBe(false);
    expect(grabberPlacement({ level: .5, tileWidth: 180, tileHeight: 22, track }).visible).toBe(true);
    expect(grabberPlacement({ level: .5, tileWidth: 180, tileHeight: 72, track, available: false }).visible).toBe(false);
  });
  it('scissors clear, inside and both straddling edges with physical clips in LTR and RTL', () => {
    const split = (pillX: number, rtl = false, extra = {}) => grabberScissorSplit({ tileWidth: 180, pillX, pillWidth: 11, zoneMinX: 40, zoneMaxX: 80, rtl, ...extra });
    expect(split(10)).toEqual({ regime: 'clear', sharp: { visible: true, clip: 'inset(0)' }, frosted: { visible: false, clip: 'inset(0 180px 0 0px)' } });
    expect(split(100, true).regime).toBe('clear');
    expect(split(45)).toEqual({ regime: 'inside', sharp: { visible: false, clip: 'inset(0 180px 0 0px)' }, frosted: { visible: true, clip: 'inset(0 100px 0 40px)' } });
    expect(split(35)).toEqual({ regime: 'leading', sharp: { visible: true, clip: 'inset(0 140px 0 0px)' }, frosted: { visible: true, clip: 'inset(0 100px 0 40px)' } });
    expect(split(75)).toEqual({ regime: 'trailing', sharp: { visible: true, clip: 'inset(0 0px 0 80px)' }, frosted: { visible: true, clip: 'inset(0 100px 0 40px)' } });
    expect(split(35, true)).toEqual(split(35));
    expect(split(75, true)).toEqual(split(75));
    expect(split(40).regime).toBe('inside');
    expect(split(69).regime).toBe('inside');
    expect(split(29).regime).toBe('clear');
    expect(split(80).regime).toBe('clear');
    expect(split(10, false, { tileWidth: 20 }).sharp.visible).toBe(false);
    expect(split(10, true, { available: false }).sharp.visible).toBe(false);
    expect(split(10, false, { available: false }).frosted.visible).toBe(false);
    expect(split(10, false, { zoneMinX: undefined }).sharp.visible).toBe(true);
    // An external-level glide spanning across the ink zone keeps both scissor clips active mid-flight.
    expect(split(100, false, { sweepMinX: 45, sweepMaxX: 111 })).toEqual({
      regime: 'trailing',
      sharp: { visible: true, clip: 'inset(0 0px 0 80px)' },
      frosted: { visible: true, clip: 'inset(0 100px 0 40px)' },
    });
    expect(split(100, false, { sweepMinX: 10, sweepMaxX: 111 }).sharp.clip).toBe('polygon(0 0, 40px 0, 40px 100%, 0 100%, 0 0, 80px 0, 100% 0, 100% 100%, 80px 100%, 80px 0)');
    // Sharp and frosted pill sprites are pre-baked and cached with zero per-frame CSS or SVG blur filters.
    const sharpA = grabberSharpSprite(11, 30, 'dark', false);
    const spriteA = grabberFrostedSprite(11, 30, 'dark', false);
    expect(sharpA).toMatch(/^data:image\/(png|svg\+xml)/);
    expect(spriteA).toMatch(/^data:image\/(png|svg\+xml)/);
    expect(sharpA).not.toContain('feGaussianBlur');
    expect(spriteA).not.toContain('feGaussianBlur');
    expect(grabberSharpSprite(11, 30, 'dark', false)).toBe(sharpA);
    expect(grabberSharpSprite(11, 30, 'dark', false, true)).not.toBe(sharpA);
    expect(grabberFrostedSprite(11, 30, 'dark', false)).toBe(spriteA);
    expect(grabberFrostedSprite(13, 36, 'light', true)).not.toBe(spriteA);
  });
  it('orders the band, sheen, grabber and foreground, and selects the active or resting ink polarity', () => {
    const { tile } = draw();
    const face = tile('tc-ground-twenty').querySelector<HTMLElement>('.sh-tile')!;
    const band = face.querySelector('.sh-tile-band')!, host = face.querySelector('.sh-swipe-grabber-host')!, body = face.querySelector('.sh-tile-body')!, ink = face.querySelector('.sh-tile-band-ink')!;
    expect(Array.from(face.children).indexOf(band)).toBeLessThan(Array.from(face.children).indexOf(host));
    expect(Array.from(face.children).indexOf(host)).toBeLessThan(Array.from(face.children).indexOf(body));
    expect(Array.from(face.children).indexOf(body)).toBeLessThan(Array.from(face.children).indexOf(ink));
    expect(host.querySelectorAll('.sh-swipe-grabber-pill')).toHaveLength(2);
    expect(host.querySelector('[data-grabber-layer=sharp]')).not.toBeNull();
    expect(host.querySelector('[data-grabber-layer=frosted]')).not.toBeNull();
    expect(host.getAttribute('data-grabber-polarity')).toBe('dark');
    expect(host.getAttribute('data-region')).toBe('band');
    expect(tile('tc-ground-colored').querySelector('.sh-swipe-grabber-host')?.getAttribute('data-grabber-polarity')).toBe('light');
    expect(tile('tc-ground-zero').querySelector('.sh-swipe-grabber-host')?.getAttribute('data-grabber-polarity')).toBe('light');
    expect(grabberInkPolarity('#FFFFFF', false, 'page')).toBe('light');
    expect(grabberInkPolarity('#1C1C1E', false, 'page')).toBe('dark');
    expect(grabberInkPolarity('light-dark(#1C1C1E, #FFFFFF)', false, 'sheet')).toBe('dark');
    expect(grabberInkPolarity('light-dark(#1C1C1E, #FFFFFF)', true, 'sheet')).toBe('light');
    expect(grabberInkPolarity(undefined, false, 'sheet')).toBe('dark');
  });
  it('measures tight glyph and text bounds once and never reads layout in a pointermove frame', () => {
    const track = swipeTrackMetrics({});
    const face = document.createElement('div');
    face.innerHTML = '<div class="sh-tile-body"><span class="sh-tile-glyph"></span><span class="sh-tile-title"><span class="sh-tile-text-ink">Title</span></span><span class="sh-tile-line"><span class="sh-tile-text-ink">Subtitle</span></span></div>';
    const rect = (left: number, width: number) => ({ x: left, y: 0, left, right: left + width, top: 0, bottom: 24, width, height: 24, toJSON: () => ({}) });
    face.getBoundingClientRect = () => rect(10, 180);
    face.querySelector<HTMLElement>('.sh-tile-glyph')!.getBoundingClientRect = () => rect(22, 24);
    face.querySelector<HTMLElement>('.sh-tile-title')!.getBoundingClientRect = () => rect(64, 100);
    face.querySelector<HTMLElement>('.sh-tile-title .sh-tile-text-ink')!.getBoundingClientRect = () => rect(64, 36);
    face.querySelector<HTMLElement>('.sh-tile-line')!.getBoundingClientRect = () => rect(64, 100);
    face.querySelector<HTMLElement>('.sh-tile-line .sh-tile-text-ink')!.getBoundingClientRect = () => rect(64, 48);
    expect(measureGrabberInk(face, 180, track)).toEqual({ minX: 3, maxX: 108 });
    // Release measurement while `.sh-swipe` is still settling from `scale(1.03)` must divide out `scaleX` so ink stays unscaled.
    const scaled = (left: number, width: number) => rect(10 + (left - 10) * 1.03, width * 1.03);
    face.getBoundingClientRect = () => scaled(10, 180);
    face.querySelector<HTMLElement>('.sh-tile-glyph')!.getBoundingClientRect = () => scaled(22, 24);
    face.querySelector<HTMLElement>('.sh-tile-title')!.getBoundingClientRect = () => scaled(64, 100);
    face.querySelector<HTMLElement>('.sh-tile-title .sh-tile-text-ink')!.getBoundingClientRect = () => scaled(64, 36);
    face.querySelector<HTMLElement>('.sh-tile-line')!.getBoundingClientRect = () => scaled(64, 100);
    face.querySelector<HTMLElement>('.sh-tile-line .sh-tile-text-ink')!.getBoundingClientRect = () => scaled(64, 48);
    expect(measureGrabberInk(face, 180, track)).toEqual({ minX: 3, maxX: 108 });
    // Visible arc spinner (`.sh-state-arc`) is included in the ink zone even when `.sh-tile-glyph` is absent.
    const arcTile = document.createElement('div');
    arcTile.innerHTML = '<div class="sh-tile-body"></div><span class="sh-state-arc"></span>';
    arcTile.getBoundingClientRect = () => rect(0, 180);
    arcTile.querySelector<HTMLElement>('.sh-state-arc')!.getBoundingClientRect = () => rect(16, 22);
    expect(measureGrabberInk(arcTile, 180, track)).toEqual({ minX: 3, maxX: 44 });
    // Dragging widens the pill (13px vs 11px), shifting its leading-edge center from 14.5px to 15.5px.
    expect(grabberInBand(12 / 174, 180, 3, false, 3, false)).toBe(true);
    expect(grabberInBand(12 / 174, 180, 3, false, 3, true)).toBe(false);
    // Below-rail 16px resting pill clamps its stem height to 6px (`min(14, max(6, h - 12))`), matching Native.
    expect(decodeURIComponent(grabberSharpSprite(11, 16, 'light', false))).toContain('width="3" height="6"');
    expect(decodeURIComponent(grabberFrostedSprite(11, 16, 'light', false))).toContain('width="3" height="6"');
    // Sharp sprite matches Native (`#8E8E93` stem + black rim regardless of polarity; high-contrast uses 1px `0.32` black rim).
    const sharpDark = decodeURIComponent(grabberSharpSprite(11, 30, 'dark', false));
    expect(sharpDark).toContain('fill="#8E8E93"');
    expect(sharpDark).toContain('stroke="rgba(0,0,0,0.12)" stroke-width="0.5"');
    expect(decodeURIComponent(grabberSharpSprite(11, 30, 'dark', false, true))).toContain('stroke="rgba(0,0,0,0.32)" stroke-width="1"');
    // Frosted sprite adds the warm halo and dark `#54545A` stem on light grounds (`dark` polarity), matching Native (`pad = 12`).
    const frostedDark = decodeURIComponent(grabberFrostedSprite(11, 30, 'dark', false));
    expect(frostedDark).toContain('width="35" height="54"');
    expect(frostedDark).toContain('fill="rgba(110,80,30,0.22)"');
    expect(frostedDark).toContain('fill="#54545A"');
    // Canvas composite-blur path renders unblurred shapes on an offscreen canvas first, then blurs the composite at `2.6 * scale`.
    const uaSpy = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0');
    const dprSpy = vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(2);
    const contexts: Array<{ filter: string; fills: string[]; draws: unknown[][] }> = [];
    const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      const log = { filter: 'none', fills: [] as string[], draws: [] as unknown[][] };
      let fillStyle = '';
      contexts.push(log);
      return {
        set fillStyle(value: string) { fillStyle = value; },
        get fillStyle() { return fillStyle; },
        set filter(value: string) { log.filter = value; },
        get filter() { return log.filter; },
        scale: vi.fn(), beginPath: vi.fn(), roundRect: vi.fn(),
        fill() { log.fills.push(fillStyle); },
        drawImage(...args: unknown[]) { log.draws.push(args); },
      } as unknown as CanvasRenderingContext2D;
    });
    const pngSpy = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==');
    try {
      expect(grabberFrostedSprite(11, 29, 'dark', false)).toBe('data:image/png;base64,AA==');
      expect(contexts).toHaveLength(2);
      expect(contexts[1].filter).toBe('none');
      expect(contexts[1].fills).toEqual(['rgba(110,80,30,0.22)', 'rgba(255,255,255,0.96)', '#54545A']);
      expect(contexts[0].filter).toBe('blur(5.2px)');
      expect(contexts[0].draws).toHaveLength(1);
    } finally {
      uaSpy.mockRestore(); dprSpy.mockRestore(); ctxSpy.mockRestore(); pngSpy.mockRestore();
    }
    const view = draw();
    const frame = view.tile('tc-ground-twenty').querySelector<HTMLElement>('[data-testid=swipe-frame]')!;
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    const offsetSpy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get');
    const pointer = (type: string, x: number) => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 10 });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      return event;
    };
    act(() => { frame.dispatchEvent(pointer('pointerdown', 0)); });
    rectSpy.mockClear(); offsetSpy.mockClear();
    act(() => { window.dispatchEvent(pointer('pointermove', 15)); });
    expect(rectSpy).not.toHaveBeenCalled();
    expect(offsetSpy).not.toHaveBeenCalled();
    expect(frame.getAttribute('data-swiping')).toBe('true');
    act(() => { window.dispatchEvent(pointer('pointercancel', 15)); });
    rectSpy.mockRestore(); offsetSpy.mockRestore();
  });
  it('uses synthetic 0/20/50/100 lights and disjoint foregrounds only on partial bands', () => {
    const { tile } = draw();
    const zero = tile('tc-ground-zero'), twenty = tile('tc-ground-twenty'), fifty = tile('tc-ground-fifty'), full = tile('tc-ground-full');
    expect(zero.querySelector('.sh-tile-band')).toBeNull();
    expect(zero.querySelector('.sh-filled')).toBeNull();
    expect(twenty.querySelector('.sh-tile')?.getAttribute('data-partial')).toBe('true');
    expect(fifty.querySelector('.sh-tile')?.getAttribute('data-partial')).toBe('true');
    expect(full.querySelector('.sh-tile')?.getAttribute('data-partial')).toBeNull();
    for (const node of [twenty, fifty]) {
      expect(node.querySelector('.sh-tile-body')).not.toBeNull();
      const mirror = node.querySelector('.sh-tile-band-ink')!;
      expect(mirror.getAttribute('aria-hidden')).toBe('true');
      expect(mirror.hasAttribute('inert')).toBe(true);
      expect(node.querySelector('.sh-tile-disc')?.getAttribute('data-face')).toBe('rest');
    }
    expect(twenty.querySelector<HTMLElement>('.sh-tile')!.style.getPropertyValue('--share')).toBe('0.2');
    expect(fifty.querySelector<HTMLElement>('.sh-tile')!.style.getPropertyValue('--share')).toBe('0.5');
  });
  it('suppresses disabled and unavailable bands, faces and gestures without fading the tile', () => {
    const { tile } = draw();
    for (const id of ['tc-ground-dead', 'tc-ground-disabled']) {
      const node = tile(id);
      expect(node.querySelector('.sh-tile-band')).toBeNull();
      expect(node.querySelector('.sh-swipe-grabber-host')).toBeNull();
      expect(node.querySelector('.sh-filled')).toBeNull();
      expect(node.querySelector('.sh-lit')).toBeNull();
      expect(node.querySelector('.sh-tile')?.classList.contains('sh-custom-ground')).toBe(id === 'tc-ground-disabled');
      const disc = node.querySelector<HTMLButtonElement>('.sh-tile-disc');
      if (disc) { expect(disc.disabled).toBe(true); expect(disc.getAttribute('data-face')).toBe('rest'); }
    }
  });
  it('keeps a non-dimmable band and suppresses only its gesture/grabber', () => {
    const { tile } = draw(document => {
      const grid = document.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: { id: string; props: { swipe: { enabledWhen: unknown } } }[] };
      grid.children.find(item => item.id === 'tc-ground-twenty')!.props.swipe.enabledWhen = { condition: { type: 'compare', op: 'eq', left: { type: 'literal', value: 1 }, right: { type: 'literal', value: 2 } }, whenUnknown: 'disabled' };
    });
    const node = tile('tc-ground-twenty');
    expect(node.querySelector('.sh-tile-band')).not.toBeNull();
    expect(node.querySelector('.sh-swipe-grabber-host')).toBeNull();
    expect(node.querySelector('[role=slider]')).toBeNull();
  });
  it('emits custom grounds and independent light/dark ink, and a tinted progress band', () => {
    const { tile } = draw();
    const pair = tile('tc-ground-pair').querySelector<HTMLElement>('.sh-tile')!;
    expect(pair.style.getPropertyValue('--off-fill')).toBe('light-dark(rgb(255 255 255), rgb(28 28 30))');
    expect(pair.style.getPropertyValue('--rest-ink')).toBe('light-dark(#1C1C1E, #FFFFFF)');
    expect(pair.style.getPropertyValue('--rest-disc-glyph')).toBe('light-dark(#1C1C1E, #FFFFFF)');
    const disabled = tile('tc-ground-disabled').querySelector<HTMLElement>('.sh-tile')!;
    expect(disabled.style.getPropertyValue('--disabled-fill')).toBe('rgb(122 63 176)');
    expect(disabled.style.getPropertyValue('--rest-ink')).toBe('#FFFFFF');
    const progress = tile('tc-ground-progress').querySelector<HTMLElement>('[role=progressbar]')!;
    expect(progress.getAttribute('aria-valuenow')).toBe('0.4');
    expect(progress.className).toContain('sh-tile-band');
  });
  it('pins the CSS ground, z-order, disjoint clips and disabled opacity rules', () => {
    const css = (name: string) => readFileSync(path.resolve(import.meta.dirname, `../src/preview2/${name}`), 'utf8');
    const preview = css('preview2.css'), swipe = css('nodes/swipe.css'), layout = css('nodes/layout.css'), devices = css('nodes/devices.css');
    expect(preview).toContain('linear-gradient(color-mix(in srgb, var(--tile-ground) 78%, transparent), color-mix(in srgb, var(--tile-ground) 78%, transparent)), rgba(28, 28, 30, .50)');
    expect(preview).toContain('.sh-sheet .sh-state-tile.sh-custom-ground');
    expect(preview).toContain('clip-path: inset(0 0 0 calc(var(--share, 1) * 100%))');
    expect(preview).toContain('clip-path: inset(0 calc((1 - var(--share, 1)) * 100%) 0 0)');
    expect(preview).toContain('z-index: 0');
    expect(preview).toContain('z-index: 2');
    expect(swipe).toContain('z-index: 1');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .24');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .30');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .62');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .72');
    expect(layout).toContain('.sh-tile-parts[data-fit=below] > .sh-state-tile .sh-tile-body, .sh-tile-parts[data-fit=below] > .sh-state-tile .sh-tile-band-ink { padding-block-end: 64px; }');
    expect(layout).toContain('.sh-tile-parts[data-fit=below] > .sh-tile-discs { position: absolute; inset-block-start: auto; inset-block-end: 12px; inset-inline: 14px; justify-content: center; background: none; padding: 0; }');
    expect(swipe).not.toContain('.sh-swipe-grabber {');
    expect(swipe).not.toContain('backdrop-filter');
    expect(swipe).not.toContain('filter: blur(');
    expect(swipe).toContain('--sh-grabber-sharp-sprite');
    expect(swipe).toContain('--sh-grabber-sharp-contrast-sprite');
    expect(swipe).toContain('--sh-grabber-frosted-sprite');
    expect(swipe).toContain('.sh-swipe:not([data-swiping]) .sh-swipe-grabber-pill { transition: left .2s var(--ease-standard); }');
    expect(swipe).toContain('.sh-preview2 .sh-swipe:not([data-swiping]) .sh-swipe-grabber-pill { transition: none; }');
    expect(swipe).toContain('@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .16');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .22');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .30');
    expect(swipe).toContain('--sh-grabber-frosted-opacity: .36');
    expect(swipe).not.toContain('0 1px 2.5px rgba(0,0,0,.22)');
    expect(swipe).toContain('border-radius: 999px');
    expect(preview).toContain('border-radius: 19px');
    expect(preview).toContain('width: calc(var(--share, 0) * (100% - var(--sh-track-leading) - var(--sh-track-trailing)))');
    expect(preview).toContain('--sh-band-edge: calc(var(--sh-track-leading) + var(--share, 0) * (100% - var(--sh-track-leading) - var(--sh-track-trailing)))');
    expect(preview).toContain('clip-path: inset(0 0 0 var(--sh-band-edge))');
    expect(preview).toContain('clip-path: inset(0 calc(100% - var(--sh-band-edge)) 0 0)');
    expect(preview).toContain('clip-path: inset(0 var(--sh-band-edge) 0 0)');
    expect(preview).toContain('clip-path: inset(0 0 0 calc(100% - var(--sh-band-edge)))');
    expect(preview).toContain('.sh-sheet:not([data-appearance=dark]) .sh-state-tile:not(.sh-custom-ground):is(:not(.sh-has-band), [data-partial=true])::before { background: none; box-shadow: inset 0 0 0 1px var(--sep); }');
    expect(layout).toContain('opacity: 1; background: transparent;');
    expect(layout).toContain('opacity: .5');
    expect(preview).toContain('button:disabled:not(.sh-state-tile):not(.sh-tile-disc)');
    expect(preview).toContain('[data-disabled]:not(.sh-state-tile):not(.sh-tile-disc)');
    expect(preview).not.toContain('#EADBC4');
    expect(devices).not.toContain('#ECDFCB');
    expect(preview).toContain('.sh-sheet .sh-state-tile[class*=sh-fill-ink-]:not([data-band-clip=true]) .sh-tile-title');
    expect(preview).toContain('.sh-preview2 .sh-state-tile.sh-fill-ink-white { --band-line: #fff; }');
    expect(preview).toContain('.sh-preview2 .sh-state-tile.sh-fill-ink-soft { --band-line: rgba(255, 255, 255, .92); }');
    expect(preview).toContain('.sh-preview2 .sh-state-tile.sh-fill-ink-white:not([data-band-clip=true]) .sh-tile-body .sh-tile-line');
    expect(devices).not.toContain('.sh-state-tile.sh-class-unknown { opacity');
    expect(devices).not.toContain('.sh-state-tile.sh-class-warning .sh-tile-glyph');
    expect(devices).not.toContain('.sh-state-arc');
    expect(devices).toContain('.sh-dv-lighttile[data-full=true]:not([data-band-clip=true]) .sh-dv-lighttile-body { color: #1C1C1E; }');
    expect(preview).not.toContain('.sh-sheet:not([data-appearance=dark]) .sh-state-tile { --neutral-ink: #1C1C1E');
    expect(preview).toContain('.sh-preview2 .sh-state-tile.sh-class-warning:not([data-disabled]):not(.sh-unavailable) { --glyph: var(--warn); }');
    expect(preview).not.toContain('.sh-class-in-progress');
    expect(preview).not.toMatch(/\.sh-preview2 \.sh-state-arc \{[^}]*var\(--action\)/);
    expect(preview).toMatch(/\.sh-preview2 \.sh-state-arc \{[^}]*--arc-scale: max\(1, var\(--sh-text-scale, 1\)\); --arc-size: calc\(20px \* var\(--arc-scale\)\); position: absolute; z-index: 3;[^}]*border-top-color: color-mix\(in srgb, var\(--arc-ink, var\(--rest-ink, var\(--neutral-ink, var\(--ink\)\)\)\) 96%, transparent\)/);
    expect(preview).toContain('.sh-preview2 .sh-state-arc { animation-duration: 1.64s; }');
    expect(preview).toContain('.sh-tile.sh-unavailable, .sh-tile[data-disabled] { --fam-neutral-glyph: #8E8E93; }');
    expect(preview).toContain('&[data-ink=muted] .sh-state-tile.sh-ground-warning { --neutral-line: var(--warn); }');
    expect(preview).toContain('.sh-preview2 .sh-state-tile .sh-tile-band-ink .sh-tile-glyph { color: var(--band-glyph, var(--band-ink, var(--glyph, var(--fam-neutral-glyph, var(--neutral-ink, var(--ink)))))); }');
    expect(preview).toContain('.sh-preview2 .sh-state-tile .sh-tile-band-ink .sh-tile-line { color: var(--band-line, var(--neutral-line, var(--neutral-ink, var(--ink)))); }');
    expect(preview).toContain('.sh-preview2 .sh-state-tile .sh-tile-body .sh-tile-line { color: var(--rest-line, var(--neutral-line, var(--neutral-ink, var(--ink)))); }');
    expect(swipe).toContain('.sh-swipe .sh-state-tile[data-band-clip=true] .sh-tile-body');
    expect(swipe).toContain('transition: clip-path .2s var(--ease-standard)');
  });
  it('prefers authored state-style fill over filledWhen and suppresses sh-filled on error tiles even when filledWhen holds', () => {
    const { document: doc, house: initialHouse } = tilecontractStory();
    const grid = doc.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    const colored = grid.children.find(item => item.id === 'tc-ground-colored')!;
    const lit = grid.children.find(item => item.id === 'tc-ground-twenty')!;
    grid.children.push({ ...colored, id: 'tc-ground-both', filledWhen: lit.filledWhen });
    grid.children.push({ ...lit, id: 'tc-ground-error-lit', errorWhen: lit.filledWhen });
    const view = render(<Preview2 document={doc} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={initialHouse} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const el = view.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-both"] .sh-tile')!;
    expect(el.classList.contains('sh-filled')).toBe(false);
    expect(el.classList.contains('sh-fill-ink-white')).toBe(true);
    expect(el.style.getPropertyValue('--band-fill')).toContain('rgb(122 63 176)');
    expect(el.style.getPropertyValue('--band-ink')).toBe('#fff');
    expect(el.style.getPropertyValue('--band-line')).toBe('#fff');
    expect(el.style.getPropertyValue('--band-glyph')).toBe('');
    const errEl = view.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-error-lit"] .sh-tile')!;
    expect(errEl.classList.contains('sh-ground-error')).toBe(true);
    expect(errEl.classList.contains('sh-filled')).toBe(false);
    expect(errEl.style.getPropertyValue('--band-fill')).toBe('');
    expect(errEl.style.getPropertyValue('--band-ink')).toBe('');
    expect(errEl.querySelector('.sh-tile-band')).toBeNull();
    const fullSwipe = view.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-full"] .sh-tile')!;
    const partialSwipe = view.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-twenty"] .sh-tile')!;
    expect(fullSwipe.getAttribute('data-band-clip')).toBe('true');
    expect(partialSwipe.getAttribute('data-band-clip')).toBe('true');
  });
  it('keeps an enabled inactive in-progress tile on neutral ink (matching Native, never forcing blue)', () => {
    const { document: doc, house: initialHouse } = tilecontractStory();
    doc.stateStyles!.styles.push(stylePreset('lock')!);
    const grid = doc.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    grid.children.push({
      id: 'tc-in-progress-neutral',
      type: 'state-tile',
      title: 'Front lock',
      layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      props: {},
      binding: { entityId: 'lock.demo_in_progress', styleId: 'lock' },
    });
    const states = new Map(initialHouse.states);
    states.set('lock.demo_in_progress', { entityId: 'lock.demo_in_progress', name: 'Front lock', state: 'locking', attributes: {} });
    const house = { ...initialHouse, states };
    const view = render(<Preview2 document={doc} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const tileEl = view.container.querySelector<HTMLElement>('[data-sel="node:tc-in-progress-neutral"] .sh-tile')!;
    expect(tileEl.classList.contains('sh-class-in-progress')).toBe(true);
    expect(tileEl.classList.contains('sh-glyph-tinted')).toBe(false);
    expect(tileEl.style.getPropertyValue('--glyph')).toBe('');
    expect(tileEl.style.getPropertyValue('--arc-ink')).toBe('var(--rest-ink, var(--neutral-ink, var(--ink)))');
    const arc = tileEl.querySelector<HTMLElement>('[data-testid="state-arc"]');
    expect(arc?.getAttribute('data-region')).toBe('rest');
  });
  it('routes the spinner arc ink to the band primary ink when the arc sits inside a lit band', () => {
    const { document: doc, house: initialHouse } = tilecontractStory();
    doc.stateStyles!.styles.push(stylePreset('lock')!);
    const grid = doc.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    const lit = grid.children.find(item => item.id === 'tc-ground-full')!;
    grid.children.push({
      id: 'tc-in-progress-band',
      type: 'state-tile',
      title: 'Front lock',
      layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      props: {},
      filledWhen: lit.filledWhen,
      binding: { entityId: 'lock.demo_in_progress_band', styleId: 'lock' },
    });
    const states = new Map(initialHouse.states);
    states.set('lock.demo_in_progress_band', { entityId: 'lock.demo_in_progress_band', name: 'Front lock', state: 'locking', attributes: {} });
    const house = { ...initialHouse, states };
    const view = render(<Preview2 document={doc} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const tileEl = view.container.querySelector<HTMLElement>('[data-sel="node:tc-in-progress-band"] .sh-tile')!;
    expect(tileEl.style.getPropertyValue('--band-ink')).toBe('#1C1C1E');
    expect(tileEl.style.getPropertyValue('--arc-ink')).toBe('var(--band-ink, var(--neutral-ink, var(--ink)))');
    expect(tileEl.querySelector<HTMLElement>('[data-testid="state-arc"]')?.getAttribute('data-region')).toBe('band');
  });
  it('suppresses the face spinner when authored action discs are present (matching Native !usesItems)', () => {
    const { document: doc, house: initialHouse } = tilecontractStory();
    doc.stateStyles!.styles.push(stylePreset('lock')!);
    const grid = doc.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    grid.children.push({
      id: 'tc-in-progress-discs',
      type: 'state-tile',
      title: 'Front lock',
      layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      props: { discs: [{ id: 'd1', icon: { type: 'sf-symbol', name: 'power', rendering: 'canonical', unavailable: 'fallback' }, label: 'Toggle', action: { type: 'service', domain: 'lock', service: 'lock', entityId: 'lock.demo_in_progress_discs' } }] },
      binding: { entityId: 'lock.demo_in_progress_discs', styleId: 'lock' },
    });
    const states = new Map(initialHouse.states);
    states.set('lock.demo_in_progress_discs', { entityId: 'lock.demo_in_progress_discs', name: 'Front lock', state: 'locking', attributes: {} });
    const house = { ...initialHouse, states };
    const view = render(<Preview2 document={doc} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const tileEl = view.container.querySelector<HTMLElement>('[data-sel="node:tc-in-progress-discs"] .sh-tile')!;
    expect(tileEl.querySelector('[data-testid="state-arc"]')).toBeNull();
    expect(tileEl.classList.contains('sh-effect-arc-spinner')).toBe(false);
  });
  it('ignores offFill on warning tiles, tints colored page bands at 78%, classifies RTL grabbers logically, and sets BrightnessTile full/partial states', () => {
    const { document: doc, house: initialHouse } = tilecontractStory();
    const grid = doc.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    const colored = grid.children.find(item => item.id === 'tc-ground-colored')!;
    doc.stateStyles!.styles.push({
      id: 'tc-ground-warn', name: 'Warn', domain: 'light',
      rules: [{ states: ['warn_state'], class: 'warning', active: true, fill: { type: 'solid-rgb', red: 122, green: 74, blue: 0 } }],
      fallback: { class: 'resting', active: false },
    });
    grid.children.push({ ...colored, id: 'tc-ground-warning', offFill: { type: 'solid-rgb', red: 255, green: 228, blue: 92 }, binding: { styleId: 'tc-ground-warn', entityId: 'light.demo_tc_warn' }, props: { progress: { type: 'literal', value: 0.4 } } });
    grid.children.push({ ...colored, id: 'tc-ground-warning-tinted', glyphTint: { type: 'solid-rgb', red: 90, green: 200, blue: 250 }, binding: { styleId: 'tc-ground-warn', entityId: 'light.demo_tc_warn' }, props: { progress: { type: 'literal', value: 0.4 } } });
    const warnHouse = houseFrom({ states: [...initialHouse.states!.values(), { entityId: 'light.demo_tc_warn', state: 'warn_state', name: 'Warn' }] });
    const view = render(<Preview2 document={doc} mode="use" ink="muted" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={warnHouse} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const tile = (id: string) => view.container.querySelector<HTMLElement>(`[data-sel="node:${id}"]`)!;

    expect(view.container.querySelector('[data-preview-root]')?.getAttribute('data-ink')).toBe('muted');
    const warnEl = tile('tc-ground-warning').querySelector<HTMLElement>('.sh-tile')!;
    expect(warnEl.classList.contains('sh-class-warning')).toBe(true);
    expect(warnEl.classList.contains('sh-ground-warning')).toBe(true);
    expect(warnEl.classList.contains('sh-custom-ground')).toBe(false);
    expect(warnEl.classList.contains('sh-filled')).toBe(false);
    expect(warnEl.classList.contains('sh-fill-ink-white')).toBe(false);
    expect(warnEl.classList.contains('sh-glyph-tinted')).toBe(false);
    expect(warnEl.getAttribute('data-band-clip')).toBe('true');
    expect(warnEl.style.getPropertyValue('--off-fill')).toBe('');
    expect(warnEl.style.getPropertyValue('--glyph')).toBe('');
    expect(warnEl.style.getPropertyValue('--band-ink')).toBe('');
    expect(warnEl.style.getPropertyValue('--band-line')).toBe('');
    expect(warnEl.style.getPropertyValue('--band-glyph')).toBe('');
    expect(warnEl.style.getPropertyValue('--band-fill')).toBe('color-mix(in srgb, var(--warn) 32%, var(--sheet-cell, #141416))');
    expect(warnEl.querySelector('.sh-tile-band-ink .sh-tile-glyph')).not.toBeNull();
    expect(warnEl.querySelector('.sh-tile-band-ink .sh-tile-line')).not.toBeNull();

    const warnTintedEl = tile('tc-ground-warning-tinted').querySelector<HTMLElement>('.sh-tile')!;
    expect(warnTintedEl.classList.contains('sh-ground-warning')).toBe(true);
    expect(warnTintedEl.classList.contains('sh-glyph-tinted')).toBe(true);
    expect(warnTintedEl.style.getPropertyValue('--glyph')).toBe('rgb(90 200 250)');
    expect(warnTintedEl.style.getPropertyValue('--band-ink')).toBe('');
    expect(warnTintedEl.style.getPropertyValue('--band-glyph')).toBe('');

    const coloredBand = tile('tc-ground-colored').querySelector<HTMLElement>('.sh-tile')!.style.getPropertyValue('--band-fill');
    expect(coloredBand).toContain('78%, transparent');
    expect(coloredBand).toContain('rgba(28, 28, 30, .50)');

    expect(grabberInBand(0.2, 180, 10, false)).toBe(true);
    expect(grabberInBand(0.2, 180, 10, true)).toBe(true);
    expect(grabberInBand(0.02, 180, 10, true)).toBe(false);

    const { document, house } = tilecontractStory();
    const fullLight = render(<RenderCtx.Provider value={{ document, mode: 'use', house, overlay: emptyOverlay, stateStyles: document.stateStyles, env: { states: {}, inputs: {}, area: {}, scope: {} }, run: vi.fn(), surface: 'page' } as never}>
      <BrightnessTile title="Full" entity={{ entityId: 'light.demo_tc_full', name: 'Full', state: 'on', brightness: 255, supportedColorModes: ['brightness'] }}/>
      <BrightnessTile title="Twenty" entity={{ entityId: 'light.demo_tc_twenty', name: 'Twenty', state: 'on', brightness: 51, supportedColorModes: ['brightness'] }}/>
    </RenderCtx.Provider>);
    const tiles = fullLight.container.querySelectorAll<HTMLElement>('.sh-dv-lighttile');
    expect(tiles[0].getAttribute('data-full')).toBe('true');
    expect(tiles[0].getAttribute('data-partial')).toBeNull();
    expect(tiles[1].getAttribute('data-partial')).toBe('true');
    expect(tiles[1].getAttribute('data-full')).toBeNull();
    expect(tiles[1].querySelector('.sh-dv-lighttile-actions')).not.toBeNull();

    // Disabled tiles drop authored glyph tints just like Native `UKGlassTileView`, while enabled idle tiles keep them.
    const disabledStory = tilecontractStory();
    const disabledGrid = disabledStory.document.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    const amber = { type: 'solid-rgb', red: 255, green: 159, blue: 10 };
    const enabledTile = disabledGrid.children.find(item => item.id === 'tc-ground-off')!;
    const disabledTile = disabledGrid.children.find(item => item.id === 'tc-ground-disabled')!;
    enabledTile.glyphTint = amber;
    disabledTile.glyphTint = amber;
    const disabledView = render(<Preview2 document={disabledStory.document} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={disabledStory.house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const enabledEl = disabledView.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-off"] .sh-tile')!;
    expect(enabledEl.classList.contains('sh-glyph-tinted')).toBe(true);
    expect(enabledEl.style.getPropertyValue('--glyph')).toBe('rgb(255 159 10)');
    const disabledEl = disabledView.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-disabled"] .sh-tile')!;
    expect(disabledEl.hasAttribute('data-disabled')).toBe(true);
    expect(disabledEl.classList.contains('sh-glyph-tinted')).toBe(false);
    expect(disabledEl.style.getPropertyValue('--glyph')).toBe('');

    // An unresolved style degrades to unavailable and selects disabledFill (matching Native `UKServerUIStateTileViews`), never offFill.
    const missingStory = tilecontractStory();
    const missingGrid = missingStory.document.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    const offSrc = missingGrid.children.find(item => item.id === 'tc-ground-off')!;
    missingGrid.children.push({
      ...offSrc, id: 'tc-ground-missing-style', props: {},
      binding: { entityId: 'sensor.demo_tc_plain', styleId: 'missing-style' },
      offFill: { type: 'solid-rgb', red: 255, green: 228, blue: 92 },
      disabledFill: { type: 'solid-rgb', red: 58, green: 58, blue: 60 },
    });
    const missingHouse = houseFrom({ states: [...missingStory.house.states!.values(), { entityId: 'sensor.demo_tc_plain', state: 'ready', name: 'Plain' }] });
    const missingView = render(<Preview2 document={missingStory.document} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={missingHouse} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const missingEl = missingView.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-missing-style"] .sh-tile')!;
    expect(missingEl.classList.contains('sh-unavailable')).toBe(true);
    expect(missingEl.textContent).toContain('Unavailable');
    expect(missingEl.style.getPropertyValue('--rest-ink')).toBe('#FFFFFF');

    // In edit mode, a forced state preview renders the forced state even when the backing entity is unavailable.
    const forcedStory = tilecontractStory();
    forcedStory.document.stateStyles!.styles.push(stylePreset('lock')!);
    const forcedGrid = forcedStory.document.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    forcedGrid.children.push({
      id: 'tc-forced-preview',
      type: 'state-tile',
      title: 'Forced lock',
      layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      props: {},
      binding: { entityId: 'lock.demo_forced_unavailable', styleId: 'lock' },
    });
    const forcedStates = new Map(forcedStory.house.states);
    forcedStates.set('lock.demo_forced_unavailable', { entityId: 'lock.demo_forced_unavailable', name: 'Forced lock', state: 'unavailable', attributes: {} });
    const forcedHouse = { ...forcedStory.house, states: forcedStates };
    const forcedView = render(<Preview2 document={forcedStory.document} mode="edit" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      statePreview={{ nodeId: 'tc-forced-preview', state: 'locked' }}
      window={previewWindows[0]} bezel={false} house={forcedHouse} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const forcedEl = forcedView.container.querySelector<HTMLElement>('[data-sel="node:tc-forced-preview"] .sh-tile')!;
    expect(forcedEl.classList.contains('sh-unavailable')).toBe(false);
    expect(forcedEl.textContent).toContain('Locked');

    // Truly read-only tiles carry `.sh-flat` (no glass sheen/rim), while interactive swipe and disc tiles keep the glass finish.
    const flatStory = tilecontractStory();
    const flatView = render(<Preview2 document={flatStory.document} mode="use" surface={{ kind: 'page', id: 'page-tc-ground' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={flatStory.house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const hasFlat = (id: string) => flatView.container.querySelector<HTMLElement>(`[data-sel="node:${id}"] .sh-tile`)!.classList.contains('sh-flat');
    expect(hasFlat('tc-ground-dead')).toBe(true);
    expect(hasFlat('tc-ground-disabled-custom')).toBe(true);
    expect(hasFlat('tc-ground-progress')).toBe(false);
    expect(hasFlat('tc-ground-blinds')).toBe(false);
    expect(hasFlat('tc-ground-fan')).toBe(false);
    expect(hasFlat('tc-ground-colored')).toBe(false);
    expect(hasFlat('tc-ground-disabled')).toBe(false);
    expect(hasFlat('tc-ground-off')).toBe(false);
  });

  it('follows the color an entity holds, clamped so white words read, and falls back to the exact ground', () => {
    const { document, house } = tilecontractStory();
    const page = document.pages.find(item => item.id === 'page-tc-ground')!;
    document.dataSources.push({ id: 'tint', kind: 'ha-entity', entityId: { type: 'literal', value: 'input_text.demo_tint' } });
    const ground = page.components.flatMap(node => 'children' in node ? node.children : [node]).find(node => node?.id === 'tc-ground-pair') as unknown as { offFill: unknown };
    ground.offFill = { type: 'bound-color', value: { type: 'read', from: { type: 'source', sourceId: 'tint', path: ['state'] }, as: 'string', missing: 'unavailable' }, fallback: { type: 'solid-rgb', red: 1, green: 2, blue: 3 } };
    const shown = (state: string) => {
      const states = new Map(house.states); states.set('input_text.demo_tint', { entityId: 'input_text.demo_tint', state } as never);
      const view = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: page.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
        window={previewWindows[0]} bezel={false} house={{ ...house, states }} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
      const styled = view.container.querySelector<HTMLElement>('[data-sel="node:tc-ground-pair"] [style*="--off-fill"]')!;
      const out = [styled.style.getPropertyValue('--off-fill'), styled.style.getPropertyValue('--rest-ink')]; cleanup(); return out;
    };
    const [fill, ink] = shown('rgba(255, 215, 0, 1)');
    expect(fill).toMatch(/^rgb\(\d+ \d+ 0\)$/);
    expect(ink).toBe('#FFFFFF');
    expect(shown('Unknown')[0]).toBe('rgb(1 2 3)');
  });
});
