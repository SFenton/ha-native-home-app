// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContinuousFollowProvider, ContinuousFollowRegistry, useFollowLane, type FollowLaneHandle } from '../src/preview2/continuous-follow';
import { quantize } from '../src/shared/composition/continuous-follow';
import { BoundControlNode } from '../src/preview2/nodes/controls';
import { StateTileNode } from '../src/preview2/nodes/tiles';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createEnvironment, emptyOverlay } from '../src/preview2/projections';
import { createSelectionStore } from '../src/preview2/selection-store';
import { RowsProvider } from '../src/workspace2/rows';
import { FollowControlsRows } from '../src/workspace2/editors/FollowControlsRows';
import type { CompositionDocument } from '../src/shared/composition/schema';
import type { FollowPolicy } from '../src/shared/composition/continuous-follow';
import { stylePreset } from '../src/shared/composition/state-style-presets';

afterEach(() => { cleanup(); vi.useRealTimers(); });
const range = { min: 0, max: 100, step: 1 };
const policy = (mode: FollowPolicy['mode'] = 'scale', display: FollowPolicy['display'] = 'mean', targets = ['c1','c2']): FollowPolicy => ({ mode, display, targets });
const context = (dispatch = vi.fn()): RenderContext => ({ mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), stateStyles: { type: 'state-styles@1', styles: [stylePreset('switch-plain')!] }, house: {}, overlay: emptyOverlay, field: () => undefined, local: () => undefined, run: vi.fn(), dispatch, store: createSelectionStore(), previous: new Map() });
const slider = (id: string, value: number, follow?: FollowPolicy): any => ({ id, title: id, type: 'bound-control', layout: { span: 1 }, props: { kind: 'slider', value: { type: 'literal', value }, range, unavailableText: 'Unavailable', commit: { mode: 'live', intervalMs: 300, minDelta: 5 }, ...(follow ? { follow } : {}) }, action: { type: 'call-service', domain: 'switch', service: id } });
const tile = (id: string, value: number, follow?: FollowPolicy): any => ({ id, title: id, type: 'state-tile', layout: { span: 1 }, icon: { type: 'sf-symbol', name: 'lightbulb', rendering: 'canonical', unavailable: 'fallback' }, binding: { entityId: `switch.demo_${id}`, styleId: 'switch-plain' }, props: { swipe: { axis: 'horizontal', range, value: { type: 'literal', value }, action: { type: 'call-service', domain: 'switch', service: id, data: { type: 'object', fields: { value: { type: 'control' } } } }, commit: 'release', label: id, format: '{value}%', ...(follow ? { follow } : {}) } } });
function Probe({ id, handle, follow }: { id: string; handle: FollowLaneHandle; follow?: FollowPolicy }) {
  const registry = useFollowLane(id, handle, follow);
  return <output data-testid={id}>{registry?.getPreview(id) ?? handle.displayed() ?? 'none'}:{registry?.aggregate(id, 50) ?? 'none'}</output>;
}
function lane(value: number, feed = vi.fn(), participates = true): FollowLaneHandle {
  return { range, displayed: () => value, isHolding: () => false, participates: () => participates, isDragging: () => false, feed, setFollowPreview: vi.fn() };
}
describe('continuous follow preview', () => {
  it('feeds a lane before replacing its preview and reads fresh state after the handoff', () => {
    const registry = new ContinuousFollowRegistry(), order: string[] = [];
    let shown = 40, holding = false, preview: number | null = null;
    const handle: FollowLaneHandle = {
      ...lane(40), displayed: () => { order.push('display'); return preview ?? shown; },
      isHolding: () => { order.push('hold'); return holding; }, participates: () => { order.push('participates'); return true; },
      feed: input => { order.push(`feed:${input.type}`); if (input.type === 'release') { shown = input.value; holding = true; } },
      setFollowPreview: value => { order.push(`preview:${value}`); preview = value; },
    };
    registry.configure('parent', policy('snap', 'mean', ['c1']), range);
    registry.register('c1', Symbol(), handle);
    registry.beginFollow('parent', 40);
    registry.moveFollow('parent', 80);
    order.length = 0;
    registry.releaseFollow('parent', 80);
    expect(order.filter(item => item !== 'participates').slice(0, 4)).toEqual(['feed:release', 'preview:null', 'display', 'hold']);
    expect(order.at(-1)).toBe('participates');
    expect(registry.aggregate('parent', 40)).toBe(80);
    expect(registry.hasActiveHold('parent')).toBe(true);
  });
  it('holds children and their parent across staggered echoes, confirms cleanly, and releases a failed child', () => {
    vi.useFakeTimers();
    const pending: Array<(ok: boolean) => void> = [];
    const dispatch = vi.fn((_action, _value, _scope, _values, done) => { pending.push(done); });
    const draw = (a: number, b: number) => <RenderCtx value={context(dispatch)}><ContinuousFollowProvider surfaceId="echo"><BoundControlNode node={slider('parent', 40, policy('snap', 'mean', ['c1', 'c2']))}/><BoundControlNode node={slider('c1', a)}/><BoundControlNode node={slider('c2', b)}/></ContinuousFollowProvider></RenderCtx>;
    const view = render(draw(40, 40));
    const value = (id: string) => (screen.getByRole('slider', { name: id }) as HTMLInputElement).value;
    fireEvent.pointerDown(screen.getByRole('slider', { name: 'parent' }));
    fireEvent.change(screen.getByRole('slider', { name: 'parent' }), { target: { value: '80' } });
    fireEvent.pointerUp(screen.getByRole('slider', { name: 'parent' }));
    expect([value('parent'), value('c1'), value('c2')]).toEqual(['80', '80', '80']);
    for (const done of pending) act(() => done(true));
    view.rerender(draw(52, 40));
    expect([value('parent'), value('c1'), value('c2')]).toEqual(['80', '80', '80']);
    view.rerender(draw(52, 68));
    expect([value('parent'), value('c1'), value('c2')]).toEqual(['80', '80', '80']);
    view.rerender(draw(79, 68));
    expect([value('parent'), value('c1'), value('c2')]).toEqual(['80', '79', '80']);
    view.rerender(draw(79, 80));
    expect([value('parent'), value('c1'), value('c2')]).toEqual(['80', '79', '80']);
    fireEvent.pointerDown(screen.getByRole('slider', { name: 'c1' }));
    fireEvent.change(screen.getByRole('slider', { name: 'c1' }), { target: { value: '90' } });
    fireEvent.pointerUp(screen.getByRole('slider', { name: 'c1' }));
    act(() => pending.at(-1)?.(false));
    expect(value('c1')).toBe('79');
    expect(value('parent')).toBe('80');
    view.unmount();
  });
  it('reverts parent and children together to their latest live values at timeout', () => {
    vi.useFakeTimers();
    const dispatch = vi.fn((_action, _value, _scope, _values, done) => done?.(true));
    const draw = (a: number, b: number) => <RenderCtx value={context(dispatch)}><ContinuousFollowProvider surfaceId="timeout"><BoundControlNode node={slider('parent', 40, policy('snap', 'mean', ['c1', 'c2']))}/><BoundControlNode node={slider('c1', a)}/><BoundControlNode node={slider('c2', b)}/></ContinuousFollowProvider></RenderCtx>;
    const view = render(draw(40, 40));
    const value = (id: string) => (screen.getByRole('slider', { name: id }) as HTMLInputElement).value;
    fireEvent.pointerDown(screen.getByRole('slider', { name: 'parent' }));
    fireEvent.change(screen.getByRole('slider', { name: 'parent' }), { target: { value: '80' } });
    fireEvent.pointerUp(screen.getByRole('slider', { name: 'parent' }));
    view.rerender(draw(52, 40));
    view.rerender(draw(52, 68));
    expect([value('parent'), value('c1'), value('c2')]).toEqual(['80', '80', '80']);
    act(() => vi.advanceTimersByTime(4000));
    expect([value('parent'), value('c1'), value('c2')]).toEqual(['60', '52', '68']);
  });
  it('registers token-checked lanes and detaches mid-drag without removing replacements', () => {
    const c1 = vi.fn(), c2 = vi.fn();
    const registry = new ContinuousFollowRegistry(), old = Symbol(), replacement = Symbol();
    registry.configure('parent', policy(), range);
    registry.register('c1', old, lane(25,c1)); registry.register('c2', Symbol(), lane(75,c2));
    expect(registry.aggregate('parent',50)).toBe(50);
    expect(registry.beginFollow('parent',50)).toBe(true);
    registry.moveFollow('parent',75);
    registry.unregister('c1', replacement);
    expect(registry.participates('c1')).toBe(true);
    registry.register('c1', replacement, lane(25,c1));
    registry.unregister('c1', old);
    expect(registry.participates('c1')).toBe(true);
    registry.detach('c1');
    registry.releaseFollow('parent',75);
    expect(c1.mock.calls.map(item => item[0].type)).toEqual(['begin','move','cancel']);
    expect(c2.mock.calls.map(item => item[0].type)).toEqual(['begin','move','release']);
  });
  it('runs none, snap and scale through each child lane, never the parent lane', () => {
    vi.useFakeTimers();
    for (const mode of ['none','snap','scale'] as const) {
      const dispatch = vi.fn((_action, _value, _scope, _values, done) => done?.(true));
      const view = render(<RenderCtx value={context(dispatch)}><ContinuousFollowProvider surfaceId={mode}><BoundControlNode node={slider('parent',50,policy(mode,'mean',['c1','c2']))}/><BoundControlNode node={slider('c1',25)}/><BoundControlNode node={slider('c2',75)}/></ContinuousFollowProvider></RenderCtx>);
      const parent = screen.getByRole('slider', { name: 'parent' }) as HTMLInputElement;
      fireEvent.pointerDown(parent); fireEvent.change(parent, { target: { value: '75' } }); fireEvent.pointerUp(parent);
      act(() => vi.advanceTimersByTime(400));
      const calls = dispatch.mock.calls.map(item => [item[0].service,item[1]]);
      if (mode === 'none') expect(calls).toEqual([['parent',75]]);
      else expect(calls.filter(item => item[0] !== 'parent')).toEqual(mode === 'snap' ? [['c1',75]] : [['c1',63],['c2',88]]);
      if (mode !== 'none') expect(calls.some(item => item[0] === 'parent')).toBe(false);
      view.unmount();
    }
  });
  it('shows aggregate own, mean and max from children and keeps parent holding while children hold', () => {
    vi.useFakeTimers();
    for (const [display, expected] of [['own','50'],['mean','50'],['max','75']] as const) {
      const view = render(<RenderCtx value={context()}><ContinuousFollowProvider surfaceId={display}><BoundControlNode node={slider('parent',50,policy('none',display,['c1','c2']))}/><BoundControlNode node={slider('c1',25)}/><BoundControlNode node={slider('c2',75)}/></ContinuousFollowProvider></RenderCtx>);
      expect((screen.getByRole('slider', { name: 'parent' }) as HTMLInputElement).value).toBe(expected);
      view.unmount();
    }
    let held = true, active = true;
    const registry = new ContinuousFollowRegistry(), token = Symbol();
    const handle = { ...lane(75), isHolding: () => held, participates: () => active };
    registry.configure('parent', policy('none', 'mean', ['c1']), range);
    registry.register('c1', token, handle);
    expect(registry.hasActiveHold('parent')).toBe(false);
    registry.configure('parent', policy('scale', 'mean', ['c1']), range);
    expect(registry.hasActiveHold('parent')).toBe(true);
    active = false; registry.sync('c1', token, handle);
    expect(registry.hasActiveHold('parent')).toBe(false);
    active = true; held = false; registry.sync('c1', token, handle);
    expect(registry.hasActiveHold('parent')).toBe(false);
  });
  it('suppresses parent dispatch when no target participates, handles lifecycle edges, and arbitrates tiles against sliders', () => {
    const dispatch = vi.fn((_action, _value, _scope, _values, done) => done?.(true));
    const child = slider('c1',25); if (child.type === 'bound-control') delete child.props.value;
    const parent = slider('parent',50,policy('scale','mean',['c1']));
    parent.onDragChange = { type: 'set-local', stateId: 'drag', value: { type: 'control' } };
    parent.onRelease = { type: 'set-local', stateId: 'release', value: { type: 'control' } };
    const ctx = context(dispatch);
    const view = render(<RenderCtx value={ctx}><ContinuousFollowProvider surfaceId="fallback"><BoundControlNode node={parent}/><BoundControlNode node={child}/></ContinuousFollowProvider></RenderCtx>);
    const control = screen.getByRole('slider', { name: 'parent' });
    fireEvent.pointerDown(control); fireEvent.change(control, { target: { value: '75' } }); fireEvent.pointerUp(control);
    expect(dispatch).not.toHaveBeenCalled();
    expect(ctx.run).not.toHaveBeenCalled();
    view.unmount();

    const registry = new ContinuousFollowRegistry();
    expect(registry.beginDrag('tile')).toBe(true);
    expect(registry.beginDrag('slider')).toBe(false);
    registry.endDrag('tile');
    expect(registry.beginDrag('slider')).toBe(true);
    registry.endDrag('slider');

    // Child replacement mid-drag cancels the old lane and never sends move/release to the replacement.
    const oldFeed = vi.fn(), newFeed = vi.fn(), parentToken = Symbol('parent'), oldToken = Symbol('old'), newToken = Symbol('new');
    registry.configure('parent', policy('scale', 'mean', ['c1']), range);
    registry.register('parent', parentToken, lane(50));
    registry.register('c1', oldToken, lane(25, oldFeed));
    expect(registry.beginFollow('parent', 50)).toBe(true);
    registry.moveFollow('parent', 60);
    registry.register('c1', newToken, lane(25, newFeed));
    registry.moveFollow('parent', 75);
    registry.releaseFollow('parent', 75);
    expect(oldFeed.mock.calls.map(item => item[0].type)).toEqual(['begin', 'move', 'cancel']);
    expect(newFeed).not.toHaveBeenCalled();

    // Parent unregistration mid-drag cancels active child lanes and clears previews.
    const childFeed = vi.fn(), childPreview = vi.fn();
    registry.configure('parent', policy('scale', 'mean', ['c2']), range);
    registry.register('parent', parentToken, lane(50));
    registry.register('c2', Symbol('c2'), { ...lane(25, childFeed), setFollowPreview: childPreview });
    expect(registry.beginFollow('parent', 50)).toBe(true);
    registry.unregister('parent', parentToken);
    expect(childFeed.mock.calls.map(item => item[0].type)).toEqual(['begin', 'cancel']);
    expect(childPreview.mock.calls.at(-1)?.[0]).toBeNull();

    // Step bursts prune children disabled between steps.
    let c3Active = true;
    const c3Feed = vi.fn(), c4Feed = vi.fn();
    registry.configure('parent', policy('scale', 'mean', ['c3', 'c4']), range);
    registry.register('parent', parentToken, lane(50));
    registry.register('c3', Symbol('c3'), { ...lane(25, c3Feed), participates: () => c3Active });
    registry.register('c4', Symbol('c4'), lane(75, c4Feed));
    expect(registry.driveStep('parent', 60)).toBe(true);
    c3Active = false;
    expect(registry.driveStep('parent', 75)).toBe(true);
    expect(c3Feed.mock.calls.map(item => item[0].type)).toEqual(['step', 'cancel']);
    expect(c4Feed.mock.calls.map(item => item[0].type)).toEqual(['step', 'step']);

    // Starting a drag within 400ms of a step must cancel the stale step timer so the drag session survives past 400ms.
    vi.useFakeTimers();
    try {
      const dragChildFeed = vi.fn();
      const dragReg = new ContinuousFollowRegistry();
      dragReg.configure('p', policy('scale', 'mean', ['c']), range);
      dragReg.register('p', Symbol('p'), lane(50));
      dragReg.register('c', Symbol('c'), lane(25, dragChildFeed));
      expect(dragReg.driveStep('p', 60)).toBe(true);
      expect(dragReg.beginFollow('p', 60)).toBe(true);
      vi.advanceTimersByTime(600);
      expect(dragReg.moveFollow('p', 80)).toBe(true);
      expect(dragReg.releaseFollow('p', 80)).toBe(true);
      expect(dragChildFeed.mock.calls.map(item => item[0].type)).toEqual(['step', 'begin', 'move', 'release']);
    } finally {
      vi.useRealTimers();
    }

    // Extreme scientific-notation and non-divisible ranges quantize cleanly inside [min, max] with cross-platform parity.
    expect(() => quantize(5e-100, { min: 0, max: 1e-99, step: 1e-101 })).not.toThrow();
    expect(quantize(5e-100, { min: 0, max: 1e-99, step: 1e-101 })).toBeCloseTo(5e-100, 102);
    expect(quantize(0.5, { min: 0, max: 1, step: 1e-310 })).toBe(0.5);
    expect(quantize(0.15, { min: 0, max: 0.15, step: 0.1 })).toBe(0.15);
    expect(quantize(3.1e-11, { min: 0, max: 1e-10, step: 1e-12 })).toBe(3.1e-11);
    expect(quantize(0.0000005, { min: 0.0000001, max: 0.0000005, step: 0.0000001 })).toBe(0.0000005);

    // Drag arbitration blocks another control's keyboard/VoiceOver step while a drag is active.
    const arbReg = new ContinuousFollowRegistry();
    expect(arbReg.beginDrag('a')).toBe(true);
    expect(arbReg.canBegin('a')).toBe(true);
    expect(arbReg.canBegin('b')).toBe(false);
    arbReg.endDrag('a');
    expect(arbReg.canBegin('b')).toBe(true);
  });
  it('keeps a swiped tile subtitle live without filledWhen and gates errors and unavailability', () => {
    const ctx = context(); ctx.house = { states: new Map(['a','b'].map(id => [`switch.demo_${id}`, { entityId: `switch.demo_${id}`, name: id, state: 'on' }])) };
    const view = render(<RenderCtx value={ctx}><ContinuousFollowProvider surfaceId="tiles"><StateTileNode node={tile('a',50,policy('none','mean',['b']))}/><StateTileNode node={tile('b',75)}/></ContinuousFollowProvider></RenderCtx>);
    const frame = view.container.querySelector('[data-testid="swipe-frame"]')!;
    expect(frame.textContent).toContain('75%');
    expect(frame.querySelector('.sh-tile-band')).toBeTruthy();
    const bad = tile('a',50,policy('none','mean',['b']));
    bad.errorWhen = { type: 'compare', op: 'eq', left: { type: 'literal', value: 1 }, right: { type: 'literal', value: 1 } };
    view.rerender(<RenderCtx value={ctx}><ContinuousFollowProvider surfaceId="tiles"><StateTileNode node={bad}/><StateTileNode node={tile('b',75)}/></ContinuousFollowProvider></RenderCtx>);
    expect(view.container.querySelector('[data-testid="swipe-frame"]')?.textContent).not.toContain('75%');
    expect(view.container.querySelector('[data-testid="swipe-frame"]')?.textContent).toContain('On');
  });
  it('preserves links and display when switching to none and removes empty none/own', () => {
    const doc = { pages: [{ components: [slider('parent',50,policy('scale','mean',['c1'])),slider('c1',25)] }] } as unknown as CompositionDocument;
    const change = vi.fn();
    const path = ['pages',0,'components',0,'props','follow'];
    const view = render(<RowsProvider value={{ document: doc, onChange: change, onError: vi.fn() }}><FollowControlsRows path={path}/></RowsProvider>);
    fireEvent.change(screen.getByRole('combobox', { name: 'When Dragged' }), { target: { value: 'none' } });
    expect(change.mock.calls.at(-1)?.[0].pages[0].components[0].props.follow).toEqual(policy('none','mean',['c1']));
    const next = change.mock.calls.at(-1)![0];
    view.rerender(<RowsProvider value={{ document: next, onChange: change, onError: vi.fn() }}><FollowControlsRows path={path}/></RowsProvider>);
    fireEvent.change(screen.getByRole('combobox', { name: 'Shows' }), { target: { value: 'own' } });
    expect(change.mock.calls.at(-1)?.[0].pages[0].components[0].props.follow).toEqual(policy('none','own',['c1']));
  });
});
