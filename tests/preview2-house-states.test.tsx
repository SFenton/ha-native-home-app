// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request } from '../src/api';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CallService } from '../src/shared/composition/schema';
import { value } from '../src/preview2/evaluate';
import { useHouseStates } from '../src/preview2/useHouseStates';
import { applyCall, resolveCall } from '../src/preview2/projections';
import fixture from '../src/preview2/fixtures/home-domains.json';

vi.mock('../src/api', () => ({ request: vi.fn() }));
const document = compileCompositionDocument(structuredClone(fixture.document)).document;
const toggle = 'input_boolean.demo_entity_122';
const snapshot = (state: string) => ({
  mode: 'live', houseConfig: { schema: 2, hash: 'h', config: {} }, warnings: [],
  states: [{ entityId: toggle, state, name: 'Guest' }],
  currentUser: { id: 'user-1', name: 'Demo', isOwner: true, isAdmin: true },
});
const turnOn: CallService = { type: 'call-service', domain: 'input_boolean', service: 'turn_on', target: { entity_id: { type: 'literal', value: toggle } } };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(request).mockResolvedValue(snapshot('off')); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('useHouseStates', () => {
  it('exposes the snapshot zone on both houses, retains it across streams and removes it when absent', async () => {
    vi.mocked(request).mockResolvedValue({ ...snapshot('off'), timeZone: 'America/Los_Angeles' });
    const { result } = renderHook(() => useHouseStates(document));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.house.timeZone).toBe('America/Los_Angeles');
    expect(result.current.live.timeZone).toBe('America/Los_Angeles');
    expect(result.current.live.house.timeZone).toBe('America/Los_Angeles');
    act(() => result.current.live.applyStream([{ entityId: toggle, state: 'on', name: 'Guest' }]));
    expect(result.current.live.timeZone).toBe('America/Los_Angeles');
    vi.mocked(request).mockResolvedValue(snapshot('on'));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.house.timeZone).toBeUndefined());
    expect(result.current.live.timeZone).toBeUndefined();
  });
  it('reads /api/native-home once, exposes the house and viewer, and starts loading', async () => {
    const { result } = renderHook(() => useHouseStates(document));
    expect(result.current.status).toBe('loading');
    expect(result.current.environment.read('hc-guest-0', ['state']).status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(request).toHaveBeenCalledWith('/api/native-home', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result.current.environment.read('hc-guest-0', ['state'])).toEqual(value('off'));
    expect(result.current.environment.viewer?.userId).toBe('user-1');
  });

  it('simulates a call in the overlay only, keeps it across a poll, and resets', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = renderHook(() => useHouseStates(document, { refreshSeconds: 1 }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    let changed = false;
    act(() => { const call = resolveCall(turnOn, result.current.environment); const next = call && applyCall(result.current.house, result.current.overlay, call); changed = !!next && next !== result.current.overlay; if (next) result.current.setOverlay(next); });
    expect(changed).toBe(true);
    expect(result.current.environment.read('hc-guest-0', ['state'])).toEqual(value('on'));
    expect(result.current.house.states!.get(toggle)!.state).toBe('off');
    expect(vi.mocked(request).mock.calls.every(([path]) => path === '/api/native-home')).toBe(true);
    const reads = vi.mocked(request).mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(vi.mocked(request).mock.calls.length).toBeGreaterThan(reads);
    expect(result.current.environment.read('hc-guest-0', ['state'])).toEqual(value('on'));
    act(() => { const call = resolveCall(turnOn, result.current.environment); const next = call && applyCall(result.current.house, result.current.overlay, call); changed = !!next && next !== result.current.overlay; if (next) result.current.setOverlay(next); });
    expect(changed).toBe(false);
    act(() => result.current.resetOverlay());
    expect(result.current.environment.read('hc-guest-0', ['state'])).toEqual(value('off'));
  });

  it('holds set-local values, and keeps the last good house when a read fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = renderHook(() => useHouseStates(document, { refreshSeconds: 1 }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.setLocal('rooms-tab', { type: 'string', value: 'rooms' }));
    expect(result.current.overlay.local['rooms-tab']).toEqual({ type: 'string', value: 'rooms' });
    vi.mocked(request).mockRejectedValue(new Error('offline'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('offline');
    expect(result.current.environment.read('hc-guest-0', ['state'])).toEqual(value('off'));
  });

  it('does not read while disabled and stops when unmounted', async () => {
    const disabled = renderHook(() => useHouseStates(document, { enabled: false }));
    expect(request).not.toHaveBeenCalled();
    expect(disabled.result.current.status).toBe('loading');
    disabled.unmount();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const live = renderHook(() => useHouseStates(document, { refreshSeconds: 1 }));
    await waitFor(() => expect(live.result.current.status).toBe('ready'));
    live.unmount();
    const reads = vi.mocked(request).mock.calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(vi.mocked(request).mock.calls.length).toBe(reads);
  });

  it('refresh reads again at once', async () => {
    const { result } = renderHook(() => useHouseStates(document));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    vi.mocked(request).mockResolvedValue(snapshot('on'));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.environment.read('hc-guest-0', ['state'])).toEqual(value('on')));
  });
});
