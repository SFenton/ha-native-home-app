// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { tilecontractStory } from '../src/preview2/fixtures/tilecontract-story';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { BrightnessTile } from '../src/preview2/nodes/custom-lights';
import { grabberInBand } from '../src/preview2/nodes/swipe';
import { RenderCtx } from '../src/preview2/render-context';
import type { CompositionDocument } from '../src/shared/composition/schema';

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
      expect(node.querySelector('.sh-tile-disc')?.getAttribute('data-face')).toBe('lit');
    }
    expect(twenty.querySelector<HTMLElement>('.sh-tile')!.style.getPropertyValue('--share')).toBe('0.2');
    expect(fifty.querySelector<HTMLElement>('.sh-tile')!.style.getPropertyValue('--share')).toBe('0.5');
  });
  it('suppresses disabled and unavailable bands, faces and gestures without fading the tile', () => {
    const { tile } = draw();
    for (const id of ['tc-ground-dead', 'tc-ground-disabled']) {
      const node = tile(id);
      expect(node.querySelector('.sh-tile-band')).toBeNull();
      expect(node.querySelector('.sh-swipe-grabber')).toBeNull();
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
    expect(node.querySelector('.sh-swipe-grabber')).toBeNull();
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
    expect(swipe).toContain('opacity: .62');
    expect(swipe).toContain('opacity: .85');
    expect(layout).toContain('.sh-tile-parts[data-fit=below] > .sh-state-tile .sh-tile-body, .sh-tile-parts[data-fit=below] > .sh-state-tile .sh-tile-band-ink { padding-block-end: 64px; }');
    expect(layout).toContain('.sh-tile-parts[data-fit=below] > .sh-tile-discs { position: absolute; inset-block-start: auto; inset-block-end: 12px; inset-inline: 14px; justify-content: center; background: none; padding: 0; }');
    expect(swipe).toContain('.sh-tile-parts[data-fit=below] .sh-swipe-grabber { top: calc((100% - 52px) / 2); }');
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
    const grid = doc.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    grid.children.push({
      id: 'tc-in-progress-neutral',
      type: 'state-tile',
      title: 'Front lock',
      layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      props: {},
      binding: { entityId: 'lock.demo_in_progress', builtIn: 'lock' },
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
      binding: { entityId: 'lock.demo_in_progress_band', builtIn: 'lock' },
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
    const grid = doc.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    grid.children.push({
      id: 'tc-in-progress-discs',
      type: 'state-tile',
      title: 'Front lock',
      layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      props: { discs: [{ id: 'd1', icon: { type: 'sf-symbol', name: 'power', rendering: 'canonical', unavailable: 'fallback' }, label: 'Toggle', action: { type: 'service', domain: 'lock', service: 'lock', entityId: 'lock.demo_in_progress_discs' } }] },
      binding: { entityId: 'lock.demo_in_progress_discs', builtIn: 'lock' },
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
    const forcedGrid = forcedStory.document.pages.find(page => page.id === 'page-tc-ground')!.components[0] as { children: Record<string, unknown>[] };
    forcedGrid.children.push({
      id: 'tc-forced-preview',
      type: 'state-tile',
      title: 'Forced lock',
      layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'lock', rendering: 'canonical', unavailable: 'fallback' },
      props: {},
      binding: { entityId: 'lock.demo_forced_unavailable', builtIn: 'lock' },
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
});
