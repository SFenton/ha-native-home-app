import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument, INK_DEFAULT_CAPABILITY } from '../src/shared/composition/compiler';
import { evaluateOperand, type Environment } from '../src/shared/composition/evaluator';
import {
  DIAL_CAPTION_CONTEXT_CAPABILITY, DIAL_HUMIDIFIER_NUMBER_CAPABILITY, DIAL_SYSTEM_INK_CAPABILITY, tokenProblem,
} from '../src/shared/composition/dial-control';
import { layoutDial } from '../src/shared/composition/dial-math';
import { CompositionValidationError } from '../src/shared/composition/json';
import { pendingCompositionCapabilities } from '../src/shared/composition/pending';
import { compositionNodeSchema } from '../src/shared/composition/schema';
import { isHiddenNode } from '../src/preview2/model';
import { decodeCompositionPublication } from '../server/composition';
import { corpusCaseFile } from './corpusCase';

/**
 * `sh.dial-control@1` and `sh.dial-text-place@1`: what declares each, that a document without them compiles as it did, the structural rules, the `control`
 * operand's `stopper`, and the text place's arithmetic. The accept and refuse cases themselves are the corpus (`dialctl-*`, `dial-text-place-*`).
 */
type J = Record<string, any>;
const corpus = path.resolve(__dirname, '../contract/corpus');
const first = JSON.parse(readFileSync(path.join(corpus, 'accept/fixture-composition-first-slice.json'), 'utf8')) as { document: J };
const lit = (value: unknown): J => ({ type: 'literal', value });
const solid = (red: number, green: number, blue: number): J => ({ type: 'solid-rgb', red, green, blue });
const node = (id: string, type: string, rest: J): J => ({ id, title: id, type, layout: { span: 1 }, ...rest });
/** A value with its undefined fields dropped, as a document file would hold it. */
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const control = (stopper?: string): J => (stopper === undefined ? { type: 'control' } : { type: 'control', stopper });
const call = (fields: J): J => ({ type: 'call-service', domain: 'climate', service: 'set_temperature', target: { entity_id: lit('climate.demo_hall') }, data: { type: 'object', fields } });
const stopper = (id: string, value: number, rest: J = {}): J => ({ id, value: lit(value), label: lit(id), ink: solid(1, 2, 3), ...rest });
const dialControl = (props: J = {}, rest: J = {}, id = 'c'): J => plain(node(id, 'dial-control', {
  props: {
    range: { min: 60, max: 80, step: 0.5 }, size: 'page', stoppers: [stopper('low', 68), stopper('high', 75)], between: { rule: 'stop' },
    center: { value: { shows: 'low', fractionDigits: 0, unit: '' } }, unavailableText: 'Unavailable', failureText: 'Could not set {value}', ...props,
  },
  action: call({ target_temp_low: control('low'), target_temp_high: control('high') }), a11y: { label: lit('Thermostat') }, ...rest,
}));
const display = (props: J = {}): J => plain(node('d', 'dial', {
  props: { sweep: { start: 145, length: 250 }, center: [{ value: lit('x'), style: 'body', unavailableText: '-' }], ...props }, a11y: { element: 'hidden' },
}));
const compile = (components: J[], tweak?: (document: J) => void) => {
  const document = structuredClone(first.document);
  document.pages[2].components = components;
  tweak?.(document);
  return compileCompositionDocument(document).capabilities;
};
const issue = (components: J[]) => {
  try { compile(components); } catch (error) { if (error instanceof CompositionValidationError) return error.issues[0]; throw error; }
  return undefined;
};
const issues = (components: J[], tweak?: (document: J) => void) => {
  try { compile(components, tweak); } catch (error) { if (error instanceof CompositionValidationError) return error.issues; throw error; }
  return [];
};
const at = (rest: string) => `/document/pages/2/components/0${rest}`;
const ids = ['sh.dial-control@1', 'sh.dial-text-place@1'];
const systemInk = { type: 'system-ink', role: 'secondary' };
const bedScope = {
  title: 'Apply level?', message: '{bed} • {phase} • {target}',
  tonightLabel: 'Tonight', allNightsLabel: 'All Nights', cancelLabel: 'Cancel', messageFormat: 'bed-scope',
};
const bedSideDial = (rest: J = {}, props: J = {}): J => plain(node('bed-target', 'dial-control', {
  binding: { projection: 'bed-side-target@1', sourceId: 'bed-source' },
  props: {
    size: 'modal', stoppers: [{ id: 'target', label: lit('Target level') }], scope: structuredClone(bedScope),
    unavailableText: 'Unavailable', failureText: 'Could not set {value}', ...props,
  },
  a11y: { label: lit('Bed target') }, ...rest,
}));
const withBedSource = (kind = 'bed-side') => (document: J) => document.dataSources.push({
  id: 'bed-source', kind: 'model', model: 'bedroom-provider@1', inputs: { providerId: 'bed-demo', kind },
});
const bedIssue = (dial: J, source: string | false = 'bed-side') => {
  try { compile([dial], source ? withBedSource(source) : undefined); }
  catch (error) { if (error instanceof CompositionValidationError) return error.issues[0]; throw error; }
  return undefined;
};
const humidifierLabels = {
  action: 'Adjust humidity', loading: 'Reading humidifier', unavailable: 'Humidifier unavailable', failed: 'Could not set humidity',
  off: 'Off', sleep: 'Sleep', invalidTarget: 'Invalid target', highTarget: 'High target',
  tankFault: 'Tank removed', waterFault: 'Water low', footnote: 'Use for this room only',
};
const { invalidTarget: _mistInvalidTarget, highTarget: _mistHighTarget, ...mistLabels } = humidifierLabels;
void _mistInvalidTarget; void _mistHighTarget;
const { off: _targetOff, sleep: _targetSleep, ...targetLabels } = humidifierLabels;
void _targetOff; void _targetSleep;
const humidifierDial = (command: 'mist' | 'target-humidity', rest: J = {}, props: J = {}): J => plain(node('humidity', 'dial-control', {
  binding: { projection: 'humidifier-number@1', sourceId: 'humidifier-source', command },
  props: { labels: structuredClone(command === 'mist' ? mistLabels : targetLabels), ...props },
  ...rest,
}));
const withHumidifierSource = (document: J) => document.dataSources.push({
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
});

