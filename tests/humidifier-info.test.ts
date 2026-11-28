import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import {
  HUMIDIFIER_INFO_PROJECTION, STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY, humidifierInfoFields,
} from '../src/shared/composition/humidifier-info';
import { CompositionValidationError } from '../src/shared/composition/json';
import { pendingCompositionCapabilities } from '../src/shared/composition/pending';
import { compositionNodeSchema } from '../src/shared/composition/schema';

type J = Record<string, any>;
const base = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/accept/fixture-composition-first-slice.json'), 'utf8'));
const symbol = (name = 'humidifier') => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const source = {
  id: 'humidifier-source', kind: 'model', model: 'humidifier@1',
  inputs: {
    id: 'humidifier-demo', title: 'Humidifier', applyProfileScriptService: 'demo_apply', setLevelScriptService: 'demo_set',
    scheduleId: 'demo_schedule', scheduleEntityId: 'schedule.demo_schedule', scheduleEnabledEntityId: 'input_boolean.demo_enabled',
    currentHumidityEntityId: 'sensor.demo_humidity', currentTemperatureEntityId: 'sensor.demo_temperature',
    displayEntityId: 'switch.demo_display', humidifyingEntityId: 'binary_sensor.demo_humidifying',
    mistLevelEntityId: 'number.demo_mist', modeEntityId: 'select.demo_mode', powerEntityId: 'switch.demo_power',
    tankRemovedEntityId: 'binary_sensor.demo_tank', targetHumidityEntityId: 'number.demo_target',
    timerMinutesEntityId: 'number.demo_timer_minutes', timerRemainingEntityId: 'sensor.demo_timer_remaining',
    vacationModeEntityId: 'input_boolean.demo_vacation', warmLevelEntityId: 'number.demo_warm',
    waterLowEntityId: 'binary_sensor.demo_water',
  },
};
const pill = (info = 'output', shared = false): J => ({
  id: `humidifier-info-${info}`, title: 'Output', type: 'status-pill', layout: { span: 1 }, icon: symbol(),
  binding: { projection: HUMIDIFIER_INFO_PROJECTION, sourceId: source.id, info },
  props: {
    labels: {
      loading: 'Loading', unavailable: 'Unavailable',
      ...(shared ? {} : { tankFault: 'Tank removed', waterFault: 'Water low' }),
    },
    ...(shared ? { faultFeedback: 'shared' } : {}),
  },
});
const generic = (): J => ({
  id: 'generic-status', title: 'Status', type: 'status-pill', layout: { span: 1 }, icon: symbol('checkmark'),
  props: {
    value: { type: 'literal', value: 'Ready' },
    detail: { type: 'literal', value: 'Now' },
    tone: 'ok',
    unavailableText: 'Unavailable',
  },
});
const withSource = (document: J, model: J = source) => document.dataSources.push(structuredClone(model));
const at = (suffix: string) => `/document/pages/2/components/0${suffix}`;
const compile = (node: J, addSource: J | null = source) => {
  const document = structuredClone(base.document);
  document.pages[2].components = [node];
  if (addSource) withSource(document, addSource);
  return compileCompositionDocument(document).capabilities;
};
const issues = (node: J, addSource: J | null = source) => {
  const document = structuredClone(base.document);
  document.pages[2].components = [node];
  if (addSource) withSource(document, addSource);
  try { compileCompositionDocument(document); } catch (error) {
    if (error instanceof CompositionValidationError) return error.issues;
    throw error;
  }
  return [];
};

