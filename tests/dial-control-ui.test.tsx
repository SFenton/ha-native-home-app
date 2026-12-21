// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEnvironment, emptyOverlay, houseFrom } from '../src/preview2/projections';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';
import { DialControlNode } from '../src/preview2/nodes/dial-control';
import { buildDocumentIndex } from '../src/preview2/model';
import { compositionNodeSchema, type CompositionDocument } from '../src/shared/composition/schema';
import { authoredThermostat, newClimateSource, newDialControl, newThermostat } from '../src/shared/composition/dial-control-edit';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import type { Workspace2 } from '../src/workspace2/useWorkspace2';
import { copyOf, voiceIssues } from './support/copy';
import { Project } from './support/workspace2-surfaces';
import firstSlice from './fixtures/composition-first-slice.json';
import humidifierCorpus from '../contract/corpus/accept/dialctl-humidifier-number.json';

type J = Record<string, any>;
const slice = (firstSlice as unknown as { document: CompositionDocument }).document;
const lit = (value: unknown) => ({ type: 'literal', value });
const base = { id: 'dial', title: 'Study humidity', layout: { span: 1 } };
const range = { min: 20, max: 80, step: 1 };
const dialNode = (start: 'blank' | 'one' | 'range', tweak?: (node: J) => void): J => { const node = newDialControl(start, base, range) as J; tweak?.(node); return node; };
function documentWith(node: J, sources: J[] = []): CompositionDocument {
  const document = structuredClone(slice) as unknown as J;
  document.pages[0].components = [node];
  document.dataSources.push(...sources);
  return document as CompositionDocument;
}
const gapSource = { id: 'gap-source', kind: 'ha-entity', entityId: lit('input_number.demo_gap') };
const gapRead = { type: 'read', from: { type: 'source', sourceId: 'gap-source', path: ['state'] }, as: 'number', missing: 'unavailable' };
const house = (gap = '8') => houseFrom({ states: [{ entityId: 'input_number.demo_gap', name: 'Demo gap', state: gap }] });

afterEach(cleanup);
// A 316 pt dial laid out at the origin; jsdom lays nothing out.
beforeEach(() => {
  // jsdom has no PointerEvent; a mouse event with a pointer id carries the coordinates a drag reads.
  if (!('PointerEvent' in window)) Object.defineProperty(window, 'PointerEvent', { configurable: true, value: class extends MouseEvent { pointerId: number; constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 0; } } });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const box = this.tagName.toLowerCase() === 'svg' && this.closest('.sh-dc') ? 316 : 0;
    return { x: 0, y: 0, left: 0, top: 0, right: box, bottom: box, width: box, height: box, toJSON: () => ({}) } as DOMRect;
  });
});
afterEach(() => vi.restoreAllMocks());