describe('the two dial ids', () => {
  it('adds the pending Bed-side target projection without requiring the legacy bedroom target', () => {
    const dial = bedSideDial();
    expect(compositionNodeSchema.parse(dial)).toEqual(dial);
    const capabilities = compile([dial], withBedSource());
    expect(capabilities).toEqual(expect.arrayContaining([
      'sh.bedroom-sources@1', 'sh.bindings@1', 'sh.dial-control@1', 'sh.dial-bed-side-target@1', 'sh.bed-scope-context@1',
    ]));
    expect(capabilities).not.toContain('sh.bed-target@1');
    expect(capabilities).not.toContain('sh.bedroom-control@1');
    expect(pendingCompositionCapabilities).toContain('sh.dial-bed-side-target@1');
  });
  it('keeps a legacy authored dial byte-for-byte in its old branch', () => {
    const legacy = dialControl();
    expect(compositionNodeSchema.parse(legacy)).toEqual(legacy);
    expect(compile([legacy])).not.toContain('sh.dial-bed-side-target@1');
  });
  it('resolves only a Bed-side bedroom provider at the binding source path', () => {
    expect(bedIssue(bedSideDial(), 'wake-light')).toEqual({ code: 'binding_type', pointer: at('/binding/sourceId') });
    expect(bedIssue(bedSideDial(), false)).toEqual({ code: 'invalid_reference', pointer: at('/binding/sourceId') });
  });
  it.each([
    ['range', bedSideDial({}, { range: { min: -10, max: 10, step: 1 } }), '/props/range'],
    ['action', bedSideDial({ action: call({ value: control('target') }) }), '/action'],
    ['enabled', bedSideDial({ enabledWhen: { condition: { type: 'viewer', isAdmin: true }, whenUnknown: 'disabled' } }), '/enabledWhen'],
    ['spoken value', bedSideDial({ a11y: { label: lit('Bed'), value: lit('Target') } }), '/a11y/value'],
    ['stopper value', bedSideDial({}, { stoppers: [{ id: 'target', value: lit(3), label: lit('Target') }] }), '/props/stoppers/0/value'],
  ])('refuses projected surplus %s at its exact field', (_name, dial, pointer) => {
    expect(bedIssue(dial)).toMatchObject({ code: 'unknown_field', pointer: at(pointer) });
  });
  it('keeps Bed copy and failure token validation on their authored fields', () => {
    expect(bedIssue(bedSideDial({}, { scope: { ...bedScope, message: '{bed} {target}' } })))
      .toMatchObject({ code: 'invalid_combination', pointer: at('/props/scope/message') });
    expect(bedIssue(bedSideDial({}, { failureText: 'Could not set {target}' })))
      .toMatchObject({ code: 'invalid_reference', pointer: at('/props/failureText') });
    expect(bedIssue(bedSideDial({ a11y: { label: { type: 'read', from: { type: 'source', sourceId: 'bed-source', path: ['stateText'] }, as: 'string', missing: 'unavailable' } } })))
      .toMatchObject({ code: 'unknown_variant', pointer: at('/a11y/label/type') });
  });
  it('adds one pending Humidifier number projection for Mist and Target Humidity, with only its existing opt-ins', () => {
    for (const command of ['mist', 'target-humidity'] as const) {
      const dial = humidifierDial(command);
      expect(compositionNodeSchema.parse(dial)).toEqual(dial);
      const capabilities = compile([dial], withHumidifierSource);
      expect(capabilities).toEqual(expect.arrayContaining([
        'sh.bindings@1', 'sh.dial-control@1', 'sh.humidifier@1', DIAL_HUMIDIFIER_NUMBER_CAPABILITY,
      ]));
      expect(capabilities).not.toContain('sh.room-device-presentation@1');
      expect(capabilities).not.toContain('sh.humidifier-fault-notice@1');
    }
    const target = humidifierDial('target-humidity', {}, {
      faultFeedback: 'shared',
      presentation: { type: 'section-heading' },
      labels: { ...targetLabels, tankFault: undefined, waterFault: undefined },
    });
    expect(compile([target], withHumidifierSource)).toEqual(expect.arrayContaining([
      DIAL_HUMIDIFIER_NUMBER_CAPABILITY, 'sh.room-device-presentation@1', 'sh.humidifier-fault-notice@1',
    ]));
    expect(pendingCompositionCapabilities).toContain(DIAL_HUMIDIFIER_NUMBER_CAPABILITY);
    expect(compile([dialControl()])).not.toContain(DIAL_HUMIDIFIER_NUMBER_CAPABILITY);
  });
  it('requires projection, source and Humidifier command fields with closed variants', () => {
    for (const [field, value, code] of [
      ['projection', undefined, 'missing_required'],
      ['sourceId', undefined, 'missing_required'],
      ['command', undefined, 'missing_required'],
      ['projection', 'other-number@1', 'unknown_variant'],
      ['command', 'temperature', 'unknown_variant'],
      ['projection', 1, 'invalid_value'],
      ['command', 1, 'invalid_value'],
    ] as const) {
      const dial = humidifierDial('target-humidity');
      if (value === undefined) delete dial.binding[field];
      else dial.binding[field] = value;
      expect(issues([dial], withHumidifierSource)).toEqual([{ code, pointer: at(`/binding/${field}`) }]);
    }
    expect(issues([humidifierDial('mist', { binding: null })], withHumidifierSource))
      .toEqual([{ code: 'invalid_value', pointer: at('/binding') }]);
  });
  it('resolves only a humidifier model at the projection source path', () => {
    expect(issues([humidifierDial('mist')])).toContainEqual({
      code: 'invalid_reference', pointer: at('/binding/sourceId'),
    });
    expect(issues([humidifierDial('mist')], document => document.dataSources.push({
      id: 'humidifier-source', kind: 'ha-entity', entityId: { type: 'literal', value: 'number.demo' },
    }))).toContainEqual({ code: 'binding_type', pointer: at('/binding/sourceId') });
  });
  it('requires the consumed copy, preserves legacy fault-copy rules and rejects wrong presentation', () => {
    for (const field of ['action', 'loading', 'unavailable', 'failed', 'off', 'sleep', 'tankFault', 'waterFault']) {
      const dial = humidifierDial('mist');
      delete dial.props.labels[field];
      expect(issues([dial], withHumidifierSource)).toContainEqual({
        code: 'missing_required', pointer: at(`/props/labels/${field}`),
      });
    }
    for (const field of ['invalidTarget', 'highTarget']) {
      const dial = humidifierDial('target-humidity');
      delete dial.props.labels[field];
      expect(issues([dial], withHumidifierSource)).toContainEqual({
        code: 'missing_required', pointer: at(`/props/labels/${field}`),
      });
    }
    expect(issues([humidifierDial('mist', {}, {
      labels: { ...mistLabels, invalidTarget: 'Not used for Mist' },
    })], withHumidifierSource)).toContainEqual({
      code: 'unknown_field', pointer: at('/props/labels/invalidTarget'),
    });
    expect(issues([humidifierDial('target-humidity', {}, {
      labels: { ...targetLabels, sleep: 'Not used for Target' },
    })], withHumidifierSource)).toContainEqual({
      code: 'unknown_field', pointer: at('/props/labels/sleep'),
    });
    expect(issues([humidifierDial('mist', {}, {
      faultFeedback: 'shared', labels: { ...mistLabels, tankFault: undefined, waterFault: undefined },
    })], withHumidifierSource)).toEqual([]);
    const blankFootnote = humidifierDial('mist', {}, { labels: { ...humidifierLabels, footnote: '   ' } });
    expect(issues([blankFootnote], withHumidifierSource)).toContainEqual({
      code: 'invalid_value', pointer: at('/props/labels/footnote'),
    });
    expect(issues([humidifierDial('mist', {}, { presentation: { type: 'section-heading' } })], withHumidifierSource))
      .toContainEqual({ code: 'invalid_combination', pointer: at('/props/presentation/type') });
    expect(issues([humidifierDial('target-humidity', {}, { presentation: { type: 'capsule' } })], withHumidifierSource))
      .toContainEqual({ code: 'invalid_combination', pointer: at('/props/presentation/type') });
  });
  it.each([
    ['node icon', { icon: { type: 'sf-symbol', name: 'drop' } }, '/icon'],
    ['node a11y', { a11y: { label: lit('Humidity') } }, '/a11y'],
    ['action', { action: call({ value: control('value') }) }, '/action'],
    ['malformed action', { action: 'invalid' }, '/action'],
    ['enabled gate', { enabledWhen: { condition: { type: 'viewer', isAdmin: true }, whenUnknown: 'disabled' } }, '/enabledWhen'],
    ['visibility gate', { visibleWhen: { type: 'viewer', isAdmin: true } }, '/visibleWhen'],
    ['binding entity', { binding: { projection: 'humidifier-number@1', sourceId: 'humidifier-source', command: 'mist', entityId: 'number.demo' } }, '/binding/entityId'],
    ['family', { props: { labels: structuredClone(humidifierLabels), family: 'water' } }, '/props/family'],
    ['range', { props: { labels: structuredClone(humidifierLabels), range: { min: 0, max: 9, step: 1 } } }, '/props/range'],
    ['malformed range', { props: { labels: structuredClone(mistLabels), range: 'invalid' } }, '/props/range'],
    ['size', { props: { labels: structuredClone(humidifierLabels), size: 'compact' } }, '/props/size'],
    ['stoppers', { props: { labels: structuredClone(humidifierLabels), stoppers: [] } }, '/props/stoppers'],
    ['reading', { props: { labels: structuredClone(humidifierLabels), reading: { value: lit(4), ink: solid(1, 2, 3) } } }, '/props/reading'],
  ])('refuses Humidifier override %s as an unknown field', (_name, rest, pointer) => {
    const base = humidifierDial('mist');
    const dial = { ...base, ...rest, props: 'props' in rest ? rest.props : base.props };
    expect(issues([dial], withHumidifierSource)).toContainEqual({ code: 'unknown_field', pointer: at(pointer) });
  });
  it('requires a formatted caption capability without changing the original stopper caption', () => {
    const center = { value: { shows: 'low', fractionDigits: 1, unit: '°C' } };
    expect(compile([dialControl({ center: { ...center, caption: 'stoppers' } })])).not.toContain(DIAL_CAPTION_CONTEXT_CAPABILITY);
    const draft = JSON.parse(readFileSync(corpusCaseFile(corpus, 'dialctl-caption-single'), 'utf8')) as J;
    expect(compileCompositionDocument(draft.document).capabilities).toContain(DIAL_CAPTION_CONTEXT_CAPABILITY);
    draft.capabilities = draft.capabilities.filter((item: string) => item !== DIAL_CAPTION_CONTEXT_CAPABILITY);
    expect(() => decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(draft)))).toThrow(expect.objectContaining({
      issues: [expect.objectContaining({ code: 'capability_manifest_mismatch', pointer: '/capabilities' })],
    }));
  });
  it('keeps dial extensions pending until their native renderer ships', () => {
    const shipped = JSON.parse(readFileSync(path.join(corpus, 'capabilities.json'), 'utf8'));
    const pendingDial = [
      'sh.dial-bed-side-target@1', 'sh.dial-caption-context@1', 'sh.dial-control@1', 'sh.dial-humidifier-number@1',
      'sh.dial-system-ink@1', 'sh.dial-temperature-command@1', 'sh.dial-text-place@1',
    ];
    for (const id of pendingDial) expect(shipped).not.toContain(id);
    expect(pendingCompositionCapabilities.filter(id => id.startsWith('sh.dial-'))).toEqual(pendingDial);
  });
  it('are declared by what uses them and only then', () => {
    const wanted = (list: string[]) => list.filter(id => ids.includes(id));
    expect(wanted(compile([]))).toEqual([]);
    expect(wanted(compile([dialControl()]))).toEqual(['sh.dial-control@1']);
    expect(wanted(compile([display()]))).toEqual([]);
    expect(wanted(compile([display({ textAt: { share: 0.5, offset: 4 } })]))).toEqual(['sh.dial-text-place@1']);
    expect(compile([display({ textAt: { share: 0.5 } })])).toContain('sh.dial@1');
  });
  it('declare the call and the enabled-when ids a dial control needs, as other controls do', () => {
    const capabilities = compile([dialControl({}, { enabledWhen: { condition: { type: 'compare', op: 'above', left: lit(1), right: lit(0) }, whenUnknown: 'disabled' } })]);
    expect(capabilities).toEqual(expect.arrayContaining(['sh.call-service@1', 'sh.enabled-when@1', 'sh.conditions@1']));
    expect(compile([dialControl()])).not.toContain('sh.enabled-when@1');
  });
  it('declare the rules id for a rim that follows a rule, and not otherwise', () => {
    const ruled = { type: 'conditional', cases: [{ when: { type: 'compare', op: 'above', left: lit(2), right: lit(1) }, then: solid(4, 5, 6) }], otherwise: solid(7, 8, 9) };
    expect(compile([dialControl({ stoppers: [stopper('low', 68, { ink: ruled }), stopper('high', 75)] })])).toContain('sh.rules@1');
    expect(compile([dialControl()])).not.toContain('sh.rules@1');
  });
  it('requires the dial system ink id for a direct role or a conditional branch, but not for an authored literal payload', () => {
    const first = dialControl({ stoppers: [stopper('low', 68, { ink: systemInk }), stopper('high', 75)] });
    const ruled = dialControl({ stoppers: [stopper('low', 68, { ink: {
      type: 'conditional',
      cases: [{ when: { type: 'compare', op: 'above', left: lit(2), right: lit(1) }, then: solid(4, 5, 6) }],
      otherwise: systemInk,
    } }), stopper('high', 75)] });
    const literalPayload = dialControl({}, { action: call({ target: control('low'), metadata: lit(systemInk) }) });
    expect(compile([first])).toContain(DIAL_SYSTEM_INK_CAPABILITY);
    expect(compile([ruled])).toEqual(expect.arrayContaining([DIAL_SYSTEM_INK_CAPABILITY, 'sh.rules@1']));
    expect(compile([dialControl()])).not.toContain(DIAL_SYSTEM_INK_CAPABILITY);
    expect(compile([literalPayload])).not.toContain(DIAL_SYSTEM_INK_CAPABILITY);
  });
  it('refuses unknown roles and does not open another ink grammar', () => {
    const invalidRole = {
      type: 'conditional',
      cases: [{ when: { type: 'compare', op: 'above', left: lit(2), right: lit(1) }, then: { type: 'system-ink', role: 'primary' } }],
      otherwise: systemInk,
    };
    expect(issue([dialControl({ stoppers: [stopper('low', 68, { ink: invalidRole }), stopper('high', 75)] })]))
      .toMatchObject({ code: 'unknown_variant', pointer: at('/props/stoppers/0/ink') });
    const text = node('t', 'text', { props: {
      value: lit('Text'), style: 'body', unavailableText: 'Unavailable', ink: systemInk,
    } });
    expect(issue([text])).toMatchObject({ pointer: at('/props/ink/type') });
  });
  it('scopes Increase Contrast rendering to the dial preview token', () => {
    const css = readFileSync(path.resolve(__dirname, '../src/preview2/nodes/dial-control.css'), 'utf8');
    expect(css).toContain('--dc-system-ink-secondary: light-dark(rgb(0 0 0 / .72)');
    expect(css).toContain('@media (prefers-contrast: more)');
    expect(css).toContain('rgb(0 0 0 / .92)');
  });
  it('leave a document that uses neither as it was, apart from the shipped tile ink default', () => {
    const names = readdirSync(path.join(corpus, 'accept')).filter(name => name.endsWith('.json') && !/^(pending-)?(dialctl|dial-text-place)-/.test(name));
    let count = 0;
    for (const name of names) {
      const envelope = JSON.parse(readFileSync(path.join(corpus, 'accept', name), 'utf8')) as { capabilities: string[]; document: J };
      if (!envelope.document?.pages) continue;
      const compiled = compileCompositionDocument(envelope.document);
      expect(compiled.capabilities, name).toEqual([...new Set([...envelope.capabilities, INK_DEFAULT_CAPABILITY])].sort());
      for (const id of ids) expect(compiled.capabilities, name).not.toContain(id);
      count += 1;
    }
    expect(count).toBeGreaterThan(100);
  });
});

