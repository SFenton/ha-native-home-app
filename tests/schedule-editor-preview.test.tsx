// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import { scheduleDocument, scheduleFields, scheduleProps } from './support/schedule-editor';
import { ScheduleEditorNode } from '../src/preview2/nodes/schedule-editor';
import { RenderCtx } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';
import type { Json } from '../src/shared/types';

afterEach(cleanup);
const mount = (over: Partial<React.ComponentProps<typeof Preview2>> = {}) => {
  const props = scheduleProps(scheduleFields());
  const document = scheduleDocument(props);
  return render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: document.pages[0].id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} overlay={emptyOverlay} onOverlayChange={vi.fn()} {...over}/>);
};
const change = (name: string, value: string) => fireEvent.change(screen.getByRole(name === 'Mode' ? 'combobox' : 'textbox', { name }), { target: { value } });

describe('schedule editor preview', () => {
  it('awaits JSON save, converges the source baseline and uses the same lifecycle for delete', async () => {
    const props = { ...scheduleProps(), storage: 'json' as const, timeMode: 'point' as const, json: { value: { type: 'source' as const, sourceId: 'schedule', path: ['attributes', 'value'] }, saveAction: { type: 'call-service' as const, domain: 'input_text', service: 'set_value', data: { type: 'object' as const, fields: { value: { type: 'control' as const } } } } }, defaults: { label: 'Entry', days: ['monday' as const], time: '07:00' } };
    let source: Json = { version: 1, entries: [] };
    const dispatch = vi.fn(), store = createSelectionStore();
    const context = () => ({ mode: 'use', env: { read: () => ({ status: 'value', value: source }) }, house: { states: new Map() }, overlay: emptyOverlay, field: () => undefined, local: () => undefined, run: vi.fn(), dispatch, store, previous: new Map() } as never);
    const node = { id: 'schedule', title: 'Schedule', type: 'schedule-editor' as const, layout: {}, props };
    const view = render(<RenderCtx.Provider value={context()}><ScheduleEditorNode node={node}/></RenderCtx.Provider>);
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    fireEvent.click(screen.getByTestId('schedule-editor.save'));
    expect(screen.getByText('Saving…')).toBeTruthy();
    const first = dispatch.mock.calls[0];
    expect(first[0]).toEqual(props.json.saveAction);
    await act(async () => { first[4](true); });
    expect(screen.getByText('Saving…')).toBeTruthy();
    source = first[1] as Json;
    view.rerender(<RenderCtx.Provider value={context()}><ScheduleEditorNode node={node}/></RenderCtx.Provider>);
    expect(screen.queryByText('Saving…')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Entry' }));
    fireEvent.click(screen.getByTestId('schedule-editor.delete'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch.mock.calls[1][1]).toMatchObject({ version: 1, entries: [] });
  });
  it('groups JSON point entries by weekday and opens an explicit Copy to Days picker', () => {
    const props = { ...scheduleProps(), storage: 'json' as const, timeMode: 'point' as const, grouping: 'weekday' as const, copyToDays: { label: 'Copy to Days', existing: 'keep' as const }, json: { value: { type: 'source' as const, sourceId: 'schedule-source', path: ['attributes', 'schedule'] }, saveAction: { type: 'call-service' as const, domain: 'input_text', service: 'set_value', data: { type: 'object' as const, fields: { value: { type: 'control' as const } } } } }, defaults: { label: 'Entry', days: ['monday' as const], time: '07:00' } };
    const document = scheduleDocument(props); document.dataSources.push({ id: 'schedule-source', kind: 'ha-entity', entityId: { type: 'literal', value: 'sensor.demo_schedule' } });
    const schedule = { version: 1, entries: [{ id: 'one', label: 'Morning', days: ['monday', 'tuesday'], time: '07:00' }, { id: 'two', label: 'Later', days: ['monday'], time: '09:00' }] };
    mount({ document, house: { states: new Map([['sensor.demo_schedule', { entityId: 'sensor.demo_schedule', name: 'Schedule', state: 'on', attributes: { schedule } }]]) } });
    expect(screen.getByRole('region', { name: 'monday' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Morning' })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Copy monday to Days' }));
    expect(screen.getByRole('dialog', { name: 'Copy to Days' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'wednesday' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Later' })[0]);
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '07:00' } });
    expect(screen.getByText('This activity overlaps another scheduled activity.')).toBeTruthy();
  });
  it('uses centered shared pill buttons for adding and deleting activities', () => {
    mount();
    const add = screen.getByRole('button', { name: 'Add Scheduled Activity' });
    expect(add).toBe(screen.getByTestId('schedule-editor.add'));
    expect(add.getAttribute('type')).toBe('button');
    expect(add.classList.contains('sh-primary-button')).toBe(true);
    expect(add.classList.contains('sh-destructive')).toBe(false);
    expect(add.parentElement?.className).toBe('sh-pill-row');
    expect(add.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(add.querySelector('span')?.textContent).toBe('Add Scheduled Activity');
    fireEvent.click(add);
    expect(screen.queryByTestId('schedule-editor.delete')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    fireEvent.click(screen.getByTestId('schedule-editor.save'));
    fireEvent.click(screen.getByTestId('schedule-editor.rule'));
    const remove = screen.getByRole('button', { name: 'Delete Activity' });
    expect(remove).toBe(screen.getByTestId('schedule-editor.delete'));
    expect(remove.getAttribute('type')).toBe('button');
    expect(remove.classList.contains('sh-primary-button')).toBe(true);
    expect(remove.classList.contains('sh-destructive')).toBe(true);
    expect(remove.parentElement?.className).toBe('sh-pill-row');
    expect(remove.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(remove.querySelector('span')?.textContent).toBe('Delete Activity');
  });
  it('starts empty and adds, edits, toggles fields and deletes in memory', () => {
    mount();
    expect(screen.queryByTestId('schedule-editor.rule')).toBeNull();
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    change('Name', 'Evening');
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '19:00' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '20:00' } });
    expect(screen.queryByRole('combobox', { name: 'Speed' })).toBeNull();
    change('Mode', 'manual');
    expect(screen.getByRole('button', { name: 'High' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Enabled' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'High' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Enabled' }));
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Temperature' }), { key: 'ArrowUp' });
    expect(screen.getByRole('slider', { name: 'Temperature' }).getAttribute('aria-valuenow')).toBe('21');
    fireEvent.click(screen.getByTestId('schedule-editor.save'));
    expect(screen.getByRole('button', { name: 'Evening' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Evening' }));
    expect(screen.getByRole('slider', { name: 'Temperature' }).getAttribute('aria-valuenow')).toBe('21');
    fireEvent.click(screen.getByTestId('schedule-editor.delete'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('button', { name: 'Evening' })).toBeNull();
  });
  it('prevents conflicting rules and shows inline validation', () => {
    mount();
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    fireEvent.click(screen.getByTestId('schedule-editor.save'));
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    change('Name', '');
    expect((screen.getByTestId('schedule-editor.save') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Enter a name.')).toBeTruthy();
    change('Name', 'Conflict');
    expect(screen.getByText('This activity overlaps another scheduled activity.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '19:00' } });
    expect((screen.getByTestId('schedule-editor.save') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'monday' }));
    fireEvent.click(screen.getByRole('button', { name: 'tuesday' }));
    fireEvent.click(screen.getByRole('button', { name: 'wednesday' }));
    fireEvent.click(screen.getByRole('button', { name: 'thursday' }));
    fireEvent.click(screen.getByRole('button', { name: 'friday' }));
    expect(screen.getByText('Choose at least one day.')).toBeTruthy();
  });
  it('rejects identical start and end times without an overlap', () => {
    mount();
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    change('Name', 'Same time');
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '18:00' } });
    expect(screen.getByText('Start and end times must differ.')).toBeTruthy();
    expect((screen.getByTestId('schedule-editor.save') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '19:00' } });
    expect(screen.queryByText('Start and end times must differ.')).toBeNull();
    expect((screen.getByTestId('schedule-editor.save') as HTMLButtonElement).disabled).toBe(false);
  });
  it.each(['schedule', 'days'] as const)('seeds from top-level fixture %s data', field => {
    const days = { sunday: [{ from: '21:30', to: '24:00', data: { rule_id: 'fixture', label: 'Fixture', rule_days: 'sunday', start_time: '21:30', end_time: '08:00' } }], monday: [{ from: '00:00', to: '08:00', data: { rule_id: 'fixture', label: 'Fixture', rule_days: 'sunday', start_time: '21:30', end_time: '08:00' } }], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [] };
    const value = field === 'schedule' ? { id: 'thermostat', name: 'Thermostat', icon: 'mdi:thermometer', ...days } : days;
    mount({ house: { states: new Map([['schedule.demo_thermostat', { entityId: 'schedule.demo_thermostat', name: 'Thermostat', state: 'off', attributes: { [field]: value } }]]) } });
    expect(screen.getByRole('button', { name: 'Fixture' }).textContent).toContain('Sun · 9:30 PM–8:00 AM');
  });
  it('uses top-level weekday fields for live list and update with preserved metadata', async () => {
    const schedule = { id: 'thermostat', name: 'Thermostat', icon: 'mdi:thermometer', sunday: [], monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [] };
    const scheduleRequest = vi.fn(async (message: { type: string }) => message.type === 'schedule/list' ? [schedule] : undefined);
    mount({ scheduleRequest });
    await act(async () => { await Promise.resolve(); });
    expect(scheduleRequest).toHaveBeenCalledWith({ type: 'schedule/list' });
    expect(screen.getByText('No scheduled activities')).toBeTruthy();
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    await act(async () => { fireEvent.click(screen.getByTestId('schedule-editor.save')); });
    expect(scheduleRequest).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'schedule/update', schedule_id: 'thermostat', name: 'Thermostat', icon: 'mdi:thermometer', sunday: [], saturday: [], monday: [expect.objectContaining({ data: expect.objectContaining({ label: 'Activity' }) })] }));
    expect(scheduleRequest.mock.calls[1][0]).not.toHaveProperty('days');
  });
  it('uses fixture activities and marks only a matching on entity active', () => {
    mount({ house: { states: new Map([['schedule.demo_thermostat', { entityId: 'schedule.demo_thermostat', name: 'Thermostat', state: 'on', attributes: { rule_id: 'fixture', activities: [{ id: 'fixture', label: 'Fixture', days: ['sunday'], start: '21:30', end: '08:00' }] } }]]) } });
    expect(screen.getByRole('button', { name: 'Fixture' }).textContent).toContain('Sun · 9:30 PM–8:00 AM');
    expect(screen.getByRole('button', { name: 'Fixture' }).textContent).toContain('Active now');
  });
  it.each(['days', 'rule_days'] as const)('seeds fixture activity %s as a comma-separated string', field => {
    mount({ house: { states: new Map([['schedule.demo_thermostat', { entityId: 'schedule.demo_thermostat', name: 'Thermostat', state: 'off', attributes: { activities: [{ id: 'fixture', label: 'Fixture', [field]: ' saturday, sunday ', start: '21:30', end: '08:00' }] } }]]) } });
    expect(screen.getByRole('button', { name: 'Fixture' }).textContent).toContain('Weekends · 9:30 PM–8:00 AM');
  });
});