function draw(document: CompositionDocument, mode: 'edit' | 'use' = 'use', states = house()) {
  const calls: string[] = [];
  const view = render(<Preview2 document={document} mode={mode} surface={{ kind: 'page', id: document.pages[0].id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
    house={states} overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={(line: string) => calls.push(line)}/>);
  return { ...view, calls };
}
/** Where a value on the 20 to 80 ring is on the 316 pt dial. */
function at(value: number, radius = 145 * 316 / 320) {
  const angle = (135 + 270 * ((value - 20) / 60)) * Math.PI / 180;
  return { clientX: 158 + radius * Math.cos(angle), clientY: 158 + radius * Math.sin(angle) };
}
const stopper = (id: string) => screen.getByTestId(`stopper-${id}`);
const now = (id: string) => Number(stopper(id).getAttribute('aria-valuenow'));
const drag = (id: string, to: number) => {
  fireEvent.pointerDown(stopper(id), { pointerId: 1, ...at(now(id)) });
  fireEvent.pointerMove(stopper(id), { pointerId: 1, ...at(to) });
  fireEvent.pointerUp(stopper(id), { pointerId: 1, ...at(to) });
};

describe('the simulator’s dial', () => {
  it('paints converted thermostat targets from the global action without changing its command or source', () => {
    const thermostat = newThermostat(base, 'demo-thermostat');
    const source = newClimateSource('demo-thermostat', 'climate.demo_home') as J;
    source.inputs.actionEntityId = 'climate.demo_global';
    source.inputs.effectiveAway = { modeEntityId: 'sensor.demo_mode', ecoEntityId: 'climate.demo_eco', fallbackEntityId: 'binary_sensor.demo_away' };
    const document = documentWith(authoredThermostat(thermostat as never), [source]);
    const heat = 'rgb(205 84 1)', cool = 'rgb(44 142 152)';
    const neutral = 'var(--dc-system-ink-secondary)';
    const transparentHeat = 'rgb(205 84 1 / 0)';
    const paint = (element: Element | null, property: 'stroke' | 'fill') =>
      element ? (element as SVGElement).style.getPropertyValue(property) : undefined;
    const render = (away: boolean, action: string) => draw(document, 'use', houseFrom({ states: [
      { entityId: 'climate.demo_home', name: 'Home', state: 'heat_cool', targetTempLow: 68, targetTempHigh: 75, currentTemperature: 72 },
      { entityId: 'climate.demo_eco', name: 'Eco', state: 'heat', temperature: 64, currentTemperature: 66.5 },
      { entityId: 'climate.demo_global', name: 'Global', state: action },
      { entityId: 'sensor.demo_mode', name: 'Mode', state: away ? 'Away' : 'Home' },
      { entityId: 'binary_sensor.demo_away', name: 'Away', state: away ? 'on' : 'off' },
    ] }));

    for (const [action, rim] of [['idle', neutral], ['heat', heat], ['cool', cool]]) {
      const { container, calls, unmount } = render(true, action);
      const control = screen.getByRole('slider', { name: 'Set to' });
      expect(control.getAttribute('aria-valuenow')).toBe('64');
      expect(control.getAttribute('aria-disabled')).toBe('true');
      const readout = screen.getByRole('img', { name: /Study humidity thermostat, .+, currently 66\.5°F, set to 64\.0°F/ });
      expect(readout.querySelector('.sh-dc-caption')?.textContent).toBe('64.0°F');
      expect(readout.querySelector('[data-icon="thermometer.medium"]')?.getAttribute('aria-hidden')).toBe('true');
      expect(paint(container.querySelector('.sh-dc-knob'), 'stroke')).toBe(rim);
      expect(paint(container.querySelector('.sh-dc-trail'), 'stroke')).toBe(transparentHeat);
      expect(paint(container.querySelector('.sh-dc-reading'), 'fill')).toBe(rim);
      fireEvent.keyDown(control, { key: 'ArrowUp' });
      expect(control.getAttribute('aria-valuenow')).toBe('64');
      expect(calls).toEqual([]);
      unmount();
    }

    const { container, unmount } = render(false, 'idle');
    const readout = screen.getByRole('img', { name: 'Study humidity thermostat, Idle, currently 72°F, set to 68.0 · 75.0' });
    expect(readout.querySelector('.sh-dc-caption')?.textContent).toBe('68.0 · 75.0');
    expect(readout.querySelector('[data-icon="thermometer.medium"]')).toBeTruthy();
    expect([...container.querySelectorAll('.sh-dc-knob')].map(element => paint(element, 'stroke'))).toEqual([heat, cool]);
    expect([...container.querySelectorAll('.sh-dc-trail')].map(element => paint(element, 'stroke'))).toEqual([heat, cool]);
    expect(paint(container.querySelector('.sh-dc-reading'), 'fill')).toBe(neutral);
    unmount();
  });
  it('names the dial and each stopper, with their values, for a screen reader', () => {
    draw(documentWith(dialNode('range')), 'edit');
    expect(screen.getByRole('group', { name: 'Study humidity' })).toBeTruthy();
    const low = screen.getByRole('slider', { name: 'Low' }), high = screen.getByRole('slider', { name: 'High' });
    expect([low.getAttribute('aria-valuenow'), low.getAttribute('aria-valuemin'), low.getAttribute('aria-valuemax')]).toEqual(['35', '20', '80']);
    expect(high.getAttribute('aria-valuetext')).toBe('65');
    expect(screen.getByRole('img', { name: /Study humidity/ })).toBeTruthy();
  });
  it('a spoken value uses {value}', () => {
    draw(documentWith(dialNode('one', node => { node.props.stoppers[0].spokenValue = '{value} percent'; })), 'edit');
    expect(screen.getByRole('slider', { name: 'Target' }).getAttribute('aria-valuetext')).toBe('50 percent');
  });
  it('formats a generic caption from the drag, cancellation and released preview', () => {
    draw(documentWith(dialNode('one', node => {
      node.props.center = {
        value: { shows: 'target', fractionDigits: 1, unit: '%' },
        caption: { type: 'stopper-values', context: { current: 'now {value}', unknownCurrent: 'not known', setpoints: 'target {value}' } },
      };
    })));
    const readout = () => screen.getByRole('img').getAttribute('aria-label');
    expect(readout()).toBe('Study humidity, now 50%, target 50.0%');
    fireEvent.pointerDown(stopper('target'), { pointerId: 1, ...at(50) });
    fireEvent.pointerMove(stopper('target'), { pointerId: 1, ...at(62) });
    expect(readout()).toBe('Study humidity, now 62%, target 62.0%');
    expect(screen.getByText('62.0%')).toBeTruthy();
    fireEvent.pointerCancel(stopper('target'), { pointerId: 1 });
    expect(readout()).toBe('Study humidity, now 50%, target 50.0%');
    drag('target', 65);
    expect(readout()).toBe('Study humidity, now 65%, target 65.0%');
  });
  it('is inert in Edit and draggable in Use', () => {
    const { calls, unmount } = draw(documentWith(dialNode('one')), 'edit');
    fireEvent.keyDown(stopper('target'), { key: 'ArrowUp' });
    expect(now('target')).toBe(50);
    unmount();
    const used = draw(documentWith(dialNode('one')), 'use');
    drag('target', 62);
    expect(now('target')).toBe(62);
    expect(used.calls.length).toBe(1);
    expect(used.calls[0]).toMatch(/set value/);
    void calls;
  });
  it('drags a Bed projection locally and asks for scope without dispatching a service', () => {
    const bed = {
      id: 'bed', title: 'Bed', type: 'dial-control', layout: { span: 1 },
      binding: { projection: 'bed-side-target@1', sourceId: 'bed-source' },
      props: {
        size: 'modal', stoppers: [{ id: 'target', label: lit('Target level') }],
        scope: { title: 'Apply level?', message: '{bed} {phase} {target}', messageFormat: 'bed-scope',
          tonightLabel: 'Tonight', allNightsLabel: 'All Nights', cancelLabel: 'Cancel' },
        unavailableText: 'Unavailable', failureText: 'Could not set {value}',
      },
      a11y: { label: lit('Bed target') },
    };
    const source = { id: 'bed-source', kind: 'model', model: 'bedroom-provider@1',
      inputs: { providerId: 'bed-provider', kind: 'bed-side' } };
    const config = {
      id: 'bed-config', kind: 'model', model: 'bedroom-config@1',
      inputs: {
        wakeProviderId: 'wake', environment: { scheduleEntityId: 'sensor.demo_schedule', householdAwayEntityId: 'sensor.demo_away',
          wakeLight: { id: 'wake', title: 'Wake', roomTitle: 'Bedroom', statusEntityId: 'sensor.demo_wake', sources: [] } },
        beds: [{ providerId: 'bed-provider', configuration: {
          id: 'bed', title: 'Bed', side: 'left', owner: 'alex', climateEntityId: 'climate.demo_bed',
          targetLevelEntityId: 'number.demo_bed_target', schedulePhaseEntityId: 'sensor.demo_bed_phase',
          hotFlashActiveEntityId: 'input_boolean.demo_bed_hot_flash',
        } }],
      },
    };
    const states = houseFrom({ states: [
      { entityId: 'climate.demo_bed', name: 'Bed', state: 'auto', currentTemperature: 90, unit: '°F' },
      { entityId: 'number.demo_bed_target', name: 'Target', state: '3', min: -10, max: 10, step: 1 },
      { entityId: 'sensor.demo_bed_phase', name: 'Phase', state: 'asleep' },
      { entityId: 'input_boolean.demo_bed_hot_flash', name: 'Hot Flash', state: 'off' },
    ] });
    const used = draw(documentWith(bed, [source, config]), 'use', states);
    const point = (value: number) => {
      const angle = (135 + 270 * ((value + 10) / 20)) * Math.PI / 180;
      return { clientX: 158 + 145 * 316 / 320 * Math.cos(angle), clientY: 158 + 145 * 316 / 320 * Math.sin(angle) };
    };
    const handle = screen.getByTestId('stopper-target');
    fireEvent.pointerDown(handle, { pointerId: 1, ...point(3) });
    fireEvent.pointerMove(handle, { pointerId: 1, ...point(5) });
    fireEvent.pointerUp(handle, { pointerId: 1, ...point(5) });
    expect(handle.getAttribute('aria-valuenow')).toBe('5');
    expect(screen.getByRole('dialog', { name: 'Apply level?' })).toBeTruthy();
    expect(used.calls).toEqual([]);
  });
  it('arrow keys move the focused stopper by its step, and Home and End go to the ends', () => {
    draw(documentWith(dialNode('range', node => { node.props.range.step = 5; node.props.stoppers[0].value = lit(30); node.props.stoppers[1].value = lit(60); })));
    fireEvent.keyDown(stopper('low'), { key: 'ArrowUp' });
    expect(now('low')).toBe(35);
    fireEvent.keyDown(stopper('low'), { key: 'ArrowDown' });
    fireEvent.keyDown(stopper('low'), { key: 'ArrowLeft' });
    expect(now('low')).toBe(25);
    fireEvent.keyDown(stopper('high'), { key: 'End' });
    expect(now('high')).toBe(80);
  });
  it('without a rule between them the stoppers stop at each other, in a drag and from a key', () => {
    draw(documentWith(dialNode('range', node => { node.props.stoppers[0].value = lit(30); node.props.stoppers[1].value = lit(40); })));
    drag('low', 70);
    expect(now('low')).toBe(40);
    fireEvent.keyDown(stopper('low'), { key: 'ArrowUp' });
    expect(now('low')).toBe(40);
  });
  it('Stay Apart by a number holds the gap in a drag and from a key', () => {
    draw(documentWith(dialNode('range', node => { node.props.stoppers[0].value = lit(30); node.props.stoppers[1].value = lit(50); node.props.between = { rule: 'stop', gap: lit(5) }; })));
    drag('low', 75);
    expect(now('low')).toBe(45);
    drag('high', 20);
    expect(now('high')).toBe(50);
    for (let press = 0; press < 3; press += 1) fireEvent.keyDown(stopper('low'), { key: 'ArrowUp' });
    expect(now('low')).toBe(45);
  });
  it('Stay Apart by a value from Home Assistant holds the gap it reads, and shows the stop mark while dragging', () => {
    draw(documentWith(dialNode('range', node => { node.props.stoppers[0].value = lit(30); node.props.stoppers[1].value = lit(60); node.props.between = { rule: 'stop', gap: gapRead }; }), [gapSource]), 'use', house('8'));
    fireEvent.pointerDown(stopper('low'), { pointerId: 1, ...at(30) });
    fireEvent.pointerMove(stopper('low'), { pointerId: 1, ...at(70) });
    expect(screen.getByTestId('stop-mark')).toBeTruthy();
    fireEvent.pointerUp(stopper('low'), { pointerId: 1, ...at(70) });
    expect(now('low')).toBe(52);
    expect(screen.queryByTestId('stop-mark')).toBeNull();
  });
  it('a gap that cannot be read makes the dial read-only', () => {
    draw(documentWith(dialNode('range', node => { node.props.between = { rule: 'stop', gap: gapRead }; }), [gapSource]), 'use', houseFrom({ states: [] }));
    expect(screen.getByTestId('dial-control').getAttribute('data-state')).toBe('read-only');
    // The readout only: no stoppers, no slider elements, no trails.
    expect(screen.queryAllByRole('slider')).toHaveLength(0);
    expect(document.querySelector('.sh-dc-knob, .sh-dc-trail')).toBeNull();
    expect(screen.getByRole('img', { name: /Study humidity/ })).toBeTruthy();
  });
  it('a dial that is not enabled is the readout only too', () => {
    const never = { type: 'state', sourceId: 'gap-source', path: ['state'], in: ['never'] };
    draw(documentWith(dialNode('range', node => { node.enabledWhen = { condition: never, whenUnknown: 'disabled' }; }), [gapSource]), 'use', house('8'));
    expect(screen.queryAllByRole('slider')).toHaveLength(0);
    expect(document.querySelector('.sh-dc-knob')).toBeNull();
  });
  it('tick dots are white on a trail and a band, and the label color on bare track', () => {
    draw(documentWith(dialNode('one', node => { node.props.ticks = { every: 20 }; node.props.bands = [{ from: 70, to: 80, ink: { type: 'solid-rgb', red: 1, green: 2, blue: 3 } }]; })), 'edit');
    const dots = [...document.querySelectorAll('.sh-dc-tick')].map(dot => dot.hasAttribute('data-on-ink'));
    // 20, 40 | 60, 80: the stopper is at 50 with a trail from the start, and the band holds 80.
    expect(dots).toEqual([true, true, false, true]);
  });
  it('a tap on the ring moves the nearest stopper', () => {
    const { container } = draw(documentWith(dialNode('range', node => { node.props.stoppers[0].value = lit(30); node.props.stoppers[1].value = lit(60); })));
    fireEvent.click(container.querySelector('.sh-dc svg')!, at(55));
    expect([now('low'), now('high')]).toEqual([30, 55]);
  });
  it('the one call carries each stopper under its own id', () => {
    vi.useFakeTimers();
    try {
      const { calls } = draw(documentWith(dialNode('range')));
      drag('high', 70);
      expect(calls).toHaveLength(1);
      fireEvent.keyDown(stopper('low'), { key: 'ArrowUp' });
      act(() => { vi.advanceTimersByTime(450); });
      expect(calls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it('reverts a failed dial call to the live value instead of leaving the preview stuck', () => {
    const node = dialNode('one', n => { n.props.stoppers[0].value = lit(50); });
    const pending: ((ok: boolean) => void)[] = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, house(), emptyOverlay), house: house(), overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(),
      dispatch: (_a, _v, _e, _vals, done) => { if (done) pending.push(done); },
      store: createSelectionStore(), previous: new Map(),
    };
    render(<RenderCtx.Provider value={context}><DialControlNode node={node as never}/></RenderCtx.Provider>);
    drag('target', 65);
    expect(now('target')).toBe(65);
    expect(pending).toHaveLength(1);
    act(() => pending[0](false));
    expect(now('target')).toBe(50);
  });
  it('keeps a queued shared-dial call targeting its original stopper after another stopper starts dragging', () => {
    const node = dialNode('range', n => {
      n.props.commit = { mode: 'live', intervalMs: 300 };
      n.props.stoppers[0].value = lit(30);
      n.props.stoppers[1].value = lit(70);
    });
    const dispatched: { values?: Record<string, unknown>; done?: (ok: boolean) => void }[] = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, house(), emptyOverlay), house: house(), overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(),
      dispatch: (_a, _v, _e, vals, done) => { dispatched.push({ values: vals, done }); },
      store: createSelectionStore(), previous: new Map(),
    };
    render(<RenderCtx.Provider value={context}><DialControlNode node={node as never}/></RenderCtx.Provider>);
    fireEvent.pointerDown(stopper('low'), { pointerId: 1, ...at(30) });
    fireEvent.pointerMove(stopper('low'), { pointerId: 1, ...at(35) });
    fireEvent.pointerMove(stopper('low'), { pointerId: 1, ...at(42) });
    fireEvent.pointerUp(stopper('low'), { pointerId: 1, ...at(42) });
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].values).toEqual({ low: 35, high: 70 });
    fireEvent.pointerDown(stopper('high'), { pointerId: 2, ...at(70) });
    act(() => dispatched[0].done?.(true));
    expect(dispatched).toHaveLength(2);
    expect(dispatched[1].values).toEqual({ low: 42, high: 70 });
  });
  it('reverts a successful dial call after the hold expires if the live value never echoes', () => {
    vi.useFakeTimers();
    try {
      const node = dialNode('one', n => { n.props.stoppers[0].value = lit(50); });
      const context: RenderContext = {
        mode: 'use', env: createEnvironment({ dataSources: [] }, house(), emptyOverlay), house: house(), overlay: emptyOverlay,
        field: () => undefined, local: () => undefined, run: vi.fn(),
        dispatch: (_a, _v, _e, _vals, done) => { done?.(true); },
        store: createSelectionStore(), previous: new Map(),
      };
      render(<RenderCtx.Provider value={context}><DialControlNode node={node as never}/></RenderCtx.Provider>);
      drag('target', 65);
      expect(now('target')).toBe(65);
      act(() => { vi.advanceTimersByTime(4_100); });
      expect(now('target')).toBe(50);
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps a shared dial optimistic value across an intermediate stale echo for the next combined payload', () => {
    const lowSource = { id: 'low-src', kind: 'ha-entity' as const, entityId: { type: 'literal' as const, value: 'input_number.demo_low' } };
    const highSource = { id: 'high-src', kind: 'ha-entity' as const, entityId: { type: 'literal' as const, value: 'input_number.demo_high' } };
    const node = dialNode('range', n => {
      n.props.stoppers[0].value = { type: 'read', from: { type: 'source', sourceId: 'low-src', path: ['state'] }, as: 'number', missing: 'unavailable' };
      n.props.stoppers[1].value = { type: 'read', from: { type: 'source', sourceId: 'high-src', path: ['state'] }, as: 'number', missing: 'unavailable' };
    });
    const dispatched: Record<string, unknown>[] = [];
    const makeContext = (low: number, high: number): RenderContext => {
      const h = houseFrom({
        states: [
          { entityId: 'input_number.demo_low', name: 'Demo low', state: String(low) },
          { entityId: 'input_number.demo_high', name: 'Demo high', state: String(high) },
        ],
      });
      return {
        mode: 'use', env: createEnvironment({ dataSources: [lowSource, highSource] }, h, emptyOverlay), house: h, overlay: emptyOverlay,
        field: () => undefined, local: () => undefined, run: vi.fn(),
        dispatch: (_a, _v, _e, vals, done) => { dispatched.push(vals ?? {}); done?.(true); },
        store: createSelectionStore(), previous: new Map(),
      };
    };
    const { rerender } = render(<RenderCtx.Provider value={makeContext(30, 70)}><DialControlNode node={node as never}/></RenderCtx.Provider>);
    drag('low', 42);
    expect(dispatched).toEqual([{ low: 42, high: 70 }]);
    rerender(<RenderCtx.Provider value={makeContext(35, 70)}><DialControlNode node={node as never}/></RenderCtx.Provider>);
    expect(now('low')).toBe(42);
    drag('high', 78);
    expect(dispatched).toEqual([{ low: 42, high: 70 }, { low: 42, high: 78 }]);
  });
  it('preserves a stepped low stopper during a burst switch and carries it in the high payload', () => {
    vi.useFakeTimers();
    try {
      const node = dialNode('range', n => {
        n.props.stoppers[0].value = lit(30);
        n.props.stoppers[1].value = lit(70);
      });
      const dispatched: Record<string, unknown>[] = [];
      const context: RenderContext = {
        mode: 'use', env: createEnvironment({ dataSources: [] }, house(), emptyOverlay), house: house(), overlay: emptyOverlay,
        field: () => undefined, local: () => undefined, run: vi.fn(),
        dispatch: (_a, _v, _e, values, done) => { dispatched.push(values ?? {}); done?.(true); },
        store: createSelectionStore(), previous: new Map(),
      };
      render(<RenderCtx.Provider value={context}><DialControlNode node={node as never}/></RenderCtx.Provider>);
      fireEvent.keyDown(stopper('low'), { key: 'ArrowUp' });
      expect(now('low')).toBe(31);
      fireEvent.pointerDown(stopper('high'), { pointerId: 2, ...at(70) });
      expect(now('low')).toBe(31);
      expect(dispatched).toEqual([{ low: 31, high: 70 }]);
      fireEvent.pointerMove(stopper('high'), { pointerId: 2, ...at(75) });
      fireEvent.pointerUp(stopper('high'), { pointerId: 2, ...at(75) });
      expect(now('low')).toBe(31);
      expect(dispatched.at(-1)).toEqual({ low: 31, high: 75 });
    } finally { vi.useRealTimers(); }
  });
});

// MARK: The inspector

function inspector(start: CompositionDocument) {
  const seen = { document: start };
  const view = render(<Project.Live document={start} seen={next => { seen.document = next; }}>{ws => {
    const entry = [...buildDocumentIndex(ws.document!).entries.values()].find(item => item.node?.id === 'dial')!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } } as Workspace2} onClose={() => {}} onOpenProject={() => {}} onError={() => {}}/>;
  }}</Project.Live>);
  const node = () => seen.document.pages[0].components[0] as unknown as J;
  return { ...view, node, seen };
}
/** Opens a Studio menu field by its name and returns its options. */
async function open(name: string) {
  const trigger = screen.getByRole('combobox', { name });
  await act(async () => { fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' }); fireEvent.mouseDown(trigger); fireEvent.click(trigger); });
  return waitFor(() => {
    const active = screen.getByRole('combobox', { name, expanded: true });
    const list = document.getElementById(active.getAttribute('aria-controls') ?? '');
    if (!list) throw new Error(`The ${name} menu is not open`);
    return within(list).getAllByRole('option');
  });
}
const choose = async (name: string, option: string) => {
  const item = (await open(name)).find(entry => entry.textContent?.startsWith(option));
  if (!item) throw new Error(`No option ${option}`);
  await act(async () => { fireEvent.pointerDown(item, { pointerType: 'mouse' }); fireEvent.click(item); });
};
const pickThermostat = async (field: string, entityId: string) => {
  fireEvent.click(screen.getByRole('button', { name: field }));
  const search = await screen.findByRole('searchbox', { name: 'Search entities' });
  fireEvent.change(search, { target: { value: entityId } });
  fireEvent.keyDown(search, { key: 'Enter' });
};

describe('the inspector', () => {
  it('shows an authored system role as a role, without replacing it with RGB', () => {
    const start = documentWith(dialNode('one', node => { node.props.stoppers[0].ink = { type: 'system-ink', role: 'secondary' }; }));
    const { node } = inspector(start);
    fireEvent.click(screen.getByRole('button', { name: /Target/ }));
    expect(screen.getByText('System Secondary')).toBeTruthy();
    expect(screen.getByText('Appearance and Increase Contrast')).toBeTruthy();
    expect(node().props.stoppers[0].ink).toEqual({ type: 'system-ink', role: 'secondary' });
  });
  it('reads Start From, Range, Stoppers and the rest in the Studio’s words, with no Between Stoppers for one stopper', () => {
    const { container } = inspector(documentWith(dialNode('one')));
    for (const title of ['Start From', 'Range', 'Stoppers', 'Sends', 'Reading, Bands, Ticks', 'Middle', 'States']) expect(screen.getByRole('region', { name: title })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Between Stoppers' })).toBeNull();
    for (const label of ['Lowest', 'Highest', 'Step', 'Size']) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Add Stopper' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/operand|predicate|handle id/i);
  });
  it('shows the bound Humidifier projection and consumed copy without authored range fields', () => {
    const projected = {
      id: 'dial', title: 'Target humidity', type: 'dial-control', layout: { span: 1 },
      binding: { projection: 'humidifier-number@1', sourceId: 'humidifier-source', command: 'target-humidity' },
      props: {
        labels: {
          action: 'Target Humidity', loading: 'Reading', unavailable: 'Unavailable', failed: 'Could not set',
          invalidTarget: 'Invalid target', highTarget: 'High target', tankFault: 'Tank removed', waterFault: 'Water low',
        },
        presentation: { type: 'section-heading' },
      },
    };
    const source = { id: 'humidifier-source', kind: 'model', model: 'humidifier@1', inputs: { title: 'Bedroom Humidifier' } };
    const { node } = inspector(documentWith(projected, [source]));
    for (const title of ['Humidifier', 'Copy', 'Presentation']) expect(screen.getByRole('region', { name: title })).toBeTruthy();
    expect(screen.getByText('humidifier-number@1')).toBeTruthy();
    expect(screen.getByText('Target Humidity', { selector: '.w2-summary' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Range' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Start From' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Invalid Target'), { target: { value: 'Choose a valid target' } });
    expect(node().props.labels.invalidTarget).toBe('Choose a valid target');
    expect(node().props).not.toHaveProperty('range');
    expect(node()).not.toHaveProperty('action');
  });
  it.each([
    ['Humidifier Mist', 'mist'],
    ['Humidifier Target', 'target-humidity'],
  ])('starts %s only after picking a Humidifier model', async (preset, command) => {
    const source = humidifierCorpus.document.dataSources[0];
    const start = dialNode('one');
    const { node, seen } = inspector(documentWith(start, [source, newClimateSource('climate-other')]));
    await choose('Preset', preset);
    expect(node()).toEqual(start);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a Humidifier' }));
    const models = await screen.findByRole('listbox', { name: 'Models' });
    const choices = within(models).getAllByRole('option');
    expect(choices.map(option => option.getAttribute('data-choice'))).toEqual([source.id]);
    fireEvent.click(choices[0]);
    expect(node()).toMatchObject({
      ...base, type: 'dial-control', binding: { projection: 'humidifier-number@1', sourceId: source.id, command },
    });
    expect(node()).not.toHaveProperty('action');
    expect(node()).not.toHaveProperty('a11y');
    expect(node().props).not.toHaveProperty('range');
    expect(screen.queryByRole('button', { name: /Only show when/ })).toBeNull();
    if (command === 'target-humidity') {
      const heading = screen.getByRole('combobox', { name: 'Heading' });
      fireEvent.change(heading, { target: { value: 'section-heading' } });
      expect(node().props.presentation).toEqual({ type: 'section-heading' });
      expect(compileCompositionDocument(seen.document).capabilities).toContain('sh.room-device-presentation@1');
      fireEvent.change(heading, { target: { value: 'none' } });
      expect(node().props).not.toHaveProperty('presentation');
    } else {
      expect(screen.queryByRole('combobox', { name: 'Heading' })).toBeNull();
    }
    expect(compileCompositionDocument(seen.document).capabilities).toContain('sh.dial-humidifier-number@1');
  });
  it('Add Stopper makes two, and Between Stoppers appears with its three words', async () => {
    const { node } = inspector(documentWith(dialNode('one')));
    fireEvent.click(screen.getByRole('button', { name: 'Add Stopper' }));
    expect(node().props.stoppers).toHaveLength(2);
    expect(screen.getByRole('region', { name: 'Between Stoppers' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add Stopper' })).toBeNull();
    expect((await open('Rule')).map(option => option.textContent).filter(text => /Each Other|Apart/.test(text ?? ''))).toEqual(['Can Pass Each Other', 'Stop at Each Other', 'Stay Apart']);
  });
  it('Stay Apart shows Gap with Use a Value, and writes a gap', async () => {
    const { node } = inspector(documentWith(dialNode('range')));
    await choose('Rule', 'Stay Apart');
    expect(node().props.between.rule).toBe('stop');
    expect(node().props.between.gap).toEqual(lit(1));
    expect(screen.getByLabelText('Gap')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Gap'), { target: { value: '5' } });
    fireEvent.blur(screen.getByLabelText('Gap'));
    expect(node().props.between.gap).toEqual(lit(5));
    expect(screen.getByRole('button', { name: 'Use a Value for Gap' }).textContent).toContain('Use a Value…');
    await choose('Rule', 'Can Pass Each Other');
    expect(node().props.between).toEqual({ rule: 'free' });
  });
  it('Remove Stopper leaves one and drops the rule', () => {
    const { node } = inspector(documentWith(dialNode('range')));
    fireEvent.click(screen.getAllByRole('button', { name: /Low/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Stopper Low' }));
    expect(node().props.stoppers).toHaveLength(1);
    expect(node().props.between).toBeUndefined();
  });
  it('When Released switches between one call and one per stopper', async () => {
    const { node } = inspector(documentWith(dialNode('range')));
    expect(screen.getByRole('button', { name: /^Call/ })).toBeTruthy();
    await choose('Call Form', 'One Call per Stopper');
    expect(node().action).toBeUndefined();
    expect(node().props.stoppers.every((item: J) => item.action)).toBe(true);
  });
  it('starts a generic typed dial only after choosing a thermostat and remembers that draft', async () => {
    const other = newClimateSource('climate-room-one', 'climate.demo_room_one');
    const start = dialNode('range', node => {
      node.visibleWhen = { type: 'viewer', isAdmin: true };
      node.whenUnknown = 'hide';
    });
    const { node, seen } = inspector(documentWith(start, [other]));
    await choose('Preset', 'Thermostat');
    expect(node()).toEqual(start);
    expect(screen.getByRole('button', { name: 'Choose a Thermostat' })).toBeTruthy();
    expect(seen.document.dataSources).toHaveLength(slice.dataSources.length + 1);

    await pickThermostat('Choose a Thermostat', 'climate.demo_room_two');
    const typed = node();
    expect(typed).toMatchObject({
      id: start.id, title: start.title, layout: start.layout, type: 'dial-control',
      visibleWhen: start.visibleWhen, whenUnknown: start.whenUnknown,
      props: { temperatureCommand: { sourceId: 'climate-climate-demo_room_two' } },
    });
    expect(typed).not.toHaveProperty('action');
    const caps = compileCompositionDocument(seen.document).capabilities;
    expect(caps).toContain('sh.dial-temperature-command@1');
    expect(caps).not.toContain('sh.climate-dial@1');

    await choose('Preset', 'Range');
    expect(node().props).not.toHaveProperty('temperatureCommand');
    expect(node().visibleWhen).toEqual(start.visibleWhen);
    await choose('Preset', 'Thermostat');
    expect(node()).toEqual(typed);
    expect(seen.document.dataSources).toHaveLength(slice.dataSources.length + 2);
  });
  it('rebinds only the selected typed dial and moves its read and command together', async () => {
    const sourceId = 'climate-shared';
    const original = newClimateSource(sourceId, 'climate.demo_old') as J;
    original.inputs.rangeCommitEntityIds.push('climate.demo_other');
    const make = (id: string) => authoredThermostat(newThermostat({ ...base, id }, sourceId) as never);
    const start = documentWith(make('dial'), [original]);
    const sibling = compositionNodeSchema.parse(make('other-dial'));
    start.pages[0].components.push(sibling);
    const { node, seen } = inspector(start);

    fireEvent.click(screen.getByRole('button', { name: 'Thermostat' }));
    const search = await screen.findByRole('searchbox', { name: 'Search entities' });
    fireEvent.change(search, { target: { value: 'switch.demo_wrong' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(node().props.temperatureCommand.sourceId).toBe(sourceId);
    fireEvent.change(search, { target: { value: 'climate.demo_new' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    const bound = node().props.temperatureCommand.sourceId;
    expect(bound).not.toBe(sourceId);
    expect(node().props.stoppers.map((stopper: J) => stopper.value.from.sourceId)).toEqual([bound, bound]);
    expect(node().props.center.top.from.sourceId).toBe(bound);
    expect(seen.document.pages[0].components[1]).toEqual(sibling);
    expect(seen.document.dataSources.find(item => item.id === sourceId)).toEqual(original);
    expect(seen.document.dataSources.find(item => item.id === bound)).toMatchObject({
      inputs: { entityId: 'climate.demo_new', rangeCommitEntityIds: ['climate.demo_new', 'climate.demo_other'] },
    });
    expect(compileCompositionDocument(seen.document).capabilities).toContain('sh.dial-temperature-command@1');
  });
  it('explicitly starts a Bed dial, preserves ordinary fields and round-trips its editable copy', async () => {
    const start = dialNode('one', node => {
      node.visibleWhen = { type: 'viewer', isAdmin: true };
      node.whenUnknown = 'hide';
    });
    const bed = { id: 'bed-source', kind: 'model', model: 'bedroom-provider@1',
      inputs: { providerId: 'bed-demo', kind: 'bed-side' } };
    const { node, seen } = inspector(documentWith(start, [bed]));
    await choose('Preset', 'Bed');
    fireEvent.click(screen.getByRole('button', { name: 'Choose a Bed' }));
    fireEvent.click(await screen.findByRole('option', { name: /bed-source/ }));
    expect(node()).toMatchObject({
      id: 'dial', title: base.title, layout: base.layout,
      type: 'dial-control', binding: { projection: 'bed-side-target@1', sourceId: 'bed-source' },
      visibleWhen: start.visibleWhen, whenUnknown: 'hide',
    });
    expect(node()).not.toHaveProperty('action');
    expect(node()).not.toHaveProperty('enabledWhen');

    fireEvent.change(screen.getByLabelText('Stopper Name'), { target: { value: 'Alex target' } });
    const scope = screen.getByRole('region', { name: 'Scope' });
    fireEvent.change(within(scope).getByLabelText('Title'), { target: { value: 'Apply Alex’s level?' } });
    fireEvent.change(within(scope).getByLabelText('Message'), { target: { value: '{bed} • {phase} • {target}' } });
    fireEvent.change(screen.getByLabelText('Failure Text'), { target: { value: 'Couldn’t set {value}.' } });
    fireEvent.change(screen.getByLabelText('Spoken Name'), { target: { value: 'Alex’s bed target' } });

    const parsed = compositionNodeSchema.parse(node());
    expect(parsed).toEqual(node());
    expect(node().props.stoppers[0].label).toEqual(lit('Alex target'));
    expect(node().props.scope).toMatchObject({ title: 'Apply Alex’s level?', message: '{bed} • {phase} • {target}' });
    expect(compileCompositionDocument(seen.document).capabilities).toEqual(expect.arrayContaining([
      'sh.dial-bed-side-target@1', 'sh.dial-control@1',
    ]));
  });
  it('Thermostat to Range to Thermostat comes back to the same thermostat, never the first one in the document', async () => {
    const roomOne = newClimateSource('climate-room-one', 'climate.demo_room_one'), roomTwo = newClimateSource('climate-room-two', 'climate.demo_room_two');
    const thermostat = newThermostat(base, 'climate-room-two') as J;
    thermostat.props.dial.maximum = 90; thermostat.props.hint = 'Second room';
    const { node } = inspector(documentWith(thermostat, [roomOne, roomTwo]));
    await choose('Preset', 'Range');
    expect(node().type).toBe('dial-control');
    expect(node().props.range).toEqual({ min: 45, max: 90, step: 0.5 });
    await choose('Preset', 'Thermostat');
    expect(node()).toEqual(thermostat);
  });
  it('explicitly converts a thermostat without changing its source or offering a raw action', () => {
    const source = newClimateSource('climate-room-two', 'climate.demo_room_two');
    const { node, seen } = inspector(documentWith(newThermostat(base, 'climate-room-two'), [source]));
    fireEvent.click(screen.getByRole('button', { name: 'Convert to Authored Dial' }));
    expect(node().type).toBe('dial-control');
    expect(node().props.temperatureCommand).toEqual({ sourceId: 'climate-room-two' });
    expect(node().props.stoppers.map((item: J) => item.value.from.path)).toEqual([['dialSetpoint'], ['dialHigh']]);
    expect(node().action).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'Sends' })).toBeNull();
    expect(seen.document.dataSources.find(item => item.id === 'climate-room-two')).toEqual(source);
    expect(screen.getByRole('combobox', { name: 'Caption' }).textContent).toContain('Formatted Stopper Values');
    expect(screen.queryByRole('button', { name: 'Add Spoken value' })).toBeNull();
    expect(compileCompositionDocument(seen.document).capabilities).toEqual(expect.arrayContaining(['sh.dial-temperature-command@1', 'sh.dial-caption-context@1']));
  });
  it('asks again when the source was rewritten while the node was a Range', async () => {
    const roomOne = newClimateSource('climate-room-one', 'climate.demo_room_one');
    const thermostat = { ...(newThermostat({ ...base, id: 'dial' }, 'climate-room-one') as J) };
    const start = documentWith(thermostat, [roomOne]);
    const { node, seen, rerender } = inspector(start);
    await choose('Preset', 'Range');
    expect(node().type).toBe('dial-control');
    // Another node changes the shared source's entity, then this one asks for its thermostat back.
    const rewritten = structuredClone(seen.document) as unknown as J;
    rewritten.dataSources.find((source: J) => source.id === 'climate-room-one').inputs.entityId = 'climate.demo_room_two';
    rerender(<Project.Live key="rewritten" document={rewritten as CompositionDocument} seen={next => { seen.document = next; }}>{ws => {
      const entry = [...buildDocumentIndex(ws.document!).entries.values()].find(item => item.node?.id === 'dial')!;
      return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } } as Workspace2} onClose={() => {}} onOpenProject={() => {}} onError={() => {}}/>;
    }}</Project.Live>);
    await choose('Preset', 'Thermostat');
    expect(node().type).toBe('dial-control');
    expect(screen.getByRole('button', { name: 'Choose a Thermostat' })).toBeTruthy();
  });
  it('One Value and Blank on a thermostat make those starts, not a Range', async () => {
    const roomOne = newClimateSource('climate-room-one', 'climate.demo_room_one');
    const { node } = inspector(documentWith(newThermostat(base, 'climate-room-one') as J, [roomOne]));
    await choose('Preset', 'One Value');
    expect(node().props.stoppers).toHaveLength(1);
    expect(node().props.stoppers[0].trail).toBe('from-start');
  });
});

describe('the copy', () => {
  const surfaces: [string, () => CompositionDocument][] = [
    ['one-stopper', () => documentWith(dialNode('one'))],
    ['stay-apart', () => documentWith(dialNode('range', node => { node.props.between = { rule: 'stop', gap: lit(5) }; node.props.ticks = { every: 10 }; }))],
    ['thermostat', () => documentWith(newThermostat(base, 'climate-demo') as J, [newClimateSource('climate-demo', 'climate.demo_hall')])],
  ];
  for (const [name, make] of surfaces) {
    it(`${name} reads as the snapshot and keeps the voice rules`, async () => {
      const { container } = inspector(make());
      await expect(copyOf(container)).toMatchFileSnapshot(`./snapshots/copy/properties-dial-control-${name}.txt`);
      expect(voiceIssues(container)).toEqual([]);
    });
  }
});
