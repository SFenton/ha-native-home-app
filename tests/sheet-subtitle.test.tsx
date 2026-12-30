// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom, projectSource } from '../src/preview2/projections';
import type { House } from '../src/preview2/projections';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { modelReadFields } from '../src/shared/composition/model-reads';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { SHEET_SUBTITLE_CAPABILITY } from '../src/shared/composition/sheet-subtitle';

afterEach(cleanup);

const sourceId = 'room-bedroom-1-humidifier-unit1-source';
const source = {
  id: sourceId,
  kind: 'model',
  model: 'humidifier@1',
  inputs: {
    id: 'bedroom-1-unit1', title: 'Bedroom 1 Humidifier',
    powerEntityId: 'switch.demo_power_1', modeEntityId: 'select.demo_mode_1',
    mistLevelEntityId: 'number.demo_level_1', targetHumidityEntityId: 'number.demo_humidity_1',
    currentHumidityEntityId: 'sensor.demo_humidity_1', currentTemperatureEntityId: 'sensor.demo_temperature_1',
    tankRemovedEntityId: 'binary_sensor.demo_binary_sensor_7', waterLowEntityId: 'binary_sensor.demo_binary_sensor_8',
    humidifyingEntityId: 'binary_sensor.demo_binary_sensor_6', warmLevelEntityId: 'number.demo_level_2',
    timerMinutesEntityId: 'number.demo_timer_1', timerRemainingEntityId: 'sensor.demo_timer_1',
    displayEntityId: 'switch.demo_switch_1', scheduleEnabledEntityId: 'input_boolean.demo_bedroom_1_schedule_1',
    scheduleEntityId: 'schedule.demo_bedroom_1_1', scheduleId: 'demo_bedroom_1_humidifier',
    vacationModeEntityId: 'input_boolean.demo_mode_3',
    setLevelScriptService: 'demo_bedroom_1_humidifier_set_level',
    applyProfileScriptService: 'demo_bedroom_1_humidifier_apply_profile',
  },
} as CompositionDocument['dataSources'][number];

type TextRead = Extract<NonNullable<CompositionDocument['modals'][number]['presentation']['subtitle']>, { type: 'read' }>;
const statusRead: TextRead = {
  type: 'read',
  from: { type: 'source', sourceId, path: ['stateText'] },
  as: 'string', missing: 'unavailable', fallback: 'Unavailable',
};

function document(): CompositionDocument {
  const value = JSON.parse(readFileSync('tests/fixtures/composition-first-slice.json', 'utf8')).document as CompositionDocument;
  value.dataSources.push(structuredClone(source));
  value.modals[0].presentation.subtitle = structuredClone(statusRead);
  return value;
}

