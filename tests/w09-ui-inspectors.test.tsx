// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClockInput, ColorPicker, TextSubmit } from '../src/preview2/controls/BoundInputs';
import type { LegacyBoundControlNode } from '../src/shared/composition/schema';
import { boundControlAllows } from '../src/shared/composition/bound-control';
import { scheduleUsesModes } from '../src/shared/composition/schedule-editor';
import ScheduleEditorFields from '../src/workspace2/editors/ScheduleEditorFields';
import BoundInputFields from '../src/workspace2/editors/BoundInputFields';
import { RowsProvider } from '../src/workspace2/rowsContext';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { editRowControls } from '../src/workspace2/flow-form/FieldPage';
import { useHoldRepeat } from '../src/preview2/controls/useHoldRepeat';
import { readFileSync } from 'node:fs';

afterEach(cleanup);
const color = (modes: ('rgb' | 'hs' | 'kelvin')[] = ['rgb', 'hs', 'kelvin']) => ({
  channels: modes.map(mode => ({ mode, value: mode === 'kelvin' ? { type: 'literal', value: 4000 } : { type: 'source', sourceId: 'light', path: ['attributes', 'color'] }, ...(mode === 'kelvin' ? { range: { min: 2000, max: 6500, step: 100 } } : {}), action: { type: 'call-service', domain: 'light', service: 'turn_on' } })),
  presets: [{ id: 'amber', label: 'Amber', mode: 'rgb', value: [255, 170, 60] }],
}) as NonNullable<LegacyBoundControlNode['props']['color']>;

