// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CompositionFields from '../src/CompositionFields';
import { compositionEditorSchema, fieldVariants, nodeDefinition } from '../src/composition-editor';
import { compileCompositionDocument, legacyManifest } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { pendingCompositionCapabilities } from '../src/shared/composition/pending';
import {
  deviceControlKinds, deviceControlModel, deviceDomains, deviceModels, roomDeviceControlSchema, roomDeviceSourceSchema,
  type DeviceControlKind, type RoomDeviceControl,
} from '../src/shared/composition/room-devices';
import { createCompositionDocument, createCompositionPage, compositionSymbol } from '../src/shared/composition/workspace';
import { isClimateAwayInlineAlert, type CompositionDocument } from '../src/shared/composition/schema';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { projectDevice } from '../src/preview2/device-state';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import AddPicker, { type AddChoice } from '../src/workspace2/add/AddPicker';
import { endOf, insertMade } from '../src/workspace2/add/insert';
import { tileType } from '../src/workspace2/add/catalog';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { Project } from './support/workspace2-surfaces';

afterEach(cleanup);
const labels = {
  loading: 'Reading device', unavailable: 'Device offline', failed: 'No response', on: 'Enabled', off: 'Disabled',
  action: 'Adjust', cancel: 'Clear timer', footnote: 'Authored help', sleep: 'Sleeping',
  tankFault: 'Replace tank', waterFault: 'Refill water', invalidTarget: 'Choose a target', highTarget: 'Condensation risk',
};
function source(model: typeof deviceModels[number]) {
  const inputs: Record<string, unknown> = Object.fromEntries(Object.entries(deviceDomains[model]).map(([field, domain]) =>
    [field, `${domain}.synthetic_${field.toLowerCase()}`]));
  if (model === 'air-purifier@1') inputs.roomTitle = 'Synthetic Room';
  if (model === 'bathroom-fan@1') Object.assign(inputs, { id: 'synthetic-fan', roomTitle: 'Synthetic Room', scriptService: 'synthetic_fan_command' });
  if (model === 'grill@1') Object.assign(inputs, {
    title: 'Synthetic Grill', roomTitle: 'Synthetic Room',
    details: [{ title: 'Probe', entityId: 'sensor.demo_probe', icon: 'thermometer' }, { title: 'Warm', entityId: 'switch.demo_warm', icon: 'flame' }],
  });
  if (model === 'humidifier@1') Object.assign(inputs, {
    id: 'synthetic-humidifier', title: 'Synthetic Mist', scheduleId: 'synthetic_schedule',
    applyProfileScriptService: 'synthetic_apply_profile', setLevelScriptService: 'synthetic_set_level',
  });
  return roomDeviceSourceSchema.parse({ id: `source-${model.slice(0, -2)}`, kind: 'model', model, inputs });
}
function atom(kind: DeviceControlKind): RoomDeviceControl {
  const options = kind === 'purifier-mode' ? [{ value: 'Auto', label: 'Automatic' }, { value: 'Manual', label: 'Manual output' }]
    : kind === 'purifier-auto' ? [{ value: 'Quiet', label: 'Quiet output' }]
      : kind === 'purifier-speed' ? [{ value: '100', label: 'Fast' }, { value: '0', label: 'Stopped' }]
        : kind === 'fan-timer' ? [{ value: '10', label: 'Ten minutes', actionLabel: 'Stop after ten minutes' }]
          : kind === 'humidifier-mode' ? [{ value: 'Sleep', label: 'Quiet hours' }, { value: 'Manual', label: 'My output' }]
            : kind === 'humidifier-presets' ? [{ value: '8', label: 'Strong output' }]
              : kind === 'humidifier-warm' ? [{ value: '0', label: 'No heat' }, { value: '3', label: 'Warm' }] : [];
  return roomDeviceControlSchema.parse({
    id: `atom-${kind}`, title: `My ${kind}`, type: 'room-device-control', layout: { span: 1 }, icon: compositionSymbol('drop'),
    binding: { sourceId: `source-${deviceControlModel(kind).slice(0, -2)}` },
    props: { control: kind, family: 'water', ...(kind === 'humidifier-fault-notice' ? {} : { options }), labels,
      ...(kind === 'fan-timer' ? { initialMinutes: 10 } : {}),
      ...(kind === 'grill-detail' ? { detailEntityId: 'sensor.demo_probe' } : {}),
      ...(kind === 'humidifier-info' ? { info: 'humidity' } : {}),
      ...(kind === 'fan-room' ? { modalId: 'synthetic-fan-modal', fanRail: {
        order: ['power', 'lock'],
        powerIcon: compositionSymbol('power'), lockedIcon: compositionSymbol('lock.fill'), unlockedIcon: compositionSymbol('lock.open'),
        powerOn: 'Start fan', powerOff: 'Stop fan', lock: 'Hold fan', unlock: 'Release fan', locked: 'Held',
      } } : {}),
    },
  });
}
function document(kind: DeviceControlKind) {
  const document = createCompositionDocument('synthetic-device-document');
  document.dataSources = [source(deviceControlModel(kind))];
  document.pages[0].components = [atom(kind)];
  if (kind === 'fan-room') {
    const { navigation: _navigation, ...surface } = createCompositionPage('synthetic-fan-modal');
    document.modals = [{ ...surface, toolbar: { type: 'replace', groups: [] }, presentation: {
      type: 'sheet', width: 'form', height: { type: 'full' }, appearance: 'system', placement: 'canonical-sheet@1',
      grabber: 'canonical', navigation: 'local-stack@1', close: { type: 'close', visibility: 'root-only',
        placement: 'trailing', rail: 'automatic', guard: { type: 'none' } },
    } }];
  }
  return document;
}
const issues = (document: unknown) => {
  try { compileCompositionDocument(document); throw new Error('Expected rejection'); }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues;
  }
};