function addDetailLevel(value: CompositionDocument) {
  const modal = value.modals[0];
  const { presentation: _presentation, ...levelSurface } = modal;
  void _presentation;
  const id = 'humidifier-detail';
  value.levels = [{ ...levelSurface, layout: { ...levelSurface.layout, ground: 'host' }, id,
    title: 'Detail', components: [] }];
  const link = modal.components.find(node => node.id === 'node-palette-local');
  if (link?.type !== 'navigation-tile') throw new Error('Expected a sheet navigation tile');
  link.action = { type: 'push', pageId: id, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' };
  return { kind: 'level', id, sheetId: modal.id } as const;
}

function issues(value: CompositionDocument) {
  try { compileCompositionDocument(value); return []; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues;
  }
}

function humidifierHouse({
  power = 'on', humidity = '44.4', tank = 'off', water = 'off', humidifying = 'on',
}: { power?: string; humidity?: string; tank?: string; water?: string; humidifying?: string } = {}): House {
  return houseFrom({ states: [
    { entityId: 'switch.demo_power_1', name: 'Power', state: power },
    { entityId: 'select.demo_mode_1', name: 'Mode', state: 'Target Humidity' },
    { entityId: 'number.demo_level_1', name: 'Mist', state: '5' },
    { entityId: 'number.demo_humidity_1', name: 'Target', state: '50' },
    { entityId: 'sensor.demo_humidity_1', name: 'Humidity', state: humidity },
    { entityId: 'sensor.demo_temperature_1', name: 'Temperature', state: '70' },
    { entityId: 'binary_sensor.demo_binary_sensor_7', name: 'Tank removed', state: tank },
    { entityId: 'binary_sensor.demo_binary_sensor_8', name: 'Water low', state: water },
    { entityId: 'binary_sensor.demo_binary_sensor_6', name: 'Humidifying', state: humidifying },
    { entityId: 'number.demo_level_2', name: 'Warm', state: '0' },
    { entityId: 'number.demo_timer_1', name: 'Timer', state: '0' },
    { entityId: 'sensor.demo_timer_1', name: 'Timer remaining', state: '0' },
    { entityId: 'switch.demo_switch_1', name: 'Display', state: 'on' },
  ] });
}

describe('authored sheet navigation subtitle', () => {
  it('uses the existing direct room-device text projection and negotiates only while present', () => {
    const value = document();
    const compiled = compileCompositionDocument(value);
    expect(compiled.capabilities).toContain(SHEET_SUBTITLE_CAPABILITY);
    expect(compiled.capabilities).toContain('sh.humidifier@1');
    expect(compiled.expanded.modals[0].presentation.subtitle).toEqual(statusRead);
    expect(modelReadFields(source)).toMatchObject({ stateText: 'string', phase: 'string' });

    delete value.modals[0].presentation.subtitle;
    const removed = compileCompositionDocument(value);
    expect(removed.capabilities).not.toContain(SHEET_SUBTITLE_CAPABILITY);
    expect(removed.expanded.modals[0].presentation.subtitle).toBeUndefined();
  });

  it('accepts literal and expression text but refuses the wrong source and type', () => {
    const value = document();
    value.modals[0].presentation.subtitle = { type: 'literal', value: '' };
    expect(issues(value)).toEqual([]);
    value.modals[0].presentation.subtitle = { type: 'expr', value: { type: 'literal', value: 'Ready' }, fallback: 'Unavailable' } as never;
    expect(issues(value)).toEqual([]);

    const missing = document();
    if (missing.modals[0].presentation.subtitle?.type !== 'read') throw new Error('Expected read');
    missing.modals[0].presentation.subtitle.from.sourceId = 'missing-source';
    expect(issues(missing)).toContainEqual({
      code: 'invalid_reference', pointer: '/document/modals/0/presentation/subtitle/from/sourceId',
    });
    const wrongType = document();
    if (wrongType.modals[0].presentation.subtitle?.type !== 'read') throw new Error('Expected read');
    (wrongType.modals[0].presentation.subtitle as unknown as { as: string }).as = 'number';
    expect(issues(wrongType)).toContainEqual({
      code: 'binding_type', pointer: '/document/modals/0/presentation/subtitle/as',
    });
  });

  it('projects Humidifier status in native precedence with rounded or unavailable humidity', () => {
    const stateText = (house: House) => projectSource(source, house, emptyOverlay, () => undefined).fields.stateText;
    expect(stateText(humidifierHouse({ power: 'unavailable', tank: 'on', water: 'on' }))).toBe('Unavailable');
    expect(stateText(humidifierHouse({ power: 'off', tank: 'on', water: 'on' }))).toBe('Off');
    expect(stateText(humidifierHouse({ tank: 'on', water: 'on' }))).toBe('Tank Removed');
    expect(stateText(humidifierHouse({ water: 'on' }))).toBe('Water Low');
    expect(stateText(humidifierHouse({ humidity: '44.4' }))).toBe('Humidifying • 44%');
    expect(stateText(humidifierHouse({ humidity: 'unavailable' }))).toBe('Humidifying • Unavailable');
    expect(stateText(humidifierHouse({ humidifying: 'off', humidity: 'unavailable' }))).toBe('On • Unavailable');
  });

  it('draws one root subtitle without remounting, holds same-binding loading, clears replacement and never inherits on push', () => {
    let value = document();
    const modalID = value.modals[0].id;
    const preview = (next: CompositionDocument, house: House, surface: { kind: 'modal'; id: string } | { kind: 'level'; id: string; sheetId: string }) =>
      <Preview2 document={next} mode="edit" surface={surface} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
        window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>;
    const view = render(preview(value, humidifierHouse(), { kind: 'modal', id: modalID }));
    const sheet = view.container.querySelector('.sh-sheet');
    expect(view.container.querySelectorAll('.sh-sheet-title')).toHaveLength(1);
    expect(view.container.querySelector('.sh-sheet-subtitle')?.textContent).toBe('Humidifying • 44%');

    view.rerender(preview(value, {}, { kind: 'modal', id: modalID }));
    expect(view.container.querySelector('.sh-sheet-subtitle')?.textContent).toBe('Humidifying • 44%');

    const replacement = structuredClone(value);
    const second = structuredClone(source);
    second.id = 'replacement-humidifier';
    if (second.kind !== 'model' || second.model !== 'humidifier@1') throw new Error('Expected humidifier');
    second.inputs.powerEntityId = 'switch.demo_replacement';
    replacement.dataSources.push(second);
    if (replacement.modals[0].presentation.subtitle?.type !== 'read') throw new Error('Expected read');
    replacement.modals[0].presentation.subtitle.from.sourceId = second.id;
    view.rerender(preview(replacement, {}, { kind: 'modal', id: modalID }));
    expect(view.container.querySelector('.sh-sheet-subtitle')).toBeNull();
    expect(view.container.querySelector('.sh-sheet')).toBe(sheet);

    value = replacement;
    const detail = addDetailLevel(value);
    view.rerender(preview(value, humidifierHouse(), detail));
    expect(view.container.querySelector('.sh-sheet-subtitle')).toBeNull();
    view.rerender(preview(value, humidifierHouse(), { kind: 'modal', id: modalID }));
    const returnedRoot = view.container.querySelector('.sh-sheet');

    const removed = structuredClone(value);
    delete removed.modals[0].presentation.subtitle;
    view.rerender(preview(removed, humidifierHouse(), { kind: 'modal', id: modalID }));
    expect(view.container.querySelector('.sh-sheet-subtitle')).toBeNull();
    expect(view.container.querySelector('.sh-sheet')).toBe(returnedRoot);
  });

  it('resolves the current answer on Back without retaining unseen answers from pushed levels', () => {
    const value = document();
    const modal = value.modals[0];
    modal.presentation.subtitle = { ...statusRead, whenUnavailable: 'keep' };
    const root = { kind: 'modal', id: modal.id } as const;
    const detail = addDetailLevel(value);
    const page = { kind: 'page', id: value.pages[0].id } as const;
    const select = vi.fn();
    const showSurface = vi.fn();
    const preview = (house: House, surface: typeof root | typeof detail | typeof page = root) =>
      <Preview2 document={value} mode="edit" surface={surface} onSurfaceChange={showSurface} onSelect={select}
        window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>;
    const unavailable = humidifierHouse({ power: 'unavailable' });
    const off = humidifierHouse({ power: 'off' });
    const view = render(preview(humidifierHouse()));
    const sheet = view.container.querySelector('.sh-sheet');
    const subtitle = () => view.container.querySelector('.sh-sheet-subtitle')?.textContent;
    expect(subtitle()).toBe('Humidifying • 44%');
    view.rerender(preview(off, detail));
    expect(subtitle()).toBeUndefined();
    expect(view.container.querySelector('.sh-sheet')).toBe(sheet);
    fireEvent.click(view.getByRole('heading', { name: /^Detail$/ }));
    expect(select).toHaveBeenLastCalledWith(`level:${detail.id}`);
    fireEvent.click(view.getByRole('button', { name: /^Back$/ }));
    expect(showSurface).toHaveBeenLastCalledWith(root);
    expect(subtitle()).toBe('Off');
    view.rerender(preview(off));
    view.rerender(preview(humidifierHouse(), detail));
    view.rerender(preview(unavailable));
    expect(subtitle()).toBe('Off');
    view.rerender(preview(unavailable, page));
    expect(view.container.querySelector('.sh-sheet')).toBeNull();
    view.rerender(preview(unavailable));
    expect(subtitle()).toBe('Unavailable');
  });

  it('shows a pushed modal its own subtitle, not the one of the sheet it opens in', () => {
    const value = document();
    const host = value.modals[0];
    const target = { ...structuredClone(host), id: 'room-detail', title: 'Room', components: [] };
    target.presentation.subtitle = { type: 'literal', value: '70 - 72' };
    value.modals.push(target);
    const link = host.components.find(node => node.id === 'node-palette-local');
    if (link?.type !== 'navigation-tile') throw new Error('Expected a sheet navigation tile');
    link.action = { type: 'push', pageId: target.id, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' };
    const view = render(<Preview2 document={value} mode="use" surface={{ kind: 'modal', id: host.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={humidifierHouse()} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const subtitle = () => view.container.querySelector('.sh-sheet-subtitle')?.textContent;
    expect(subtitle()).toBe('Humidifying • 44%');
    fireEvent.click(view.getByRole('button', { name: new RegExp(link.title) }));
    expect(view.container.querySelector('.sh-sheet-title')?.textContent).toBe('Room');
    expect(subtitle()).toBe('70 - 72');
    fireEvent.click(view.getByRole('button', { name: /^Back$/ }));
    expect(subtitle()).toBe('Humidifying • 44%');
  });
});
