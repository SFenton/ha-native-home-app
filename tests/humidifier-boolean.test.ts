import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import {
  BOUND_HUMIDIFIER_SCHEDULING_CAPABILITY, HUMIDIFIER_BOOLEAN_CAPABILITY, type HumidifierBooleanCommand,
} from '../src/shared/composition/humidifier-boolean';
import { pendingCompositionCapabilities } from '../src/shared/composition/pending';
import { compositionNodeSchema } from '../src/shared/composition/schema';

type J = Record<string, any>;
const base = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/accept/fixture-composition-first-slice.json'), 'utf8'));
const symbol = (name = 'humidifier') => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const labels = () => ({
  loading: 'Loading', unavailable: 'Unavailable', failed: "Didn't Respond",
  tankFault: 'Reinsert the water tank.', waterFault: 'Refill the tank.',
});
const toggle = (command: HumidifierBooleanCommand = 'power'): J => ({
  id: 'humidifier-toggle', title: command, type: 'bound-control', layout: { span: 1 }, icon: symbol(),
  binding: { projection: 'humidifier-boolean@1', sourceId: 'humidifier-source', command },
  props: { kind: 'toggle', labels: labels() },
});
const capsule = (): J => {
  const node = toggle('power');
  delete node.icon;
  node.props.presentation = { type: 'capsule' };
  node.props.labels.on = 'Turn On';
  node.props.labels.off = 'Turn Off';
  return node;
};
const withSource = (document: J) => document.dataSources.push({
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
});
const at = (suffix: string) => `/document/pages/2/components/0${suffix}`;
const issues = (node: J, addSource = true) => {
  const document = structuredClone(base.document);
  document.pages[2].components = [node];
  if (addSource) withSource(document);
  try { compileCompositionDocument(document); } catch (error) {
    if (error instanceof CompositionValidationError) return error.issues;
    throw error;
  }
  return [];
};
const compile = (node: J) => {
  const document = structuredClone(base.document);
  document.pages[2].components = [node];
  withSource(document);
  return compileCompositionDocument(document).capabilities;
};

