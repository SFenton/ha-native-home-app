// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ColorPicker } from '../src/preview2/controls/BoundInputs';
import type { LegacyBoundControlNode } from '../src/shared/composition/schema';
import { boundControlAllows } from '../src/shared/composition/bound-control';
import { scheduleUsesModes } from '../src/shared/composition/schedule-editor';
import ScheduleEditorFields from '../src/workspace2/editors/ScheduleEditorFields';
import BoundInputFields from '../src/workspace2/editors/BoundInputFields';
import { RowsProvider } from '../src/workspace2/rowsContext';
import type { CompositionDocument } from '../src/shared/composition/schema';

afterEach(cleanup);
const color = (modes: ('rgb' | 'hs' | 'kelvin')[] = ['rgb', 'hs', 'kelvin']) => ({
  channels: modes.map(mode => ({ mode, value: mode === 'kelvin' ? { type: 'literal', value: 4000 } : { type: 'source', sourceId: 'light', path: ['attributes', 'color'] }, ...(mode === 'kelvin' ? { range: { min: 2000, max: 6500, step: 100 } } : {}), action: { type: 'call-service', domain: 'light', service: 'turn_on' } })),
  presets: [{ id: 'amber', label: 'Amber', mode: 'rgb', value: [255, 170, 60] }],
}) as NonNullable<LegacyBoundControlNode['props']['color']>;

describe('W09 controls and inspectors', () => {
  it('supports wheel keyboard, numeric channels, Kelvin and swatches with settle', () => {
    vi.useFakeTimers(); const send = vi.fn();
    render(<ColorPicker config={color()} disabled={false} send={send} quietMs={250}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Color' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Color mode' }), { target: { value: 'hs' } });
    const wheel = screen.getByRole('slider', { name: 'Hue and saturation' });
    fireEvent.keyDown(wheel, { key: 'ArrowRight', shiftKey: true });
    expect(send).toHaveBeenLastCalledWith('hs', [50, 75]);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Red' }), { target: { value: '200' } });
    vi.advanceTimersByTime(250);
    expect(send).toHaveBeenLastCalledWith('hs', expect.any(Array));
    fireEvent.change(screen.getByRole('combobox', { name: 'Color mode' }), { target: { value: 'kelvin' } });
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Kelvin track' }), { key: 'End' });
    vi.advanceTimersByTime(250);
    expect(send).toHaveBeenLastCalledWith('kelvin', 6500);
    fireEvent.click(screen.getByRole('button', { name: 'Amber' }));
    expect(send).toHaveBeenLastCalledWith('rgb', [255, 170, 60]);
    vi.useRealTimers();
  });
  it('offers only the matching bound inspector controls', () => {
    expect(boundControlAllows('button', 'props', 'holdRepeat')).toBe(true);
    expect(boundControlAllows('text-submit', 'props', 'input')).toBe(true);
    expect(boundControlAllows('time-picker', 'props', 'limits')).toBe(true);
    expect(boundControlAllows('date-picker', 'props', 'limits')).toBe(true);
    expect(boundControlAllows('slider', 'props', 'ticks')).toBe(true);
    expect(boundControlAllows('toggle', 'props', 'ticks')).toBe(false);
    expect(scheduleUsesModes({ labels: {}, storage: 'json' } as never)).toBe(true);
  });
  it('edits schedule and bound inspector fields without losing sibling values', () => {
    const change = vi.fn();
    const document = { props: { storage: 'json', grouping: 'weekday', labels: {}, defaults: { label: 'Entry', days: ['monday'] } } } as unknown as CompositionDocument;
    const view = render(<RowsProvider value={{ document, onChange: change, onError: vi.fn() }}><ScheduleEditorFields path={['props']}/></RowsProvider>);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Maximum entries' }), { target: { value: '12' } });
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ props: expect.objectContaining({ maxEntries: 12, grouping: 'weekday' }) }));
    fireEvent.click(screen.getByRole('switch', { name: 'Copy to days' }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ props: expect.objectContaining({ copyToDays: { label: 'Copy to Days', existing: 'keep' } }) }));
    view.unmount();
    const bound = { props: { kind: 'button', unavailableText: 'Unavailable' } } as unknown as CompositionDocument;
    render(<RowsProvider value={{ document: bound, onChange: change, onError: vi.fn() }}><BoundInputFields path={['props']}/></RowsProvider>);
    fireEvent.click(screen.getByRole('switch', { name: 'Hold repeat' }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ props: expect.objectContaining({ holdRepeat: { initialDelayMs: 400, repeatIntervalMs: 200 } }) }));
  });
});
