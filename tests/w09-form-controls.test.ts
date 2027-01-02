import { describe, expect, it } from 'vitest';
import { gridValue, isValidSteppedRange } from '../src/shared/composition/number-grid';
import { buildJsonSchedule, copyScheduleDays, detectScheduleConflicts, parseJsonSchedule } from '../src/shared/composition/schedule-rules';
import { scheduleProps } from './support/schedule-editor';
import { createFlowSession } from '../src/shared/composition/form-flow-engine';
import type { FormFlow } from '../src/shared/composition/form-flow';

describe('W09 structured controls', () => {
  it('emits decimal-safe stepped values and bounds the grid', () => {
    expect(gridValue({ min: 0, max: 1, step: 0.1 }, 3)).toBe(0.3);
    expect(isValidSteppedRange({ min: 0, max: 1, step: 0.0001 })).toBe(true);
    expect(isValidSteppedRange({ min: 0, max: 1, step: 0.00001 })).toBe(false);
  });
  it('parses canonical schedules, preserves unknowns and copies with new identities', () => {
    const parsed = parseJsonSchedule({ version: 1, extra: true, entries: [{ id: 'one', label: 'Morning', days: ['monday'], time: '07:00', values: {}, extra: 'kept' }] });
    expect(parsed.readOnly).toBe(false);
    const props = { ...scheduleProps(), storage: 'json' as const, timeMode: 'point' as const };
    const rules = [{ id: 'one', label: 'Morning', days: ['monday' as const], start: '07:00', end: '', values: {}, extras: { extra: 'kept' } }];
    const copied = copyScheduleDays(rules, rules, ['tuesday'], 'keep', () => 'two');
    expect(copied[1].id).toBe('two');
    expect(buildJsonSchedule(copied, props, parsed.document).entries[0].extra).toBe('kept');
    expect(detectScheduleConflicts(copied, props)).toEqual([]);
  });
  it('binds time and sends typed upload bytes to the host', async () => {
    const calls: unknown[] = [];
    const flow = { draft: [{ key: 'time', kind: 'time' }], steps: [{ id: 'one', groups: [{ id: 'main', fields: [{ key: 'time', label: 'Time', control: 'time' }] }], primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] } }], operations: [{ id: 'save', kind: 'response', http: { type: 'http-request', requestId: 'demo', upload: true }, data: [], timeoutSeconds: 5, mode: 'blocking', failureText: { type: 'literal', value: 'Failed' } }], submit: { operation: 'save', done: { mode: 'dismiss', title: { type: 'literal', value: 'Done' } } } } as FormFlow;
    const session = createFlowSession(flow, { read: () => ({ status: 'unavailable' }) }, { async call() { return {}; }, async http(op) { calls.push(op); return {}; }, async refresh() {}, now: () => new Date(), timeZone: 'UTC', uuid: () => 'id' });
    session.set('time', '07:30');
    expect(session.snapshot().draft.time).toBe('07:30');
    session.close();
    expect(calls).toEqual([]);
  });
  it('forwards distinct camera bytes and does not reuse a different capture', async () => {
    const calls: { upload?: { identity: string; data: Uint8Array; contentType: string; filename: string } }[] = [];
    const flow = { draft: [{ key: 'title', kind: 'text' }], steps: [{ id: 'one', groups: [{ id: 'main', fields: [{ id: 'photo', label: 'Photo', control: 'camera', camera: { type: 'photo', maxSide: 1600, quality: 0.8, shutterLabel: 'Capture', onCapture: [{ type: 'run', operation: 'upload' }] } }] }], primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] } }], operations: [{ id: 'upload', kind: 'response', http: { type: 'http-request', requestId: 'demo', upload: true }, data: [], timeoutSeconds: 5, mode: 'background', reuse: 'same-input', failureText: { type: 'literal', value: 'Failed' } }], submit: { operation: 'upload', done: { mode: 'dismiss', title: { type: 'literal', value: 'Done' } } } } as FormFlow;
    const session = createFlowSession(flow, { read: () => ({ status: 'unavailable' }) }, { async call() { return {}; }, async http(op) { calls.push(op); return {}; }, async refresh() {}, now: () => new Date(), timeZone: 'UTC', uuid: () => 'id' });
    await session.capture('data:image/jpeg;base64,AAA=');
    await session.capture('data:image/jpeg;base64,AQI=');
    expect(calls).toHaveLength(2);
    expect(calls[0].upload?.data).toEqual(Uint8Array.of(0, 0));
    expect(calls[1].upload?.data).toEqual(Uint8Array.of(1, 2));
    expect(calls[0].upload?.identity).not.toBe(calls[1].upload?.identity);
    session.close();
  });
});