describe('the Humidifier boolean projection', () => {
  it.each([
    ['Power switch', toggle()],
    ['Power capsule', capsule()],
    ['Display switch', toggle('display')],
  ])('accepts the closed %s shape and derives only mounted capabilities', (_name, node) => {
    expect(compositionNodeSchema.parse(node)).toEqual(node);
    const capabilities = compile(node);
    expect(capabilities).toEqual(expect.arrayContaining([
      'sh.bound-control@1', 'sh.bindings@1', 'sh.humidifier@1', HUMIDIFIER_BOOLEAN_CAPABILITY,
    ]));
    expect(capabilities).not.toContain('sh.call-service@1');
    if (node.props.presentation) expect(capabilities).toContain('sh.room-device-presentation@1');
    else expect(capabilities).not.toContain('sh.room-device-presentation@1');
    expect(capabilities).not.toContain('sh.humidifier-fault-notice@1');
    expect(capabilities).not.toContain(BOUND_HUMIDIFIER_SCHEDULING_CAPABILITY);
  });
  it('requires a new reader only for mounted Scheduling and never lets Scheduling use a capsule or a raw service', () => {
    const node = toggle('scheduling');
    expect(compile(node)).toEqual(expect.arrayContaining([
      HUMIDIFIER_BOOLEAN_CAPABILITY, 'sh.humidifier-scheduling@1', BOUND_HUMIDIFIER_SCHEDULING_CAPABILITY,
    ]));
    expect(pendingCompositionCapabilities).toContain(BOUND_HUMIDIFIER_SCHEDULING_CAPABILITY);

    delete node.icon;
    node.props.presentation = { type: 'capsule' };
    expect(issues(node)).toContainEqual({ code: 'invalid_combination', pointer: at('/props/presentation/type') });
    const raw = toggle('scheduling');
    raw.onAction = { type: 'call-service', domain: 'input_boolean', service: 'turn_on' };
    expect(issues(raw)).toContainEqual({ code: 'unknown_field', pointer: at('/onAction') });
  });
  it('derives shared fault feedback only when explicitly requested and keeps fault copy optional', () => {
    const node = toggle('display');
    node.props.faultFeedback = 'shared';
    delete node.props.labels.tankFault;
    delete node.props.labels.waterFault;
    expect(compositionNodeSchema.parse(node)).toEqual(node);
    expect(compile(node)).toEqual(expect.arrayContaining([HUMIDIFIER_BOOLEAN_CAPABILITY, 'sh.humidifier-fault-notice@1']));
    expect(pendingCompositionCapabilities).toContain(HUMIDIFIER_BOOLEAN_CAPABILITY);
    expect(pendingCompositionCapabilities).toEqual([...pendingCompositionCapabilities].sort());
  });
  it('keeps legacy bound controls and room-device controls byte-compatible', () => {
    const generic = {
      id: 'toggle', title: 'Lamp', type: 'bound-control', layout: { span: 1 }, icon: symbol('lightbulb'),
      props: {
        kind: 'toggle', isOn: { type: 'state', sourceId: 'source-entity', path: ['state'], in: ['on'] },
        unavailableText: 'Unavailable',
      },
      onAction: { type: 'call-service', domain: 'light', service: 'turn_on' },
      offAction: { type: 'call-service', domain: 'light', service: 'turn_off' },
    };
    expect(compositionNodeSchema.parse(generic)).toEqual(generic);
    const document = structuredClone(base.document);
    document.pages[2].components = [generic];
    expect(compileCompositionDocument(document).capabilities).not.toContain(HUMIDIFIER_BOOLEAN_CAPABILITY);
    const room = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/accept/component-example-humidifier-sheet.json'), 'utf8'));
    const component = room.document.componentLibrary[0].node;
    for (const node of component.tabs.flatMap((tab: J) => tab.children)) expect(compositionNodeSchema.parse(node)).toEqual(node);
  });
  it.each([
    ['projection', undefined, 'missing_required'],
    ['sourceId', undefined, 'missing_required'],
    ['command', undefined, 'missing_required'],
    ['projection', 'other@1', 'unknown_variant'],
    ['projection', 1, 'invalid_value'],
    ['sourceId', 1, 'invalid_value'],
    ['command', 'schedule/update', 'unknown_variant'],
    ['command', 1, 'invalid_value'],
  ])('refuses binding %s with %s at its field', (field, value, code) => {
    const node = toggle();
    if (value === undefined) delete node.binding[field];
    else node.binding[field] = value;
    expect(issues(node)).toContainEqual({ code, pointer: at(`/binding/${field}`) });
  });
  it('never resumes generic toggle validation after a malformed tag', () => {
    const node = toggle();
    delete node.binding.projection;
    node.props.isOn = { type: 'viewer', isAdmin: true };
    node.onAction = { type: 'call-service', domain: 'switch', service: 'turn_on' };
    expect(issues(node)).toContainEqual({ code: 'missing_required', pointer: at('/binding/projection') });
    expect(issues(node)).toContainEqual({ code: 'unknown_field', pointer: at('/onAction') });
    expect(issues(node)).toContainEqual({ code: 'unknown_field', pointer: at('/props/isOn') });
  });
  it('owns a missing or malformed binding object as the projected shape', () => {
    const missing = toggle();
    delete missing.binding;
    expect(issues(missing)).toContainEqual({ code: 'missing_required', pointer: at('/binding') });
    const malformed = toggle();
    malformed.binding = null;
    expect(issues(malformed)).toContainEqual({ code: 'invalid_value', pointer: at('/binding') });
  });
  it('keeps source failures at the model reference', () => {
    expect(issues(toggle(), false)).toContainEqual({ code: 'invalid_reference', pointer: at('/binding/sourceId') });
    const document = structuredClone(base.document);
    document.pages[2].components = [toggle()];
    document.dataSources.push({ id: 'humidifier-source', kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_power' } });
    expect(() => compileCompositionDocument(document)).toThrowError(CompositionValidationError);
    try { compileCompositionDocument(document); } catch (error) {
      expect((error as CompositionValidationError).issues).toContainEqual({ code: 'binding_type', pointer: at('/binding/sourceId') });
    }
  });
  it.each([
    ['kind', 'button', 'unknown_variant', '/props/kind'],
    ['kind', 1, 'invalid_value', '/props/kind'],
    ['missing icon', undefined, 'missing_required', '/icon'],
    ['capsule icon', symbol('power'), 'unknown_field', '/icon'],
    ['on off switch', true, 'unknown_field', '/props/labels/on'],
    ['Display capsule', { type: 'capsule' }, 'invalid_combination', '/props/presentation/type'],
    ['presentation variant', { type: 'row' }, 'unknown_variant', '/props/presentation/type'],
  ])('refuses %s with the locked diagnostic', (_name, value, code, pointer) => {
    const node = _name === 'capsule icon' ? capsule()
      : _name === 'Display capsule' ? toggle('display')
        : _name === 'on off switch' ? toggle()
          : toggle();
    if (_name === 'kind') node.props.kind = value;
    if (_name === 'missing icon') delete node.icon;
    if (_name === 'capsule icon') node.icon = value;
    if (_name === 'on off switch') { node.props.labels.on = 'Turn On'; node.props.labels.off = 'Turn Off'; }
    if (_name === 'Display capsule' || _name === 'presentation variant') node.props.presentation = value;
    expect(issues(node)).toContainEqual({ code, pointer: at(pointer) });
  });
  it('requires all conditional copy but not unused Power action copy on a switch', () => {
    for (const key of ['loading', 'unavailable', 'failed', 'tankFault', 'waterFault']) {
      const node = toggle();
      delete node.props.labels[key];
      expect(issues(node)).toContainEqual({ code: 'missing_required', pointer: at(`/props/labels/${key}`) });
    }
    for (const key of ['on', 'off']) {
      const node = capsule();
      delete node.props.labels[key];
      expect(issues(node)).toContainEqual({ code: 'missing_required', pointer: at(`/props/labels/${key}`) });
    }
  });
  it('classifies a blank label as an invalid value', () => {
    const node = toggle();
    node.props.labels.loading = '   ';
    expect(issues(node)).toContainEqual({ code: 'invalid_value', pointer: at('/props/labels/loading') });
  });
  it.each([
    ['onAction', { type: 'call-service', domain: 'switch', service: 'turn_on' }, '/onAction'],
    ['offAction', 'turn_off', '/offAction'],
    ['action', { type: 'call-service', domain: 'switch', service: 'toggle' }, '/action'],
    ['enabledWhen', { condition: { type: 'viewer', isAdmin: true }, whenUnknown: 'disabled' }, '/enabledWhen'],
    ['visibleWhen', { type: 'viewer', isAdmin: true }, '/visibleWhen'],
    ['whenUnknown', 'disabled', '/whenUnknown'],
    ['surface', 'tile', '/props/surface'],
    ['family', 'water', '/props/family'],
    ['options', [], '/props/options'],
    ['isOn', { type: 'viewer', isAdmin: true }, '/props/isOn'],
    ['value', { type: 'literal', value: true }, '/props/value'],
    ['range', { min: 0, max: 1, step: 1 }, '/props/range'],
    ['face', 'check', '/props/face'],
    ['glyph', { type: 'solid-rgb', red: 1, green: 2, blue: 3 }, '/props/glyph'],
  ])('rejects closed override %s as an unknown field', (field, value, pointer) => {
    const node = toggle('display');
    if (pointer.startsWith('/props/')) node.props[field] = value;
    else node[field] = value;
    expect(issues(node)).toContainEqual({ code: 'unknown_field', pointer: at(pointer) });
  });
});
