// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import { scheduleDocument, scheduleFields, scheduleProps } from './support/schedule-editor';

afterEach(cleanup);
const mount = (over: Partial<React.ComponentProps<typeof Preview2>> = {}) => {
  const props = scheduleProps(scheduleFields());
  const document = scheduleDocument(props);
  return render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: document.pages[0].id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} overlay={emptyOverlay} onOverlayChange={vi.fn()} {...over}/>);
};
const change = (name: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const pick = (name: string, optionLabel: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: optionLabel }));
};

describe('schedule editor preview', () => {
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
  it('seeds a mock row and adds, edits, toggles fields and deletes in memory', () => {
    mount();
    expect(screen.getByTestId('schedule-editor.rule').textContent).toContain('Weekdays · 9:00 AM–5:00 PM');
    fireEvent.click(screen.getByTestId('schedule-editor.add'));
    expect(screen.getByTestId('schedule-editor.times').children).toHaveLength(2);
    change('Name', 'Evening');
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '19:00' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '20:00' } });
    expect(screen.queryByRole('button', { name: 'Speed' })).toBeNull();
    const modeTrigger = screen.getByRole('button', { name: 'Mode' });
    expect(modeTrigger.classList.contains('sh-dv-pulldown')).toBe(true);
    expect(modeTrigger.closest('.se-row')?.classList.contains('se-row-pill')).toBe(true);
    expect(modeTrigger.getAttribute('aria-haspopup')).toBe('menu');
    pick('Mode', 'Manual');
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
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('Delete Evening?');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Activity' }));
    expect(screen.queryByRole('button', { name: 'Evening' })).toBeNull();
  });
  it('prevents conflicting rules and shows inline validation', () => {
    mount();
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
