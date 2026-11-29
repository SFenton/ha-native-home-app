// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { projectDevice } from '../src/preview2/device-state';
import { emptyOverlay, houseFrom, type House } from '../src/preview2/projections';
import type { HumidifierInfoField } from '../src/shared/composition/humidifier-info';
import type { CompositionDocument } from '../src/shared/composition/schema';
import type { NativeState } from '../src/shared/native-state';
import firstSlice from './fixtures/composition-first-slice.json';

type J = Record<string, any>;
const source = {
  id: 'humidifier-source', kind: 'model', model: 'humidifier@1',
  inputs: {
    id: 'humidifier-demo', title: 'Humidifier', applyProfileScriptService: 'demo_apply', setLevelScriptService: 'demo_set',
    scheduleId: 'demo_schedule', scheduleEntityId: 'schedule.demo', scheduleEnabledEntityId: 'input_boolean.demo_enabled',
    currentHumidityEntityId: 'sensor.demo_humidity', currentTemperatureEntityId: 'sensor.demo_temperature',
    displayEntityId: 'switch.demo_display', humidifyingEntityId: 'binary_sensor.demo_humidifying',
    mistLevelEntityId: 'number.demo_mist', modeEntityId: 'select.demo_mode', powerEntityId: 'switch.demo_power',
    tankRemovedEntityId: 'binary_sensor.demo_tank', targetHumidityEntityId: 'number.demo_target',
    timerMinutesEntityId: 'number.demo_timer_minutes', timerRemainingEntityId: 'sensor.demo_timer_remaining',
    vacationModeEntityId: 'input_boolean.demo_vacation', warmLevelEntityId: 'number.demo_warm',
    waterLowEntityId: 'binary_sensor.demo_water',
  },
};
const symbol = (name: string) => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const rows: { id: string; mount: 'hero' | 'info'; title: string; icon: string; info: HumidifierInfoField }[] = [
  { id: 'humidifier-bedroom-1-current-humidity', mount: 'hero', title: 'Humidity', icon: 'humidity', info: 'humidity' },
  { id: 'humidifier-bedroom-1-current-temperature', mount: 'hero', title: 'Temperature', icon: 'thermometer', info: 'temperature' },
  { id: 'humidifier-bedroom-1-info-output', mount: 'info', title: 'Output', icon: 'humidifier', info: 'output' },
  { id: 'humidifier-bedroom-1-info-water', mount: 'info', title: 'Water', icon: 'drop', info: 'water' },
  { id: 'humidifier-bedroom-1-info-tank', mount: 'info', title: 'Tank', icon: 'drop', info: 'tank' },
  { id: 'humidifier-bedroom-1-info-mode', mount: 'info', title: 'Mode', icon: 'fan', info: 'mode' },
  { id: 'humidifier-bedroom-1-info-display', mount: 'info', title: 'Display', icon: 'display', info: 'display' },
  { id: 'humidifier-bedroom-1-info-warm', mount: 'info', title: 'Warm', icon: 'flame', info: 'warm' },
  { id: 'humidifier-bedroom-1-info-humidity', mount: 'info', title: 'Humidity', icon: 'humidity', info: 'humidity' },
  { id: 'humidifier-bedroom-1-info-temperature', mount: 'info', title: 'Temperature', icon: 'thermometer', info: 'temperature' },
  { id: 'humidifier-bedroom-1-info-mist', mount: 'info', title: 'Mist', icon: 'humidifier', info: 'mist' },
  { id: 'humidifier-bedroom-1-info-timer', mount: 'info', title: 'Timer', icon: 'timer', info: 'timer' },
];
const labels = {
  loading: 'Loading', unavailable: 'Unavailable', failed: "Didn't Respond", on: 'On', off: 'Off', action: 'Apply', cancel: 'Cancel',
  footnote: '', sleep: 'Sleep', invalidTarget: 'Invalid target', highTarget: 'High target',
};
const legacy = (row: typeof rows[number]): J => ({
  id: row.id, title: row.title, type: 'room-device-control', layout: { span: 1 }, icon: symbol(row.icon),
  binding: { sourceId: source.id },
  props: { control: 'humidifier-info', family: 'water', options: [], info: row.info, labels: structuredClone(labels), faultFeedback: 'shared' },
});
const projected = (row: typeof rows[number]): J => ({
  id: row.id, title: row.title, type: 'status-pill', layout: { span: 1 }, icon: symbol(row.icon),
  binding: { projection: 'humidifier-info@1', sourceId: source.id, info: row.info },
  props: { labels: { loading: labels.loading, unavailable: labels.unavailable }, faultFeedback: 'shared' },
});
const documentWith = (nodes: J[]): CompositionDocument => {
  const document = structuredClone(firstSlice.document) as unknown as J;
  document.pages[0].components = nodes;
  document.dataSources = [...document.dataSources, structuredClone(source)];
  return document as CompositionDocument;
};
const entity = (entityId: string, state: string, extra: Partial<NativeState> = {}): NativeState =>
  ({ entityId, name: entityId, state, ...extra });