describe('Humidifier fault in an Inline Alert', () => {
  it('adds only after choosing an existing Humidifier and edits copy and model in the inspector', async () => {
    const start = document('fan-power');
    const one = source('humidifier@1');
    if (one.model !== 'humidifier@1') throw new Error('Expected Humidifier');
    const two = { ...one, id: 'source-second-humidifier', inputs: { ...one.inputs, title: 'Second Humidifier' } };
    const other = start.dataSources[0].id;
    const key = `page:${start.pages[0].id}` as const;
    const destination = endOf(start, key);
    if (!destination) throw new Error('Expected a page destination');
    const onChoose = vi.fn<(choice: AddChoice) => void>();
    const picker = (document: CompositionDocument) =>
      <AddPicker document={document} destination={destination} onChoose={onChoose} onClose={vi.fn()}/>;
    const view = render(picker(start));
    fireEvent.click(screen.getByText('Inline Alert'));
    expect(screen.getByText('Add a Humidifier model or a Climate model with Away status in Data first.')).toBeTruthy();
    expect(onChoose).not.toHaveBeenCalled();
    expect(() => tileType('inline-alert')?.make({ document: start, sourceId: other })).toThrow('Choose a Humidifier or Away Status source first.');
    const withModels = { ...start, dataSources: [...start.dataSources, one, two] };
    view.rerender(picker(withModels));
    const list = screen.getByRole('group', { name: 'Humidifier models' });
    expect(within(list).getAllByRole('button')).toHaveLength(2);
    fireEvent.click(within(list).getByRole('button', { name: /Second Humidifier/ }));
    const { made } = onChoose.mock.calls[0][0];
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(made.node).toMatchObject({ type: 'inline-alert', binding: { projection: 'humidifier-fault@1', sourceId: two.id } });
    expect(made.node).not.toHaveProperty('action');
    expect(made.sources).toEqual([]);
    const authored = insertMade(withModels, destination, made).document;
    view.unmount();

    const seen = vi.fn<(document: CompositionDocument) => void>();
    render(<Project.Live document={authored} seen={seen}>{ws => {
      const entry = ws.index && [...ws.index.entries.values()].find(candidate => candidate.node?.id === made.node.id);
      if (!entry) throw new Error('Expected the inserted alert in the inspector');
      return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
        onClose={vi.fn()} onOpenProject={vi.fn()} onError={vi.fn()}/>;
    }}</Project.Live>);
    expect(screen.getByRole('button', { name: 'Icon' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Water low' })).toHaveProperty('value', 'Refill the water tank.');
    expect(screen.queryByText('When tapped')).toBeNull();
    expect(screen.queryByText('Visible when')).toBeNull();
    const copy = screen.getByRole('textbox', { name: 'Tank removed' });
    fireEvent.change(copy, { target: { value: 'Seat the tank to continue.' } });
    fireEvent.blur(copy);
    fireEvent.click(screen.getByRole('button', { name: 'Humidifier' }));
    const models = await screen.findByRole('listbox', { name: 'Models' });
    expect(within(models).getAllByRole('option').map(option => option.textContent)).toEqual([
      `Synthetic Mist${one.id}`, `Second Humidifier${two.id}`,
    ]);
    expect(screen.queryByRole('searchbox', { name: 'Search entities' })).toBeNull();
    fireEvent.click(within(models).getByRole('option', { name: /Synthetic Mist/ }));
    expect(seen.mock.lastCall?.[0].pages[0].components[destination.index]).toMatchObject({
      id: made.node.id, binding: { sourceId: one.id }, props: { labels: { tankFault: 'Seat the tank to continue.' } },
    });

    const onlyAlert = document('humidifier-fault-notice');
    onlyAlert.pages[0].components = [made.node];
    onlyAlert.dataSources = [two];
    const compiled = compileCompositionDocument(onlyAlert);
    expect(compiled.capabilities).toContain('sh.inline-alert-humidifier-fault@1');
    expect(compiled.capabilities).not.toContain('sh.humidifier-fault-notice@1');
  });

  it('uses the passive legacy Preview face for loading, prioritized faults when off, and clear', () => {
    const legacy = document('humidifier-fault-notice');
    const model = legacy.dataSources[0];
    if (model.kind !== 'model' || model.model !== 'humidifier@1') throw new Error('Expected Humidifier');
    const entry = tileType('inline-alert');
    if (!entry) throw new Error('Expected Inline Alert');
    const notice = entry.make({ document: legacy, sourceId: model.id }).node;
    if (notice.type !== 'inline-alert' || isClimateAwayInlineAlert(notice)) throw new Error('Expected a Humidifier Inline Alert node');
    notice.props.labels = { tankFault: labels.tankFault, waterFault: labels.waterFault };
    const typed = { ...legacy, pages: [{ ...legacy.pages[0], components: [notice] }] };
    const house = (tank: string, water: string) => houseFrom({ states: [
      { entityId: model.inputs.powerEntityId, name: 'Power', state: 'off' },
      { entityId: model.inputs.tankRemovedEntityId, name: 'Tank', state: tank },
      { entityId: model.inputs.waterLowEntityId, name: 'Water', state: water },
    ] });
    const onOverlayChange = vi.fn();
    const preview = (authored: CompositionDocument, value: ReturnType<typeof houseFrom>) =>
      <Preview2 document={authored} mode="use" surface={{ kind: 'page', id: authored.pages[0].id }}
        onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
        house={value} overlay={emptyOverlay} onOverlayChange={onOverlayChange}/>;
    const view = render(preview(typed, {}));
    expect(screen.queryByRole('note')).toBeNull();
    view.rerender(preview(legacy, house('on', 'on')));
    const legacyFace = screen.getByRole('note').outerHTML;
    view.rerender(preview(typed, house('on', 'on')));
    expect(screen.getByRole('note').outerHTML).toBe(legacyFace);
    expect(screen.getByRole('note').textContent).toBe(labels.tankFault);
    expect(screen.queryByText(labels.waterFault)).toBeNull();
    fireEvent.click(screen.getByRole('note'));
    expect(onOverlayChange).not.toHaveBeenCalled();
    view.rerender(preview(typed, house('unknown', 'on')));
    expect(screen.getByRole('note').textContent).toBe(labels.waterFault);
    view.rerender(preview(typed, house('off', 'off')));
    expect(screen.queryByRole('note')).toBeNull();
  });
});

describe('Humidifier Info preview', () => {
  it('replaces loading with independent sensor values and authored unavailable text', () => {
    const authored = document('humidifier-info');
    const model = authored.dataSources[0];
    if (model.kind !== 'model' || model.model !== 'humidifier@1') throw new Error('Expected humidifier');
    const temperature = atom('humidifier-info');
    temperature.id = 'info-temperature';
    temperature.title = 'Temperature';
    temperature.props.info = 'temperature';
    authored.pages[0].components.push(temperature);
    const house = (state: string) => houseFrom({ states: [
      { entityId: model.inputs.powerEntityId, name: 'Power', state: 'unavailable' },
      { entityId: model.inputs.currentHumidityEntityId, name: 'Humidity', state: '44.4' },
      { entityId: model.inputs.currentTemperatureEntityId, name: 'Temperature', state, unit: '°F' },
    ] });
    const preview = (value: ReturnType<typeof houseFrom>) =>
      <Preview2 document={authored} mode="edit" surface={{ kind: 'page', id: authored.pages[0].id }}
        onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
        house={value} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>;
    const view = render(preview({}));
    const reading = (title: string) => within(screen.getByRole('group', { name: title }));
    expect(reading('Temperature').getByText(labels.loading)).toBeTruthy();
    view.rerender(preview(house('71.6')));
    expect(reading('Temperature').getByText('72°F')).toBeTruthy();
    expect(reading('My humidifier-info').getByText('44%')).toBeTruthy();
    view.rerender(preview(house('sensor warming up')));
    expect(reading('Temperature').getByText(labels.unavailable)).toBeTruthy();
    expect(reading('My humidifier-info').getByText('44%')).toBeTruthy();
  });

  it('projects fault precedence, saved mist and a rounded-up timer independently', () => {
    const model = source('humidifier@1');
    if (model.model !== 'humidifier@1') throw new Error('Expected humidifier');
    const input = model.inputs;
    const states = new Map([
      [input.powerEntityId, 'off'], [input.humidifyingEntityId, 'on'],
      [input.tankRemovedEntityId, 'on'], [input.waterLowEntityId, 'off'],
      [input.modeEntityId, 'unexpected mode'], [input.mistLevelEntityId, '6'],
      [input.timerRemainingEntityId, '3601'],
    ]);
    const shown = () => projectDevice(model, new Map([[model.id, model]]), entityId => {
      const state = entityId === undefined ? undefined : states.get(entityId);
      return entityId === undefined || state === undefined ? undefined : { entityId, name: entityId, state };
    }, true)?.fields.info;
    expect(shown()).toMatchObject({
      output: { text: 'Tank Removed', tone: 'danger' },
      water: { text: 'Low', tone: 'warning' },
      mode: null,
      mist: { text: 'Saved 6' },
      timer: { text: '1h 1m' },
    });
    states.delete(input.humidifyingEntityId);
    expect(shown()).toMatchObject({ output: null, tank: { text: 'Removed' }, mist: { text: 'Saved 6' } });
  });
});

describe('room-device contract', () => {
  it.each(deviceControlKinds)('compiles atomic %s with exact narrow closure and authored copy', kind => {
    const result = compileCompositionDocument(document(kind));
    const capabilities = [
      'sh.composition@1', 'sh.shell@1', 'sh.backdrop@1', 'sh.chrome@1', 'sh.page@1', 'sh.symbols@1',
      'sh.bindings@1', `sh.${deviceControlModel(kind)}`, ...(kind === 'humidifier-scheduling' ? ['sh.humidifier-scheduling@1'] : []),
      ...(kind === 'humidifier-fault-notice' ? ['sh.humidifier-fault-notice@1'] : []),
      ...(kind === 'fan-room' ? ['sh.actions.navigation@1', 'sh.sheet@1'] : []),
    ].sort();
    expect(legacyManifest(result.capabilities)).toEqual(capabilities);
    expect(result.document.pages[0].components[0]).toEqual(atom(kind));
  });

  it('negotiates one pending capability for a passive notice or an explicit humidifier suppressor', () => {
    const notice = document('humidifier-fault-notice');
    const noticeNode = notice.pages[0].components[0];
    if (noticeNode.type !== 'room-device-control') throw new Error('Expected notice');
    expect(noticeNode.props.options).toBeUndefined();
    expect(noticeNode.props.presentation).toBeUndefined();
    const compiledNotice = compileCompositionDocument(notice);
    expect(legacyManifest(compiledNotice.capabilities)).toEqual([
      'sh.backdrop@1', 'sh.bindings@1', 'sh.chrome@1', 'sh.composition@1', 'sh.humidifier-fault-notice@1',
      'sh.humidifier@1', 'sh.page@1', 'sh.shell@1', 'sh.symbols@1',
    ]);
    expect(compiledNotice.document.pages[0].components[0]).toEqual(noticeNode);

    const suppressor = document('humidifier-power'), power = suppressor.pages[0].components[0];
    if (power.type !== 'room-device-control') throw new Error('Expected power');
    power.props.faultFeedback = 'shared';
    delete power.props.labels.tankFault;
    delete power.props.labels.waterFault;
    expect(compileCompositionDocument(suppressor).capabilities).toContain('sh.humidifier-fault-notice@1');
    expect(pendingCompositionCapabilities).toContain('sh.humidifier-fault-notice@1');
  });

  it('rejects notice actions and control details, missing legacy copy, and suppression outside existing humidifier atoms', () => {
    const invalidNoticeFields = [
      ['props/options', []], ['props/presentation', { type: 'section-heading' }], ['props/info', 'humidity'],
      ['props/faultFeedback', 'shared'], ['action', { type: 'none' }],
    ] as const;
    for (const [field, value] of invalidNoticeFields) {
      const authored = document('humidifier-fault-notice'), node = authored.pages[0].components[0];
      const holder = field.startsWith('props/') ? (node as { props: Record<string, unknown> }).props : node as Record<string, unknown>;
      Reflect.set(holder, field.startsWith('props/') ? field.slice(6) : field, value);
      expect(issues(authored).length).toBeGreaterThan(0);
    }

    for (const kind of ['humidifier-fault-notice', 'humidifier-power'] as const) {
      const authored = document(kind), node = authored.pages[0].components[0];
      if (node.type !== 'room-device-control') throw new Error('Expected atom');
      delete node.props.labels.tankFault;
      expect(issues(authored)).toContainEqual({
        code: 'missing_required', pointer: '/document/pages/0/components/0/props/labels/tankFault',
      });
    }

    const noOptions = document('humidifier-power'), power = noOptions.pages[0].components[0];
    if (power.type !== 'room-device-control') throw new Error('Expected power');
    delete power.props.options;
    expect(issues(noOptions)).toContainEqual({ code: 'missing_required', pointer: '/document/pages/0/components/0/props/options' });

    const wrongKind = document('fan-power'), fan = wrongKind.pages[0].components[0];
    if (fan.type !== 'room-device-control') throw new Error('Expected fan');
    fan.props.faultFeedback = 'shared';
    expect(issues(wrongKind)).toContainEqual({
      code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/faultFeedback',
    });

    const wrongNoticeSource = document('humidifier-fault-notice');
    wrongNoticeSource.dataSources = [source('bathroom-fan@1')];
    const notice = wrongNoticeSource.pages[0].components[0];
    if (notice.type !== 'room-device-control') throw new Error('Expected notice');
    notice.binding.sourceId = wrongNoticeSource.dataSources[0].id;
    expect(issues(wrongNoticeSource)).toContainEqual({
      code: 'binding_type', pointer: '/document/pages/0/components/0/binding/sourceId',
    });
  });

  it('accepts only the matching presentation style and derives the one capability', () => {
    for (const [kind, type] of [['humidifier-target', 'section-heading'], ['humidifier-power', 'capsule']] as const) {
      const authored = document(kind), node = authored.pages[0].components[0];
      if (node.type !== 'room-device-control') throw new Error('Expected room device atom');
      node.props.presentation = { type };
      const result = compileCompositionDocument(authored);
      expect(result.capabilities).toContain('sh.room-device-presentation@1');
      expect(result.document.pages[0].components[0]).toEqual(node);
    }
  });

  it('rejects presentation on the wrong atom and every sizing, action or unknown-style escape', () => {
    for (const [kind, type] of [['humidifier-power', 'section-heading'], ['humidifier-target', 'capsule']] as const) {
      const authored = document(kind), node = authored.pages[0].components[0];
      if (node.type !== 'room-device-control') throw new Error('Expected room device atom');
      node.props.presentation = { type };
      expect(issues(authored)).toContainEqual({
        code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/presentation/type',
      });
    }
    const unknown = document('humidifier-power'), unknownNode = unknown.pages[0].components[0];
    if (unknownNode.type !== 'room-device-control') throw new Error('Expected room device atom');
    Reflect.set(unknownNode.props, 'presentation', { type: 'wrong' });
    expect(issues(unknown)).toContainEqual({
      code: 'unknown_variant', pointer: '/document/pages/0/components/0/props/presentation/type',
    });
    for (const [field, value] of [['minWidth', 140], ['action', { type: 'set-local' }]] as const) {
      const authored = document('humidifier-power'), node = authored.pages[0].components[0];
      if (node.type !== 'room-device-control') throw new Error('Expected room device atom');
      node.props.presentation = { type: 'capsule' };
      Reflect.set(node.props.presentation, field, value);
      expect(issues(authored).some(issue => issue.code === 'unknown_field')).toBe(true);
    }
  });

  it('rejects wrong or omitted targets, raw service escape hatches, wrong model bindings and duplicate choices', () => {
    const wrong = document('humidifier-mode');
    const model = wrong.dataSources[0];
    if (model.kind !== 'model' || model.model !== 'humidifier@1') throw new Error('Expected humidifier');
    model.inputs.modeEntityId = 'switch.demo_mode';
    expect(issues(wrong)).toContainEqual({ code: 'invalid_combination', pointer: '/document/dataSources/0/inputs/modeEntityId' });
    const unknown = structuredClone(wrong);
    Reflect.set(unknown.dataSources[0], 'service', 'homeassistant.toggle');
    expect(issues(unknown).some(issue => issue.code === 'unknown_field')).toBe(true);
    const missing = structuredClone(wrong);
    Reflect.deleteProperty(model.inputs, 'modeEntityId');
    expect(issues(wrong).some(issue => issue.code === 'missing_required')).toBe(true);
    const mismatch = document('humidifier-power');
    mismatch.dataSources = [source('bathroom-fan@1')];
    const control = mismatch.pages[0].components[0];
    if (control.type !== 'room-device-control') throw new Error('Expected atom');
    control.binding.sourceId = mismatch.dataSources[0].id;
    expect(issues(mismatch)).toContainEqual({ code: 'binding_type', pointer: '/document/pages/0/components/0/binding/sourceId' });
    const duplicate = document('humidifier-mode'), node = duplicate.pages[0].components[0];
    if (node.type !== 'room-device-control') throw new Error('Expected atom');
    if (!node.props.options) throw new Error('Expected options');
    node.props.options.push(node.props.options[0]);
    expect(issues(duplicate)).toContainEqual({ code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/options/2/value' });
    expect(issues(missing)).toContainEqual({ code: 'invalid_combination', pointer: '/document/dataSources/0/inputs/modeEntityId' });
  });

  it('rejects unconfigured grill targets, unsupported timer values and unimplemented schedule composition', () => {
    const grill = document('grill-detail'), node = grill.pages[0].components[0];
    if (node.type !== 'room-device-control') throw new Error('Expected atom');
    node.props.detailEntityId = 'switch.demo_not_in_descriptor';
    expect(issues(grill)).toContainEqual({ code: 'invalid_reference', pointer: '/document/pages/0/components/0/props/detailEntityId' });
    const fan = document('fan-timer'), timer = fan.pages[0].components[0];
    if (timer.type !== 'room-device-control') throw new Error('Expected atom');
    if (!timer.props.options) throw new Error('Expected timer options');
    timer.props.options[0].value = '11'; timer.props.initialMinutes = 11;
    expect(issues(fan)).toContainEqual({ code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/options/0/value' });
    const unsupported = document('humidifier-power');
    Reflect.set(unsupported.pages[0].components[0], 'type', 'humidifier-schedule-field');
    expect(issues(unsupported).some(issue => issue.capability === 'sh.humidifier-schedule-editor@1')).toBe(true);
  });

  it('validates room navigation and permits only typed status projections', () => {
    const fan = document('fan-room'), room = fan.pages[0].components[0];
    if (room.type !== 'room-device-control') throw new Error('Expected atom');
    room.props.modalId = 'missing-modal';
    expect(issues(fan)).toContainEqual({ code: 'invalid_reference', pointer: '/document/pages/0/components/0/props/modalId' });
    if (!room.props.fanRail) throw new Error('Expected fan rail');
    room.props.fanRail.order = ['lock', 'lock'];
    expect(issues(fan)).toContainEqual({ code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/fanRail/order' });
    const status = document('humidifier-info');
    status.pages[0].components.push({
      id: 'authored-summary', title: 'Device summary', type: 'text', layout: { span: 1 },
      props: { style: 'caption1', unavailableText: 'Summary offline',
        value: { type: 'read', from: { type: 'source', sourceId: status.dataSources[0].id, path: ['stateText'] },
          as: 'string', missing: 'unavailable' } },
    });
    expect(compileCompositionDocument(status).capabilities).toContain('sh.humidifier@1');
    const summary = status.pages[0].components[1];
    if (summary.type !== 'text' || summary.props.value.type !== 'read') throw new Error('Expected read');
    summary.props.value.from.path = ['rawService'];
    expect(issues(status)).toContainEqual({ code: 'invalid_reference', pointer: '/document/pages/0/components/1/props/value/from/path' });
  });
});

describe('structured device authoring', () => {
  it('exposes domain targets, ordered options, states, labels and relationship selectors without JSON editing', () => {
    const initial = document('fan-timer');
    let updated: CompositionDocument | undefined;
    const components = nodeDefinition();
    expect(components).toBeDefined();
    const schema = fieldVariants(components!).find(field => field.properties?.type?.const === 'room-device-control')!;
    render(<CompositionFields schema={schema} value={initial.pages[0].components[0]} path={['pages', 0, 'components', 0]}
      label="Device atom" document={initial} onChange={next => { updated = next; }} onError={message => { throw new Error(message); }}/>);
    expect(screen.getByLabelText('Source Id').tagName).toBe('SELECT');
    expect(within(screen.getByLabelText('Control')).getAllByRole('option')).toHaveLength(
      deviceControlKinds.filter(kind => deviceControlModel(kind) === 'bathroom-fan@1').length,
    );
    expect(screen.queryByLabelText('Include Fault Feedback')).toBeNull();
    expect(screen.getByLabelText('Initial Minutes').tagName).toBe('INPUT');
    fireEvent.change(screen.getByLabelText('Action Label'), { target: { value: 'My timed action' } });
    const node = updated?.pages[0].components[0];
    expect(node?.type === 'room-device-control' && node.props.options?.[0].actionLabel).toBe('My timed action');
    expect(screen.getByLabelText('High Target').tagName).toBe('INPUT');
    expect(screen.getByRole('button', { name: 'Add options item' })).toBeDefined();
  });

  it('offers the notice only with a humidifier source and strips its interactive fields', () => {
    const initial = document('humidifier-power'), original = initial.pages[0].components[0];
    if (original.type !== 'room-device-control') throw new Error('Expected room device atom');
    original.props.presentation = { type: 'capsule' };
    let updated: CompositionDocument | undefined;
    const schema = fieldVariants(nodeDefinition()!).find(field => field.properties?.type?.const === 'room-device-control')!;
    render(<CompositionFields schema={schema} value={original} path={['pages', 0, 'components', 0]}
      label="Device atom" document={initial} onChange={next => { updated = next; }} onError={message => { throw new Error(message); }}/>);
    const choices = within(screen.getByLabelText('Control')).getAllByRole('option');
    expect(choices).toHaveLength(deviceControlKinds.filter(kind => deviceControlModel(kind) === 'humidifier@1').length);
    expect(choices.map(option => option.textContent)).toContain('humidifier-fault-notice');
    fireEvent.change(screen.getByLabelText('Control'), { target: { value: 'humidifier-fault-notice' } });
    const node = updated?.pages[0].components[0];
    expect(node?.type).toBe('room-device-control');
    if (node?.type !== 'room-device-control') throw new Error('Expected notice');
    expect(node.props.control).toBe('humidifier-fault-notice');
    expect(node.props.options).toBeUndefined();
    expect(node.props.presentation).toBeUndefined();
    expect(node.props.faultFeedback).toBeUndefined();
    expect(compileCompositionDocument(updated!).capabilities).toContain('sh.humidifier-fault-notice@1');
  });

  it('offers explicit shared feedback only on existing humidifier controls', () => {
    const initial = document('humidifier-mist'), original = initial.pages[0].components[0];
    if (original.type !== 'room-device-control') throw new Error('Expected room device atom');
    let updated: CompositionDocument | undefined;
    const schema = fieldVariants(nodeDefinition()!).find(field => field.properties?.type?.const === 'room-device-control')!;
    render(<CompositionFields schema={schema} value={original} path={['pages', 0, 'components', 0]}
      label="Device atom" document={initial} onChange={next => { updated = next; }} onError={message => { throw new Error(message); }}/>);
    fireEvent.click(screen.getByLabelText('Include Fault Feedback'));
    const node = updated?.pages[0].components[0];
    expect(node?.type === 'room-device-control' && node.props.faultFeedback).toBe('shared');
    expect(compileCompositionDocument(updated!).capabilities).toContain('sh.humidifier-fault-notice@1');
  });

  it('authors the presentation object as a closed style selector', () => {
    const initial = document('humidifier-power');
    const original = initial.pages[0].components[0];
    if (original.type !== 'room-device-control') throw new Error('Expected room device atom');
    original.props.presentation = { type: 'section-heading' };
    let updated: CompositionDocument | undefined;
    const schema = fieldVariants(nodeDefinition()!).find(field => field.properties?.type?.const === 'room-device-control')!;
    render(<CompositionFields schema={schema} value={initial.pages[0].components[0]} path={['pages', 0, 'components', 0]}
      label="Device atom" document={initial} onChange={next => { updated = next; }} onError={message => { throw new Error(message); }}/>);
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'capsule' } });
    const node = updated?.pages[0].components[0];
    expect(node?.type === 'room-device-control' && node.props.presentation).toEqual({ type: 'capsule' });
    expect(compileCompositionDocument(updated!).capabilities).toContain('sh.room-device-presentation@1');
  });
});