describe('the Humidifier Info Status Pill projection', () => {
  it.each(humidifierInfoFields)('accepts the closed %s wire and derives only projection capabilities', info => {
    const node = pill(info);
    expect(compositionNodeSchema.parse(node)).toEqual(node);
    expect(compile(node)).toEqual(expect.arrayContaining([
      'sh.status-pill@1', 'sh.bindings@1', 'sh.humidifier@1', STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY,
    ]));
    expect(compile(node)).not.toContain('sh.call-service@1');
    expect(compile(node)).not.toContain('sh.humidifier-fault-notice@1');
  });
  it('keeps the generic Status Pill and legacy Humidifier Info wires byte-compatible', () => {
    const ordinary = generic();
    expect(compositionNodeSchema.parse(ordinary)).toEqual(ordinary);
    expect(compile(ordinary)).not.toContain(STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY);

    const room = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/accept/component-example-humidifier-sheet.json'), 'utf8'));
    const component = room.document.componentLibrary[0].node;
    for (const node of component.tabs.flatMap((tab: J) => tab.children)) expect(compositionNodeSchema.parse(node)).toEqual(node);
  });
  it('requires fault copy unless shared feedback is explicit and remains pending', () => {
    for (const field of ['tankFault', 'waterFault']) {
      const node = pill();
      delete node.props.labels[field];
      expect(issues(node)).toContainEqual({ code: 'missing_required', pointer: at(`/props/labels/${field}`) });
    }

    const shared = pill('output', true);
    expect(compositionNodeSchema.parse(shared)).toEqual(shared);
    expect(compile(shared)).toEqual(expect.arrayContaining([
      STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY, 'sh.humidifier-fault-notice@1',
    ]));
    expect(pendingCompositionCapabilities).toContain(STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY);
    expect(pendingCompositionCapabilities).toEqual([...pendingCompositionCapabilities].sort());
  });
  it.each([
    ['projection', undefined, 'missing_required'],
    ['sourceId', undefined, 'missing_required'],
    ['info', undefined, 'missing_required'],
    ['projection', 'humidifier-info-other@1', 'unknown_variant'],
    ['info', 'current', 'unknown_variant'],
    ['projection', 1, 'invalid_value'],
    ['sourceId', 1, 'invalid_value'],
    ['info', 1, 'invalid_value'],
  ])('refuses binding %s with %s at its field', (field, value, code) => {
    const node = pill();
    if (value === undefined) delete node.binding[field];
    else node.binding[field] = value;
    expect(issues(node)).toContainEqual({ code, pointer: at(`/binding/${field}`) });
  });
  it('keeps missing and wrong sources at the model reference', () => {
    const missing = pill();
    expect(issues(missing, null)).toContainEqual({ code: 'invalid_reference', pointer: at('/binding/sourceId') });

    const sourceId = pill();
    delete sourceId.binding.sourceId;
    expect(issues(sourceId)).toContainEqual({ code: 'missing_required', pointer: at('/binding/sourceId') });

    const wrongKind: J = { id: source.id, kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_power' } };
    expect(issues(pill(), wrongKind)).toContainEqual({ code: 'binding_type', pointer: at('/binding/sourceId') });

    const wrongModel: J = {
      id: source.id, kind: 'model', model: 'air-purifier@1',
      inputs: {
        roomTitle: 'Demo Room', pm25EntityId: 'sensor.demo_pm25', aqiEntityId: 'sensor.demo_aqi',
        autoModeEntityId: 'select.demo_mode', fanEntityId: 'fan.demo_purifier', modeEntityId: 'select.demo_fan_mode',
      },
    };
    expect(issues(pill(), wrongModel)).toContainEqual({ code: 'binding_type', pointer: at('/binding/sourceId') });
  });
  it.each([
    ['loading', undefined, 'missing_required'],
    ['unavailable', undefined, 'missing_required'],
    ['tankFault', 4, 'invalid_value'],
    ['waterFault', false, 'invalid_value'],
  ])('refuses labels %s with %s', (field, value, code) => {
    const node = pill();
    if (value === undefined) delete node.props.labels[field];
    else node.props.labels[field] = value;
    expect(issues(node)).toContainEqual({ code, pointer: at(`/props/labels/${field}`) });
  });
  it.each(['value', 'detail', 'tone', 'unavailableText'])('never accepts generic %s on the projection', field => {
    const node = pill();
    node.props[field] = field === 'tone' ? 'neutral' : { type: 'literal', value: 'Generic' };
    expect(issues(node)).toContainEqual({ code: 'unknown_field', pointer: at(`/props/${field}`) });
  });
  it('never treats a projection binding as the generic Status Pill grammar', () => {
    const node = generic();
    node.binding = structuredClone(pill().binding);
    expect(issues(node)).toContainEqual({ code: 'unknown_field', pointer: at('/props/value') });
    expect(issues(node)).not.toContainEqual({ code: 'missing_required', pointer: at('/props/value') });
  });
  it.each([
    ['action', { type: 'back' }, '/action'],
    ['family', 'water', '/props/family'],
    ['options', [], '/props/options'],
    ['failed', "Didn't Respond", '/props/labels/failed'],
    ['footnote', 'Note', '/props/labels/footnote'],
    ['control', 'humidifier-info', '/props/control'],
  ])('rejects legacy field %s as unknown', (field, value, pointer) => {
    const node = pill();
    if (field === 'action') node.action = value;
    else if (pointer.includes('/labels/')) node.props.labels[field] = value;
    else node.props[field] = value;
    expect(issues(node)).toContainEqual({ code: 'unknown_field', pointer: at(pointer) });
  });
});