describe('the rules the compiler adds to a dial control', () => {
  it('takes one call for the dial or one on each stopper, never a mix or none', () => {
    expect(issue([dialControl()])).toBeUndefined();
    expect(issue([dialControl({}, { action: undefined })])).toMatchObject({ code: 'missing_required', pointer: at('/action') });
    expect(issue([dialControl({ stoppers: [stopper('low', 68, { action: call({ a: control() }) }), stopper('high', 75)] })])).toMatchObject({ code: 'invalid_combination', pointer: at('/props/stoppers/0/action') });
    const each = [stopper('low', 68, { action: call({ a: control() }) }), stopper('high', 75, { action: call({ b: control() }) })];
    expect(issue([dialControl({ stoppers: each, between: { rule: 'free' } }, { action: undefined })])).toBeUndefined();
  });
  it('lets control name a stopper in the dial\'s call only, and a bare control in a stopper\'s own', () => {
    expect(issue([dialControl({}, { action: call({ a: control('low'), b: control('missing') }) })])).toMatchObject({ code: 'invalid_reference', pointer: at('/action/data/fields/b/stopper') });
    expect(issue([dialControl({}, { action: call({ a: control() }) })])).toMatchObject({ code: 'invalid_combination', pointer: at('/action/data/fields/a') });
    const named = [stopper('low', 68, { action: call({ a: control('low') }) }), stopper('high', 75, { action: call({ b: control() }) })];
    expect(issue([dialControl({ stoppers: named, between: { rule: 'free' } }, { action: undefined })])).toMatchObject({ code: 'invalid_combination', pointer: at('/props/stoppers/0/action/data/fields/a/stopper') });
  });
  it('refuses a stopper on a control anywhere else, at the `stopper` field', () => {
    const slider = (action: J) => node('s', 'bound-control', { props: { unavailableText: 'Unavailable', kind: 'slider', value: lit(1) }, action });
    const fan = (value: J) => ({ type: 'call-service', domain: 'fan', service: 'set_percentage', target: { entity_id: lit('fan.demo_bath_fan') }, data: { type: 'object', fields: { percentage: value } } });
    expect(issue([slider(fan(control()))])).toBeUndefined();
    expect(issue([slider(fan(control('low')))])).toMatchObject({ code: 'invalid_combination', pointer: at('/action/data/fields/percentage/stopper') });
    const button = node('b', 'primary-button', { props: {}, action: fan(control('low')) });
    expect(issue([button])).toMatchObject({ code: 'invalid_combination' });
  });
  it('asks for a between with two stoppers and none with one', () => {
    expect(issue([dialControl({ between: undefined })])).toMatchObject({ code: 'missing_required', pointer: at('/props/between') });
    expect(issue([dialControl({ stoppers: [stopper('low', 68)] }, { action: call({ a: control('low') }) })])).toMatchObject({ code: 'invalid_combination', pointer: at('/props/between') });
    expect(issue([dialControl({ stoppers: [stopper('low', 68)], between: undefined, center: { value: { shows: 'low', fractionDigits: 0, unit: '' } } }, { action: call({ a: control('low') }) })])).toBeUndefined();
  });
  it('keeps a literal gap in 0 up to the range, and only under `stop`', () => {
    expect(issue([dialControl({ between: { rule: 'stop', gap: lit(0) } })])).toBeUndefined();
    expect(issue([dialControl({ between: { rule: 'stop', gap: lit(19.5) } })])).toBeUndefined();
    expect(issue([dialControl({ between: { rule: 'stop', gap: lit(20) } })])).toMatchObject({ pointer: at('/props/between/gap') });
    expect(issue([dialControl({ between: { rule: 'free', gap: lit(1) } })])).toMatchObject({ code: 'invalid_combination' });
  });
  it('holds a range to 2,000 steps and a ring to 60 dots', () => {
    expect(issue([dialControl({ range: { min: 0, max: 100, step: 0.05 } })])).toBeUndefined();
    // Exactly 2,000 steps pass even where floating point says 2000.0000000000002 (580 / 0.29, 700 / 0.35, 820 / 0.41).
    for (const [max, step] of [[580, 0.29], [700, 0.35], [820, 0.41], [20, 0.01]]) expect(issue([dialControl({ range: { min: 0, max, step } })]), `${max}/${step}`).toBeUndefined();
    expect(issue([dialControl({ range: { min: 0, max: 580.3, step: 0.29 } })])).toMatchObject({ code: 'limit_exceeded', pointer: at('/props/range/step') });
    expect(issue([dialControl({ range: { min: 0, max: 100, step: 0.04 } })])).toMatchObject({ code: 'limit_exceeded', pointer: at('/props/range/step') });
    expect(issue([dialControl({ range: { min: 0, max: 59, step: 1 }, ticks: { every: 1 } })])).toBeUndefined();
    expect(issue([dialControl({ range: { min: 0, max: 60, step: 1 }, ticks: { every: 1 } })])).toMatchObject({ code: 'limit_exceeded', pointer: at('/props/ticks/every') });
  });
  it('has no sweep to author', () => expect(issue([dialControl({ sweep: { start: 0, length: 90 } })])).toMatchObject({ code: 'unknown_field', pointer: at('/props/sweep') }));
  it('allows `{value}` and no other token in the spoken value and the failure line', () => {
    expect(tokenProblem('{value} degrees')).toBeUndefined();
    expect(tokenProblem('no token')).toBeUndefined();
    expect(tokenProblem('{degrees}')).toBe('invalid_reference');
    expect(tokenProblem('{value')).toBe('invalid_value');
    expect(tokenProblem('value}')).toBe('invalid_value');
  });
  it('takes a stopper whose value, limits and gap are reads that give numbers', () => {
    const read = (as: string): J => ({ type: 'read', from: { type: 'source', sourceId: 'source-entity', path: ['state'] }, as, missing: 'unavailable' });
    expect(issue([dialControl({ stoppers: [stopper('low', 68, { value: read('number'), limit: { max: read('number') } }), stopper('high', 75)], between: { rule: 'stop', gap: read('number') } })])).toBeUndefined();
    expect(issue([dialControl({ stoppers: [stopper('low', 68, { value: read('string') }), stopper('high', 75)] })])).toMatchObject({ code: 'binding_type' });
  });
  it('is drawn and edited in the Studio now (SD3)', () => expect(isHiddenNode({ type: 'dial-control' })).toBe(false));
});

