// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useContinuousCommit } from '../src/preview2/continuous';
import { BoundControlNode } from '../src/preview2/nodes/controls';
import { RepeatNode } from '../src/preview2/nodes/repeat';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createEnvironment, emptyOverlay } from '../src/preview2/projections';
import { createSelectionStore } from '../src/preview2/selection-store';
import type { Config } from '../src/shared/composition/continuous-commit';
import { holdMsFor } from '../src/shared/composition/continuous-commit';

afterEach(() => { cleanup(); vi.useRealTimers(); });
const base: Config = { policy: { mode: 'live', intervalMs: 300 }, min: 0, max: 100, step: 1, hasAction: true, hasDragCall: false, hasZeroAction: false };
function setup(config = base) {
  vi.useFakeTimers();
  const run = vi.fn(), dispatch = vi.fn();
  const context: RenderContext = { mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay, field: () => undefined, local: () => undefined, run, dispatch, store: createSelectionStore(), previous: new Map() };
  const hook = renderHook(() => useContinuousCommit({ site: 'test', config, live: 40, execute: (value, _use, _values, done) => dispatch(value, done) }), { wrapper: ({ children }) => <RenderCtx.Provider value={context}>{children}</RenderCtx.Provider> });
  return { hook, run, dispatch };
}
describe('continuous preview hook', () => {
  it('uses authored hold durations and keeps staggered live echoes until confirmation or the latest-live timeout', () => {
    vi.useFakeTimers();
    const context: RenderContext = { mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay, field: () => undefined, local: () => undefined, run: vi.fn(), store: createSelectionStore(), previous: new Map() };
    const dispatch = vi.fn();
    const hook = renderHook(({ live }) => useContinuousCommit({ site: 'echo', config: { ...base, policy: 'release', holdMs: 1000 }, live, execute: (value, _use, _values, done) => dispatch(value, done) }), { initialProps: { live: 40 }, wrapper: ({ children }) => <RenderCtx.Provider value={context}>{children}</RenderCtx.Provider> });
    expect(holdMsFor()).toBe(4000);
    expect(holdMsFor({ type: 'call-service', domain: 'light', service: 'turn_on', optimistic: [{ sourceId: 'source', value: 'on', revertAfterSeconds: 1, failsOnTimeout: false }] })).toBe(1000);
    act(() => { hook.result.current.begin(40); hook.result.current.release(80); });
    expect(hook.result.current.isHoldingNow()).toBe(true);
    act(() => dispatch.mock.calls[0][1](true));
    hook.rerender({ live: 52 });
    expect(hook.result.current.displayedNow()).toBe(80);
    hook.rerender({ live: 68 });
    expect(hook.result.current.displayedNow()).toBe(80);
    hook.rerender({ live: 79 });
    expect(hook.result.current.displayedNow()).toBe(79);
    expect(hook.result.current.isHoldingNow()).toBe(false);
    act(() => { hook.result.current.begin(79); hook.result.current.release(85); });
    act(() => dispatch.mock.calls[1][1](true));
    hook.rerender({ live: 60 });
    act(() => vi.advanceTimersByTime(1000));
    expect(hook.result.current.displayedNow()).toBe(60);
    expect(hook.result.current.isHoldingNow()).toBe(false);
  });
  it('reads ref-backed hold, drag and displayed values in the same tick and syncs explicit release and cancel live', () => {
    vi.useFakeTimers();
    const context: RenderContext = { mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay, field: () => undefined, local: () => undefined, run: vi.fn(), store: createSelectionStore(), previous: new Map() };
    const dispatch = vi.fn();
    const hook = renderHook(({ live }) => useContinuousCommit({ site: 'refs', config: { ...base, policy: 'release' }, live, execute: (value, _use, _values, done) => dispatch(value, done) }), { initialProps: { live: 40 }, wrapper: ({ children }) => <RenderCtx.Provider value={context}>{children}</RenderCtx.Provider> });
    act(() => {
      hook.result.current.begin(40);
      expect(hook.result.current.isDraggingNow()).toBe(true);
      hook.result.current.move(75);
      expect(hook.result.current.displayedNow()).toBe(75);
      hook.result.current.release(80, 52);
      expect(hook.result.current.isDraggingNow()).toBe(false);
      expect(hook.result.current.isHoldingNow()).toBe(true);
      expect(hook.result.current.displayedNow()).toBe(80);
    });
    expect(hook.result.current.state.lastLive).toBe(52);
    act(() => dispatch.mock.calls[0][1](false));
    expect(hook.result.current.displayedNow()).toBe(40);
    expect(hook.result.current.isHoldingNow()).toBe(false);
    act(() => { hook.result.current.begin(40); hook.result.current.move(60); hook.result.current.cancel(45); });
    expect(hook.result.current.state.lastLive).toBe(45);
  });
  it('paces calls and drains the latest queued value after completion', () => {
    const { hook, dispatch } = setup();
    act(() => hook.result.current.begin(40));
    act(() => hook.result.current.move(50));
    act(() => hook.result.current.move(60));
    act(() => hook.result.current.move(70));
    expect(dispatch).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(300));
    expect(dispatch).toHaveBeenCalledTimes(1);
    act(() => dispatch.mock.calls[0][1](true));
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch.mock.calls[1][0]).toBe(70);
  });
  it('cancels queued work and never sends a release', () => {
    const { hook, dispatch } = setup();
    act(() => hook.result.current.begin(40));
    act(() => hook.result.current.move(50));
    act(() => hook.result.current.move(60));
    act(() => vi.advanceTimersByTime(300));
    act(() => hook.result.current.cancel());
    act(() => dispatch.mock.calls[0][1](true));
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
  it('writes set-local without starting a call', () => {
    const { hook, dispatch } = setup({ ...base, hasAction: false, hasDragCall: false });
    act(() => hook.result.current.begin(40));
    act(() => hook.result.current.move(50));
    act(() => hook.result.current.release(60));
    expect(dispatch).not.toHaveBeenCalled();
  });
  it('awaits both primary and drag-event service calls before draining queued work', () => {
    vi.useFakeTimers();
    const primaryDone: ((ok: boolean) => void)[] = [], dragDone: ((ok: boolean) => void)[] = [];
    const primaryCalls: number[] = [], dragCalls: number[] = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(),
      dispatch: (_action, value, _field, _values, onComplete) => { dragCalls.push(Number(value)); dragDone.push(onComplete!); },
      store: createSelectionStore(), previous: new Map(),
    };
    const dragAction = { type: 'call-service' as const, domain: 'script', service: 'ping' };
    const hook = renderHook(
      () => useContinuousCommit({
        site: 'dual', config: { ...base, hasDragCall: true }, live: 40, slots: { onDragChange: dragAction },
        execute: (value, _use, _values, done) => { primaryCalls.push(value); primaryDone.push(done!); },
      }),
      { wrapper: ({ children }) => <RenderCtx.Provider value={context}>{children}</RenderCtx.Provider> },
    );
    act(() => hook.result.current.begin(40));
    act(() => hook.result.current.move(50));
    act(() => hook.result.current.move(70));
    act(() => vi.advanceTimersByTime(300));
    expect(primaryCalls).toEqual([50]);
    expect(dragCalls).toEqual([50]);
    act(() => primaryDone[0](true));
    expect(primaryCalls).toEqual([50]);
    act(() => dragDone[0](true));
    expect(primaryCalls).toEqual([50, 70]);
    expect(dragCalls).toEqual([50, 70]);
  });
  it('syncs idle shown value after live updates before a keyboard step burst', () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(), dispatch: vi.fn(),
      store: createSelectionStore(), previous: new Map(),
    };
    const hook = renderHook(
      ({ live }) => useContinuousCommit({ site: 'step', config: { ...base, policy: 'release' }, live, execute: (value, _u, _v, done) => { calls.push(value); done?.(true); } }),
      { initialProps: { live: 40 }, wrapper: ({ children }) => <RenderCtx.Provider value={context}>{children}</RenderCtx.Provider> },
    );
    hook.rerender({ live: 80 });
    act(() => hook.result.current.step(81));
    act(() => hook.result.current.step(80));
    act(() => vi.advanceTimersByTime(500));
    expect(calls).toEqual([]);
  });
  it('starts a bound slider drag from its displayed optimistic value so returning to the stale live value commits', () => {
    const dispatched: number[] = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(),
      dispatch: (_a, value, _f, _v, done) => { dispatched.push(Number(value)); done?.(true); },
      store: createSelectionStore(), previous: new Map(),
    };
    const node = {
      id: 'slider-1', title: 'Brightness', type: 'bound-control', layout: { span: 1 },
      props: { kind: 'slider', value: { type: 'literal', value: 20 }, range: { min: 0, max: 100, step: 5 }, unavailableText: 'Unavailable', commit: 'release' },
      action: { type: 'call-service', domain: 'light', service: 'turn_on' },
    };
    render(<RenderCtx.Provider value={context}><BoundControlNode node={node as never}/></RenderCtx.Provider>);
    const input = screen.getByRole('slider', { name: 'Brightness' }) as HTMLInputElement;
    fireEvent.pointerDown(input);
    fireEvent.change(input, { target: { value: '80' } });
    fireEvent.pointerUp(input, { target: { value: '80' } });
    expect(dispatched).toEqual([80]);
    expect(input.value).toBe('80');
    fireEvent.pointerDown(input);
    fireEvent.change(input, { target: { value: '20' } });
    fireEvent.pointerUp(input, { target: { value: '20' } });
    expect(dispatched).toEqual([80, 20]);
  });
  it('does not dispatch on a no-movement click when a bound slider starts on an off-grid live value', () => {
    const dispatched: number[] = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(),
      dispatch: (_a, value, _f, _v, done) => { dispatched.push(Number(value)); done?.(true); },
      store: createSelectionStore(), previous: new Map(),
    };
    const node = {
      id: 'slider-off-grid', title: 'Brightness', type: 'bound-control', layout: { span: 1 },
      props: { kind: 'slider', value: { type: 'literal', value: 53 }, range: { min: 0, max: 100, step: 5 }, unavailableText: 'Unavailable', commit: 'release' },
      action: { type: 'call-service', domain: 'light', service: 'turn_on' },
    };
    render(<RenderCtx.Provider value={context}><BoundControlNode node={node as never}/></RenderCtx.Provider>);
    const input = screen.getByRole('slider', { name: 'Brightness' }) as HTMLInputElement;
    // Real browsers snap off-grid range inputs (53 -> "55"); a click without movement must not commit.
    fireEvent.pointerDown(input);
    fireEvent.pointerUp(input, { target: { value: '55' } });
    expect(dispatched).toEqual([]);
    // Keyboard stepping from an off-grid live value snaps to the step grid like UKValueSliderRow (53 + 5 -> 60).
    vi.useFakeTimers();
    try {
      fireEvent.keyDown(input, { key: 'ArrowUp' });
      expect(screen.getByText('60%')).toBeTruthy();
      act(() => { vi.advanceTimersByTime(400); });
      expect(dispatched).toEqual([60]);
    } finally {
      vi.useRealTimers();
    }
    // Moving the slider afterwards still dispatches the moved value.
    fireEvent.pointerDown(input);
    fireEvent.change(input, { target: { value: '65' } });
    fireEvent.pointerUp(input);
    expect(dispatched).toEqual([60, 65]);
  });
  it('preserves repeat-cell scope across continuous primary and release dispatches', () => {
    const scopes: Array<{ item?: unknown; index?: number } | undefined> = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(),
      dispatch: (_a, _v, scope, _cv, done) => { scopes.push(scope); done?.(true); },
      records: {
        sources: [{ id: 'items', kind: 'model', model: 'pipeline@1', inputs: { steps: [] } } as never],
        use: () => ({ state: 'ready', records: [{ entity_id: 'light.demo_a' }] }),
      },
      store: createSelectionStore(), previous: new Map(),
    };
    const repeat = {
      id: 'rep-1', title: 'Lights', type: 'repeat', layout: { span: 1 },
      props: { providerId: 'items', axis: 'vertical', emptyText: 'Empty', loadingText: 'Loading', unavailableText: 'Unavailable', staleText: 'Stale' },
      children: [{
        id: 'slider-item', title: 'Brightness', type: 'bound-control', layout: { span: 1 },
        props: {
          kind: 'slider', value: { type: 'literal', value: 20 }, range: { min: 0, max: 100, step: 5 },
          unavailableText: 'Unavailable', commit: 'release',
        },
        action: { type: 'call-service', domain: 'light', service: 'turn_on' },
        onRelease: { type: 'call-service', domain: 'light', service: 'turn_on' },
      }],
    };
    render(<RenderCtx.Provider value={context}><RepeatNode node={repeat as never}/></RenderCtx.Provider>);
    const input = screen.getByRole('slider', { name: 'Brightness' });
    expect(screen.getByText('20%')).toBeTruthy();
    fireEvent.pointerDown(input);
    fireEvent.change(input, { target: { value: '60' } });
    expect(screen.getByText('60%')).toBeTruthy();
    fireEvent.pointerUp(input, { target: { value: '60' } });
    expect(scopes).toEqual([
      { item: { entity_id: 'light.demo_a' }, index: 0 },
      { item: { entity_id: 'light.demo_a' }, index: 0 },
    ]);
  });
  it('dispatches zeroAction through the preview adapter even when no primary action is authored', () => {
    const sent: Array<{ value: number; use: 'action' | 'zero' }> = [];
    const context: RenderContext = {
      mode: 'use', env: createEnvironment({ dataSources: [] }, {}, emptyOverlay), house: {}, overlay: emptyOverlay,
      field: () => undefined, local: () => undefined, run: vi.fn(), dispatch: vi.fn(),
      store: createSelectionStore(), previous: new Map(),
    };
    const hook = renderHook(
      () => useContinuousCommit({
        site: 'zero-only',
        config: { policy: 'release', min: 0, max: 100, step: 1, hasAction: false, hasDragCall: false, hasZeroAction: true },
        live: 50,
        execute: (value, use, _v, done) => { sent.push({ value, use }); done?.(true); },
      }),
      { wrapper: ({ children }) => <RenderCtx.Provider value={context}>{children}</RenderCtx.Provider> },
    );
    act(() => hook.result.current.begin(50));
    act(() => hook.result.current.move(0));
    act(() => hook.result.current.release(0));
    expect(sent).toEqual([{ value: 0, use: 'zero' }]);
  });
});