describe('W09 controls and inspectors', () => {
  it('keeps the picker title, wrapping presets and channel in a full-width vertical order', () => {
    const css = readFileSync('src/preview2/controls/controls.css', 'utf8');
    expect(css).toContain('.sh-control[data-kind=color-picker]{flex-direction:column;align-items:stretch;gap:8px;width:100%');
    expect(css).toContain('.sh-color-swatches{display:flex;gap:6px;flex-wrap:wrap;width:100%');
    const config = color(['rgb', 'kelvin']);
    config.presets = ['Amber', 'Coral', 'Sky'].map((label, index) => ({ id: label.toLowerCase(), label, mode: 'rgb', value: [index, 100, 200] }));
    const view = render(<ColorPicker config={config} disabled={false} send={vi.fn()}/>);
    const rest = view.container.querySelector('.sh-color-rest')!;
    expect([...rest.children].map(child => child.className || child.getAttribute('aria-label'))).toEqual(['sh-color-swatches', 'sh-color-well', 'Kelvin gradient']);
    expect([...rest.querySelectorAll('.sh-color-swatches button')].map(button => button.textContent)).toEqual(['Amber', 'Coral', 'Sky']);
    expect((rest.querySelector('input[type=range]') as HTMLInputElement).value).toBe('4000');
  });
  it('shows neutral off values, no Kelvin-only well, wrapping presets and reactive values', () => {
    const send = vi.fn(), config = color(['kelvin']);
    const view = render(<ColorPicker config={config} disabled={false} send={send} values={{ kelvin: 2700 }}/>);
    expect(screen.queryByRole('button', { name: 'Color' })).toBeNull();
    expect((screen.getByRole('slider', { name: 'Kelvin gradient' }) as HTMLInputElement).value).toBe('2700');
    view.rerender(<ColorPicker config={config} disabled={false} send={send} values={{}}/>);
    expect((screen.getByRole('slider', { name: 'Kelvin gradient' }) as HTMLInputElement).value).toBe('4000');
    view.unmount();
    render(<ColorPicker config={color(['rgb'])} disabled={false} send={send}/>);
    expect((screen.getByRole('button', { name: 'Color' }) as HTMLElement).style.background).toBe('rgb(255, 255, 255)');
  });
  it('does not dispatch a tap after visibility cancellation', async () => {
    const fire = vi.fn();
    function Held() { const hold = useHoldRepeat({ initialDelayMs: 400, repeatIntervalMs: 200 }, fire, false); return <><button onClick={hold.start}>Start</button><button onClick={hold.release}>Release</button></>; }
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    render(<Held/>); fireEvent.click(screen.getByText('Start')); fireEvent(document, new Event('visibilitychange')); fireEvent.click(screen.getByText('Release'));
    await act(async () => { await Promise.resolve(); });
    expect(fire).not.toHaveBeenCalled(); hidden.mockRestore();
  });
  it('hides JSON-only time and overlap controls in HA schedule mode', () => {
    const document = { props: { storage: 'ha-schedule', labels: {}, defaults: { label: 'Entry', days: ['monday'] } } } as unknown as CompositionDocument;
    render(<RowsProvider value={{ document, onChange: vi.fn(), onError: vi.fn() }}><ScheduleEditorFields path={['props']}/></RowsProvider>);
    expect(screen.queryByRole('combobox', { name: 'Time mode' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Overlap' })).toBeNull();
  });
  it('keeps failed text, guards IME and settles bounded clocks', async () => {
    const send = vi.fn().mockResolvedValue(false);
    const view = render(<TextSubmit config={{ submitLabel: 'Send', maxLength: 100 }} disabled={false} send={send}/>);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Keep' } });
    fireEvent.compositionStart(screen.getByRole('textbox'));
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(send).not.toHaveBeenCalled();
    fireEvent.compositionEnd(screen.getByRole('textbox'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Keep');
    view.unmount();
    vi.useFakeTimers(); const clock = vi.fn();
    render(<ClockInput kind="time" min="09:00" max="08:00" disabled={false} send={clock}/>);
    expect((screen.getByLabelText('Time') as HTMLInputElement).disabled).toBe(true);
    vi.useRealTimers();
  });
  it('syncs idle text and never dispatches an unchanged out-of-range clock on blur', () => {
    const send = vi.fn(), props = { submitLabel: 'Send', maxLength: 100 };
    const view = render(<TextSubmit config={props} value="old" disabled={false} send={send}/>);
    view.rerender(<TextSubmit config={props} value="new" disabled={false} send={send}/>);
    fireEvent.focus(screen.getByRole('textbox'));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('new');
    view.unmount();
    const clock = vi.fn();
    render(<ClockInput kind="time" value="06:00" min="07:00" max="20:00" disabled={false} send={clock}/>);
    fireEvent.blur(screen.getByLabelText('Time'));
    expect(clock).not.toHaveBeenCalled();
  });
  it('supports wheel keyboard, numeric channels, Kelvin and swatches with settle', () => {
    vi.useFakeTimers(); const send = vi.fn();
    render(<ColorPicker config={color()} disabled={false} send={send} quietMs={250} values={{ hs: [35, 75] }}/>);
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
  it('edits color source/path/action and atomically removes HA fields when switching to JSON', async () => {
    const change = vi.fn();
    const colorDocument = { props: { kind: 'color-picker', unavailableText: 'Unavailable', color: color(['rgb']) } } as unknown as CompositionDocument;
    const view = render(<RowsProvider value={{ document: colorDocument, onChange: change, onError: vi.fn() }}><BoundInputFields path={['props']}/></RowsProvider>);
    fireEvent.change(screen.getByRole('textbox', { name: 'rgb source' }), { target: { value: 'lamp' } });
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ props: expect.objectContaining({ color: expect.objectContaining({ channels: [expect.objectContaining({ value: expect.objectContaining({ sourceId: 'lamp' }) })] }) }) }));
    fireEvent.change(screen.getByRole('textbox', { name: 'rgb service' }), { target: { value: 'light.turn_on' } });
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ props: expect.objectContaining({ color: expect.objectContaining({ channels: [expect.objectContaining({ action: expect.objectContaining({ domain: 'light', service: 'turn_on' }) })] }) }) }));
    view.unmount();
    const document = { props: { storage: 'ha-schedule', scheduleId: 'old', scheduleEntityId: 'schedule.demo', labels: {}, defaults: { label: 'Entry', days: ['monday'] } } } as unknown as CompositionDocument;
    render(<RowsProvider value={{ document, onChange: change, onError: vi.fn() }}><ScheduleEditorFields path={['props']}/></RowsProvider>);
    fireEvent.click(screen.getByRole('combobox', { name: 'Storage' }));
    const option = await screen.findByRole('option', { name: 'JSON' });
    await act(async () => { fireEvent.pointerDown(option); fireEvent.pointerUp(option); fireEvent.mouseDown(option); fireEvent.mouseUp(option); fireEvent.click(option); });
    const next = change.mock.lastCall?.[0] as { props: Record<string, unknown> };
    expect(next.props.storage).toBe('json');
    expect(next.props).not.toHaveProperty('scheduleId');
    expect(next.props).not.toHaveProperty('scheduleEntityId');
  });
  it('preserves row conditions while editing key, label and control', () => {
    const visibleWhen = { type: 'compare' as const, op: 'eq' as const, left: { type: 'item' as const, path: ['show'] }, right: { type: 'literal' as const, value: true } };
    const fields = editRowControls([{ key: 'old', label: 'Old', control: 'text', visibleWhen, enabledWhen: visibleWhen }], 'new:New:number');
    expect(fields[0]).toMatchObject({ key: 'new', label: 'New', control: 'number', visibleWhen, enabledWhen: visibleWhen });
  });
});
