import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import {
  HUMIDIFIER_ACTIVITIES_PROJECTION, ROW_HUMIDIFIER_ACTIVITIES_CAPABILITY,
} from '../src/shared/composition/humidifier-activities';
import { CompositionValidationError } from '../src/shared/composition/json';
import { pendingCompositionCapabilities } from '../src/shared/composition/pending';
import { compositionNodeSchema } from '../src/shared/composition/schema';

type J = Record<string, any>;
const base = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/accept/fixture-composition-first-slice.json'), 'utf8'));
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
const row = (props: J = {}): J => ({
  id: 'humidifier-activities', title: 'Activities', type: 'row-collection', layout: { span: 1 },
  props: {
    providerId: source.id, projection: HUMIDIFIER_ACTIVITIES_PROJECTION,
    loadingText: 'Loading', emptyText: 'Nothing Scheduled', unavailableText: 'Unavailable',
    errorText: "Couldn't Update", staleText: 'Showing earlier activities', ...props,
  },
});
const at = (suffix: string) => `/document/pages/2/components/0${suffix}`;
const document = (node: J, provider: J | null = source): J => {
  const value = structuredClone(base.document);
  value.pages[2].components = [node];
  if (provider) value.dataSources.push(provider);
  return value;
};
function issues(node: J, provider: J | null = source) {
  try { compileCompositionDocument(document(node, provider)); } catch (error) {
    if (error instanceof CompositionValidationError) return error.issues;
    throw error;
  }
  return [];
}

describe('the Humidifier Activities row projection', () => {
  it('accepts the closed row shape and adds only its new pending demand beside the existing row and model demands', () => {
    const node = row();
    expect(compositionNodeSchema.parse(node)).toEqual(node);
    const capabilities = compileCompositionDocument(document(node)).capabilities;
    expect(capabilities).toEqual(expect.arrayContaining([
      'sh.row-collection@1', 'sh.humidifier@1', ROW_HUMIDIFIER_ACTIVITIES_CAPABILITY,
    ]));
    expect(capabilities).not.toContain('sh.list-parts@1');
    expect(pendingCompositionCapabilities).toContain(ROW_HUMIDIFIER_ACTIVITIES_CAPABILITY);

    node.props.emptyMessage = { type: 'literal', value: 'Add a schedule.' };
    expect(compileCompositionDocument(document(node)).capabilities).toContain('sh.list-parts@1');
  });

  it.each([
    ['rowAction', { type: 'back' }],
    ['refreshable', false],
    ['refreshable', true],
  ])('rejects authored %s with an issue on that props field', (field, value) => {
    const node = row();
    node.props[field] = value;
    expect(issues(node)).toContainEqual({ code: 'invalid_combination', pointer: at(`/props/${field}`) });
  });

  it('keeps projection closed at its field', () => {
    const node = row({ projection: 'humidifier-schedule-activities@1' });
    expect(issues(node)).toContainEqual({ code: 'unknown_variant', pointer: at('/props/projection') });
  });

  it('checks a missing provider and a wrong provider kind at providerId', () => {
    expect(issues(row(), null)).toContainEqual({ code: 'invalid_reference', pointer: at('/props/providerId') });
    const wrong = { id: source.id, kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_power' } };
    expect(issues(row(), wrong)).toContainEqual({ code: 'binding_type', pointer: at('/props/providerId') });
  });

  it('leaves ordinary rows, typed collections and the historical unsupported type unchanged', () => {
    const ordinary = row();
    delete ordinary.props.projection;
    ordinary.props.providerId = 'historically-missing';
    expect(compileCompositionDocument(document(ordinary, null)).capabilities).not.toContain(ROW_HUMIDIFIER_ACTIVITIES_CAPABILITY);

    const collection = { ...ordinary, id: 'collection', type: 'collection', props: {
      providerId: 'historically-missing', template: 'rows', loadingText: 'Loading', emptyText: 'Empty',
      projection: HUMIDIFIER_ACTIVITIES_PROJECTION,
    } };
    expect(issues(collection, null)).toContainEqual({ code: 'unknown_field', pointer: at('/props/projection') });

    const unsupported = row();
    Reflect.set(unsupported, 'type', 'humidifier-schedule-activities');
    expect(issues(unsupported).some(issue => issue.capability === 'sh.collections@1')).toBe(true);
  });
});