const fullHouse = (overrides: Record<string, Partial<NativeState> | null> = {}) => {
  const states = new Map<string, NativeState>([
    entity('switch.demo_power', 'off'), entity('binary_sensor.demo_humidifying', 'off'), entity('binary_sensor.demo_tank', 'off'),
    entity('binary_sensor.demo_water', 'off'), entity('select.demo_mode', 'Target Humidity'), entity('switch.demo_display', 'on'),
    entity('number.demo_warm', '7'), entity('sensor.demo_humidity', '42.5'), entity('sensor.demo_temperature', '21.5', { unit: '°C' }),
    entity('number.demo_mist', '3'), entity('sensor.demo_timer_remaining', '3601'),
  ].map(item => [item.entityId, item]));
  for (const [id, replacement] of Object.entries(overrides)) {
    if (replacement === null) states.delete(id);
    else states.set(id, { ...states.get(id), ...replacement, entityId: id, name: id } as NativeState);
  }
  return houseFrom({ states: [...states.values()] });
};
function mount(nodes: J[], house: House, mode: 'edit' | 'use' = 'use') {
  const calls: string[] = [];
  const document = documentWith(nodes);
  const view = render(<Preview2 document={document} mode={mode} surface={{ kind: 'page', id: document.pages[0].id }}
    onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false} house={house}
    overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={line => calls.push(line)}/>);
  return { ...view, calls };
}
function tuple(container: HTMLElement, row: typeof rows[number]) {
  const frame = container.querySelector<HTMLElement>(`[data-sel="node:${row.id}"]`)!;
  const pill = frame.querySelector<HTMLElement>('.sh-pill')!;
  const glyph = pill.querySelector<SVGElement>('[data-icon]')!;
  const tone = [...(glyph.parentElement?.classList ?? [])].find(value => value.startsWith('sh-tone-'))?.slice('sh-tone-'.length);
  return {
    mount: row.mount, id: row.id, title: pill.querySelector('strong')?.textContent,
    symbol: glyph.getAttribute('data-icon'), value: pill.querySelector('span')?.textContent, tone,
    label: pill.getAttribute('aria-label'), feedback: frame.querySelector('.sh-device-footnote')?.textContent ?? null,
  };
}
const tuples = (container: HTMLElement) => rows.map(row => tuple(container, row));

afterEach(cleanup);