describe('the text place of a dial', () => {
  it('needs lines to place and a share or an offset', () => {
    expect(issue([display({ textAt: { share: 0.5, offset: 4 } })])).toBeUndefined();
    expect(issue([display({ textAt: {} })])).toMatchObject({ code: 'invalid_value', pointer: at('/props/textAt') });
    expect(issue([display({ textAt: { share: 0.5 }, center: undefined })])).toMatchObject({ code: 'invalid_combination', pointer: at('/props/textAt') });
  });
  it('leaves a dial that states neither where it was', () => {
    const base = { width: 140, aspect: 1.4, centerY: 0.56, sweep: { start: 145, length: 250 } };
    expect(layoutDial(base).textCenterY).toBe(layoutDial({ ...base, textAt: {} }).textCenterY);
    expect(layoutDial(base).textCenterY).toBe(layoutDial(base).cy);
  });
  it('puts the barometer\'s text at half the height and 4 points', () => {
    const base = { width: 140, aspect: 1.4, centerY: 0.56, sweep: { start: 145, length: 250 } };
    expect(layoutDial({ ...base, textAt: { share: 0.5, offset: 4 } }).textCenterY).toBe(54);
    expect(layoutDial({ ...base, textAt: { offset: -8 } }).textCenterY).toBe(48);
    expect(layoutDial({ ...base, textAt: { share: 0 } }).textCenterY).toBe(0);
  });
});

describe('the control operand', () => {
  const env = (rest: Partial<Environment>): Environment => ({ read: () => ({ status: 'unavailable' }), ...rest });
  it('reads the value of the stopper it names', () => {
    expect(evaluateOperand(control('low') as never, env({ controlValues: { low: 68, high: 75 } }))).toEqual({ status: 'value', value: 68 });
    expect(evaluateOperand(control('high') as never, env({ controlValues: { low: 68 } }))).toEqual({ status: 'unavailable' });
  });
  it('reads a bare control from the one value being sent, and a named one never from it', () => {
    expect(evaluateOperand(control() as never, env({ controlValue: 72 }))).toEqual({ status: 'value', value: 72 });
    expect(evaluateOperand(control('low') as never, env({ controlValue: 72 }))).toEqual({ status: 'unavailable' });
  });
});