describe('projected Humidifier Info Preview', () => {
  it.each([
    ['power off', fullHouse(), [
      '43%', '22°C', 'Off', 'OK', 'Installed', 'Auto Humidity', 'On', 'Level 7', '43%', '22°C', 'Saved 3', '1h 1m',
    ]],
    ['tank precedence', fullHouse({
      'switch.demo_power': { state: 'on' }, 'binary_sensor.demo_humidifying': { state: 'on' },
      'binary_sensor.demo_tank': { state: 'on' }, 'binary_sensor.demo_water': { state: 'on' },
    }), ['43%', '22°C', 'Tank Removed', 'Low', 'Removed', 'Auto Humidity', 'On', 'Level 7', '43%', '22°C', 'Level 3', '1h 1m']],
    ['required gaps', fullHouse({
      'sensor.demo_humidity': null, 'sensor.demo_temperature': { state: 'unknown' },
      'select.demo_mode': { state: 'Turbo' }, 'switch.demo_display': { state: 'unavailable' },
      'number.demo_warm': { state: 'warm' }, 'number.demo_mist': { state: 'many' }, 'sensor.demo_timer_remaining': null,
    }), ['Unavailable', 'Unavailable', 'Off', 'OK', 'Installed', 'Unavailable', 'Unavailable', 'Unavailable',
      'Unavailable', 'Unavailable', 'Unavailable', 'Unavailable']],
  ] as const)('matches the legacy 12-row renderer for %s and keeps the exact device-cell face', (_name, house, values) => {
    const old = mount(rows.map(legacy), house);
    const before = tuples(old.container);
    old.unmount();
    const next = mount(rows.map(projected), house);
    const after = tuples(next.container);
    expect(after).toEqual(before);
    expect(after.map(item => item.value)).toEqual(values);
    expect([...next.container.querySelectorAll('[data-sel^="node:"]')].some(node => node.querySelector('button'))).toBe(false);
    expect(next.calls).toEqual([]);
  });
  it('uses authored loading text for every projected field and stays inert in Edit and Use', () => {
    for (const mode of ['edit', 'use'] as const) {
      const view = mount(rows.map(projected), {}, mode);
      expect(tuples(view.container).map(item => item.value)).toEqual(Array(12).fill('Loading'));
      expect(tuples(view.container).map(item => item.tone)).toEqual(Array(12).fill('neutral'));
      expect(view.calls).toEqual([]);
      view.unmount();
    }
  });
  it('keeps the legacy inline fault message in non-shared mode and suppresses it only when shared', () => {
    const faultHouse = fullHouse({ 'binary_sensor.demo_water': { state: 'on' } });
    const inline = projected(rows[2]);
    delete inline.props.faultFeedback;
    inline.props.labels.tankFault = 'Reinsert tank';
    inline.props.labels.waterFault = 'Refill water';
    const legacyInline = legacy(rows[2]);
    delete legacyInline.props.faultFeedback;
    legacyInline.props.labels.tankFault = 'Reinsert tank';
    legacyInline.props.labels.waterFault = 'Refill water';

    const old = mount([legacyInline], faultHouse);
    const oldFeedback = old.container.querySelector<HTMLElement>('.sh-device-footnote')?.textContent;
    old.unmount();
    const next = mount([inline], faultHouse);
    expect(next.container.querySelector<HTMLElement>('.sh-device-footnote')?.textContent).toBe(oldFeedback);
    expect(oldFeedback).toBe('Refill water');
    next.unmount();

    const shared = mount([projected(rows[2])], faultHouse);
    expect(shared.container.querySelector('.sh-device-footnote')).toBeNull();
  });
  it('pins all ten provider fields across dead, missing and nonnumeric inputs', () => {
    const read = (states: ReadonlyMap<string, NativeState>, loaded = true) => {
      const projection = projectDevice(source as Extract<CompositionDocument['dataSources'][number], { kind: 'model' }>,
        new Map([[source.id, source]]) as never, id => id ? states.get(id) : undefined, loaded);
      return projection?.fields.info as Record<HumidifierInfoField, { text: string; tone: string } | null>;
    };
    const ready = new Map(fullHouse().states);
    expect(read(ready)?.timer?.text).toBe('1h 1m');

    const numeric: [HumidifierInfoField, string][] = [
      ['warm', 'number.demo_warm'], ['humidity', 'sensor.demo_humidity'], ['temperature', 'sensor.demo_temperature'],
      ['mist', 'number.demo_mist'], ['timer', 'sensor.demo_timer_remaining'],
    ];
    for (const [info, id] of numeric) {
      for (const state of ['unknown', 'unavailable', 'not-a-number']) {
        const states = new Map(ready);
        states.set(id, entity(id, state));
        expect(read(states)?.[info], `${info} ${state}`).toBeNull();
      }
      const states = new Map(ready);
      states.delete(id);
      expect(read(states)?.[info], `${info} missing`).toBeNull();
    }

    for (const [info, id] of [
      ['water', 'binary_sensor.demo_water'], ['tank', 'binary_sensor.demo_tank'], ['mode', 'select.demo_mode'],
      ['display', 'switch.demo_display'],
    ] as const) {
      for (const state of ['unknown', 'unavailable']) {
        const states = new Map(ready);
        states.set(id, entity(id, state));
        expect(read(states)?.[info], `${info} ${state}`).toBeNull();
      }
      const states = new Map(ready);
      states.delete(id);
      expect(read(states)?.[info], `${info} missing`).toBeNull();
    }

    for (const id of ['switch.demo_power', 'binary_sensor.demo_humidifying', 'binary_sensor.demo_tank', 'binary_sensor.demo_water']) {
      for (const state of ['unknown', 'unavailable']) {
        const states = new Map(ready);
        states.set(id, entity(id, state));
        expect(read(states)?.output, `output ${id} ${state}`).toBeNull();
      }
      const states = new Map(ready);
      states.delete(id);
      expect(read(states)?.output, `output ${id} missing`).toBeNull();
    }
  });
});
