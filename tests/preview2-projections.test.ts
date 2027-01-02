import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CallService } from '../src/shared/composition/schema';
import type { NativeState } from '../src/shared/native-state';
import { evaluateOperand, evaluatePredicate, loading, unavailable, value } from '../src/preview2/evaluate';
import {
  applyCall, applyLocal, createEnvironment, emptyOverlay, houseFrom, localValue, projectSource, resolveCall, shownEntity, type House,
} from '../src/preview2/projections';
import fixture from '../src/preview2/fixtures/home-domains.json';

const document = compileCompositionDocument(structuredClone(fixture.document)).document;
const source = (id: string) => document.dataSources.find(item => item.id === id)!;
const entity = (entityId: string, state: string, rest: Partial<NativeState> = {}): NativeState => ({ entityId, state, name: entityId, ...rest });
const literalOf = (entityId: unknown) => (entityId as { value?: string })?.value;
const house = (...states: NativeState[]): House => houseFrom({ states, currentUser: { id: 'user-1', name: 'Demo', isOwner: false, isAdmin: true, personEntityId: 'person.demo' } });
const project = (id: string, h: House, overlay = emptyOverlay) => projectSource(source(id), h, overlay, literalOf);

describe('W13 simulated light and cover calls', () => {
  it('projects RGB/HS, Kelvin, effect, off clearing, selection and cover positions', () => {
    const id = 'light.demo_w13', h = house(entity(id, 'on', { brightness: 128, rgbColor: [10, 20, 30], effect: 'Glow' }));
    const apply = (domain: string, service: string, data: Record<string, import('../src/shared/types').Json>, target = id) => applyCall(h, emptyOverlay, { domain, service, entityIds: [target], data });
    expect(shownEntity(h, apply('light', 'turn_on', { rgb_color: [255, 0, 0] }), id)).toMatchObject({ rgbColor: [255, 0, 0], hsColor: [0, 100], colorMode: 'rgb' });
    expect(shownEntity(h, apply('light', 'turn_on', { hs_color: [120, 100] }), id)).toMatchObject({ rgbColor: [0, 255, 0], hsColor: [120, 100] });
    expect(shownEntity(h, apply('light', 'turn_on', { color_temp_kelvin: 4000, effect: 'Rainbow' }), id)).toMatchObject({ colorTempKelvin: 4000, effect: 'Rainbow' });
    expect(shownEntity(h, apply('light', 'turn_off', {}), id)).toMatchObject({ state: 'off', brightness: 0, rgbColor: undefined, effect: undefined });
    const cover = 'cover.demo_w13', ch = house(entity(cover, 'opening', { currentPosition: 50 }));
    expect(shownEntity(ch, applyCall(ch, emptyOverlay, { domain: 'cover', service: 'stop_cover', entityIds: [cover], data: {} }), cover)).toMatchObject({ state: 'open' });
    expect(shownEntity(ch, applyCall(ch, emptyOverlay, { domain: 'cover', service: 'close_cover', entityIds: [cover], data: {} }), cover)).toMatchObject({ state: 'closed', currentPosition: 0 });
    const select = 'input_select.demo_w13', sh = house(entity(select, 'Old'));
    expect(shownEntity(sh, applyCall(sh, emptyOverlay, { domain: 'input_select', service: 'select_option', entityIds: [select], data: { option: 'New' } }), select)?.state).toBe('New');
  });
});

describe('ha-entity', () => {
  const entityOf = (id: string) => { const s = source(id); return s.kind === 'ha-entity' ? literalOf(s.entityId)! : ''; };
  const id = 'hc-entity-switch-demo-entity-98', entityId = entityOf(id);

  it('reads state and attributes, and is unavailable for a missing entity or before the first read', () => {
    const e = createEnvironment(document, house(entity(entityId, 'on', { unit: '%', brightness: 128, deviceClass: 'plug', name: 'Plug' })));
    expect(e.read(id, ['state'])).toEqual(value('on'));
    expect(e.read(id, ['attributes', 'unit_of_measurement'])).toEqual(value('%'));
    expect(e.read(id, ['attributes', 'brightness'])).toEqual(value(128));
    expect(e.read(id, ['attributes', 'device_class'])).toEqual(value('plug'));
    expect(e.read(id, ['attributes', 'friendly_name'])).toEqual(value('Plug'));
    expect(e.read(id, ['attributes', 'nothing'])).toEqual(unavailable);
    expect(e.read(id, ['attributes'])).toEqual(unavailable);
    expect(createEnvironment(document, house()).read(id, ['state'])).toEqual(unavailable);
    expect(createEnvironment(document, {}).read(id, ['state'])).toEqual(loading);
    expect(createEnvironment(document, house()).read('no-such-source', ['state'])).toEqual(unavailable);
  });

  it('resolves an entity given as a read of another source, and refuses a cycle', () => {
    const doc = { dataSources: [
      { id: 'pick', kind: 'ha-entity' as const, entityId: { type: 'literal' as const, value: 'input_text.demo_pick' } },
      { id: 'target', kind: 'ha-entity' as const, entityId: { type: 'read' as const, from: { type: 'source' as const, sourceId: 'pick', path: ['state'] }, as: 'entity-id' as const, missing: 'unavailable' as const } },
      { id: 'loop', kind: 'ha-entity' as const, entityId: { type: 'read' as const, from: { type: 'source' as const, sourceId: 'loop', path: ['state'] }, as: 'entity-id' as const, missing: 'unavailable' as const } },
    ] } as never;
    const e = createEnvironment(doc, house(entity('input_text.demo_pick', 'light.demo_a'), entity('light.demo_a', 'on')));
    expect(e.read('target', ['state'])).toEqual(value('on'));
    expect(e.read('loop', ['state'])).toEqual(unavailable);
  });
});

describe('a Data Flow of one answer', () => {
  const light = (id: string) => ({ type: 'literal' as const, value: `light.demo_${id}` });
  const lit = { id: 'lit', op: 'filter', where: { type: 'compare', op: 'eq', left: { type: 'item', path: ['state'] }, right: { type: 'literal', value: 'on' } } };
  const flow = (id: string, steps: unknown[], kind: string, request: unknown = { type: 'entities', entityIds: [light('a'), light('b')], attributes: [] }) =>
    ({ id, kind: 'model', model: 'pipeline@1', inputs: { title: id, parameters: [], request, steps, output: { kind }, schema: { kind: 'any' } } });
  const doc = { dataSources: [
    flow('count', [lit, { id: 'n', op: 'count' }], 'scalar'), flow('first', [lit, { id: 'one', op: 'first' }], 'record'),
    flow('asks', [], 'record', { type: 'service-response', domain: 'todo', service: 'get_items', timeoutSeconds: 10, responseShape: { kind: 'any' } }),
  ] } as never;

  it('reads the value or a field of the record, and follows the house and a simulated change', () => {
    const states = [entity('light.demo_a', 'off'), entity('light.demo_b', 'on')];
    const e = createEnvironment(doc, house(...states));
    expect(e.read('count', ['value'])).toEqual(value(1));
    expect(e.read('first', ['entityId'])).toEqual(value('light.demo_b'));
    expect(e.read('first', ['nothing'])).toEqual(unavailable);
    const turned = createEnvironment(doc, house(...states), { ...emptyOverlay, entities: { 'light.demo_a': { state: 'on' } } });
    expect(turned.read('count', ['value'])).toEqual(value(2));
  });
  it('is unavailable when the flow gave nothing or must ask a server, and loading before the house has answered', () => {
    const e = createEnvironment(doc, house(entity('light.demo_a', 'off')));
    expect(e.read('count', ['value'])).toEqual(value(0));
    expect(e.read('first', ['entityId'])).toEqual(unavailable);
    expect(e.read('asks', ['total'])).toEqual(unavailable);
    expect(createEnvironment(doc, {}).read('count', ['value'])).toEqual(loading);
  });
});

describe('raw guest entity', () => {
  const id = 'hc-guest-0', entityId = 'input_boolean.demo_entity_122';
  it('projects raw state and unavailable/loading without deriving power', () => {
    expect(project(id, house(entity(entityId, 'on'))).fields).toEqual({ state: 'on', entityId });
    expect(project(id, house(entity(entityId, 'off'))).fields).toMatchObject({ state: 'off' });
    expect(project(id, house(entity(entityId, 'unavailable')))).toMatchObject({ phase: 'unavailable', fields: {} });
    expect(project(id, house())).toMatchObject({ phase: 'unavailable' });
    expect(project(id, {})).toMatchObject({ phase: 'loading', fields: {} });
  });
  it('feeds raw state and refuses retired derived fields', () => {
    const e = createEnvironment(document, house(entity(entityId, 'on')));
    expect(e.read(id, ['state'])).toEqual(value('on'));
    expect(e.read(id, ['isOn'])).toEqual(unavailable);
    expect(e.read(id, ['stateText'])).toEqual(unavailable);
    expect(e.read(id, ['nope'])).toEqual(unavailable);
    expect(createEnvironment(document, {}).read(id, ['state'])).toEqual(loading);
  });
});

describe('home-status', () => {
  const lights = ['light.demo_entity_308', 'light.demo_entity_309', 'light.demo_entity_310', 'light.demo_entity_311', 'light.demo_entity_313', 'light.demo_entity_314'];
  it('counts active lights, shows the idle label, and does not vouch for a partial set', () => {
    const some = house(...lights.map((id, i) => entity(id, i < 2 ? 'on' : 'off')));
    expect(project('hc-status-lights', some)).toMatchObject({ phase: 'ready', fields: { stateText: '2 On', state: 'active', isActive: true } });
    expect(project('hc-status-lights', house(...lights.map(id => entity(id, 'off'))))).toMatchObject({ fields: { stateText: 'All Off', state: 'idle', isActive: false } });
    const partial = house(entity(lights[0], 'off'), entity(lights[1], 'unavailable'));
    expect(project('hc-status-lights', partial)).toMatchObject({ phase: 'unavailable', fields: { stateText: 'Unavailable', state: 'unavailable' } });
    expect(project('hc-status-lights', house(entity(lights[0], 'on'), entity(lights[1], 'unavailable'))).fields).toMatchObject({ stateText: '1 On', isActive: true });
    expect(project('hc-status-lights', house())).toMatchObject({ phase: 'unavailable' });
    expect(project('hc-status-lights', {})).toMatchObject({ phase: 'loading', fields: { stateText: 'Loading', state: 'loading' } });
  });
  it('gives an entity projection its state as it is', () => {
    expect(project('hc-status-occupancy', house(entity('binary_sensor.demo_entity_128', 'on'))).fields).toMatchObject({ stateText: 'on', state: 'on', family: 'neutral' });
    expect(project('hc-status-security', house(entity('alarm_control_panel.demo_entity_125', 'armed_home'))).fields).toMatchObject({ stateText: 'armed_home', state: 'armed_home' });
  });
  it('says the text of a range helper as Home Assistant wrote it, and has no reading without one', () => {
    const helper = 'input_text.demo_entity_127';
    expect(project('hc-status-climate', house(entity(helper, '68.0°F - 72.9°F')))).toMatchObject({ phase: 'ready', fields: { stateText: '68.0°F - 72.9°F', family: 'neutral', isActive: false } });
    expect(project('hc-climate-demo-room-1-source', house(entity('input_text.demo_entity_272', '70.1°F'))).fields).toMatchObject({ stateText: '70.1°F', format: 'room' });
    for (const states of [house(), house(entity(helper, 'unknown')), house(entity(helper, 'unavailable'))]) {
      expect(project('hc-status-climate', states)).toMatchObject({ phase: 'unavailable', fields: { state: 'unavailable', stateText: 'Unavailable' } });
    }
  });
  it('takes the words "Unknown" and "Unavailable" a helper holds as its text, as the app does', () => {
    for (const text of ['Unknown', 'Unavailable', 'UNKNOWN']) {
      expect(project('hc-status-climate', house(entity('input_text.demo_entity_127', text)))).toMatchObject({ phase: 'ready', fields: { state: text, stateText: text } });
    }
  });
  it('keeps loading and empty words, and an authored unavailable word, for every format', () => {
    const base = structuredClone(source('hc-status-climate'));
    if (base.kind !== 'model' || base.model !== 'home-status@1') throw new Error('Expected the range source');
    for (const format of ['room', 'item', 'summary'] as const) {
      const configured = (ids: string[]) => ({ ...base, labels: { ...base.labels, unavailable: 'Offline' },
        inputs: { ...base.inputs, format, entityIds: ids.map(value => ({ type: 'literal' as const, value })) } });
      expect(projectSource(configured(['sensor.demo_only']), {}, emptyOverlay, literalOf)).toMatchObject({ phase: 'loading', fields: { stateText: 'Loading' } });
      expect(projectSource(configured([]), house(), emptyOverlay, literalOf)).toMatchObject({ phase: 'ready', fields: { state: 'empty', stateText: 'No configured sensors' } });
      expect(projectSource(configured(['sensor.demo_only']), house(), emptyOverlay, literalOf)).toMatchObject({ phase: 'unavailable', fields: { state: 'unavailable', stateText: 'Offline' } });
    }
  });
  it('counts the members that have no reading', () => {
    const some = house(entity(lights[0], 'on'), entity(lights[1], 'unavailable'));
    expect(project('hc-status-lights', some).fields).toMatchObject({ stateText: '1 On', count: 1, total: 6, unavailableCount: 5 });
  });
});

describe('raw light entity', () => {
  const id = 'hc-light-light-demo-entity-307';
  it('reports raw state and reads attributes instead of derived light fields', () => {
    const lit = house(entity('light.demo_entity_307', 'on', { brightness: 128 }), entity('light.demo_entity_308', 'on'), entity('light.demo_entity_309', 'off'));
    expect(project(id, lit)).toMatchObject({ phase: 'ready', fields: { state: 'on' } });
    expect(createEnvironment(document, lit).read(id, ['attributes', 'brightness'])).toEqual(value(128));
    expect(project(id, house(entity('light.demo_entity_307', 'off'))).fields).toMatchObject({ state: 'off' });
    expect(project(id, house(entity('light.demo_entity_307', 'off'), entity('light.demo_entity_309', 'on'))).fields.state).toBe('off');
    expect(project(id, house())).toMatchObject({ phase: 'unavailable', fields: {} });
    expect(project(id, {})).toMatchObject({ phase: 'loading' });
  });
});

describe('models phase 1 does not resolve', () => {
  it('are unavailable once the house is read, loading before', () => {
    expect(project('home-weather', house())).toMatchObject({ phase: 'unavailable', fields: {} });
    expect(project('home-weather', {})).toMatchObject({ phase: 'loading' });
    expect(createEnvironment(document, house()).read('home-weather', ['stateText'])).toEqual(unavailable);
    expect(createEnvironment(document, {}).read('home-weather', ['stateText'])).toEqual(loading);
  });
});

describe('viewer', () => {
  it('comes from the snapshot user, and the person state from the person entity', () => {
    const h = house(entity('person.demo', 'home'));
    const e = createEnvironment(document, h);
    expect(e.viewer).toEqual({ userId: 'user-1', isAdmin: true, personEntityId: 'person.demo' });
    expect(evaluatePredicate({ type: 'viewer-person', in: ['home'] }, e)).toBe('yes');
    expect(evaluatePredicate({ type: 'viewer-person', in: ['home'] }, createEnvironment(document, house()))).toBe('unknown');
    expect(createEnvironment(document, {}).viewerPersonState!()).toEqual(loading);
  });
});

describe('overlay and simulated calls', () => {
  const light = 'light.demo_entity_308', base = house(entity(light, 'off'), entity('lock.demo_entity_406', 'locked'), entity('cover.demo_entity_393', 'closed'),
    entity('alarm_control_panel.demo_entity_125', 'disarmed'), entity('climate.demo_entity_83', 'heat', { temperature: 20 }), entity('sensor.demo_entity_274', '4'));
  const call = (domain: string, service: string, entityIds: string[], data: Record<string, unknown> = {}) => ({ domain, service, entityIds, data: data as never });

  it('turns an entity on and off without touching the house', () => {
    const on = applyCall(base, emptyOverlay, call('light', 'turn_on', [light]));
    expect(shownEntity(base, on, light)?.state).toBe('on');
    expect(base.states!.get(light)!.state).toBe('off');
    expect(project('hc-light-light-demo-entity-308', base, on).fields.state).toBe('on');
    expect(createEnvironment(document, base, on).read('hc-light-light-demo-entity-308', ['state'])).toEqual(value('on'));
    expect(shownEntity(base, applyCall(base, on, call('light', 'turn_off', [light])), light)?.state).toBe('off');
    expect(shownEntity(base, applyCall(base, on, call('light', 'toggle', [light])), light)?.state).toBe('off');
    expect(emptyOverlay.entities).toEqual({});
  });
  it('sets brightness from a percent or a raw value', () => {
    expect(shownEntity(base, applyCall(base, emptyOverlay, call('light', 'turn_on', [light], { brightness_pct: 50 })), light)).toMatchObject({ state: 'on', brightness: 128 });
    expect(shownEntity(base, applyCall(base, emptyOverlay, call('light', 'turn_on', [light], { brightness: 40 })), light)?.brightness).toBe(40);
  });
  it('simulates lock, cover, alarm and climate calls', () => {
    const run = (domain: string, service: string, id: string, data = {}) => shownEntity(base, applyCall(base, emptyOverlay, call(domain, service, [id], data)), id)!;
    expect(run('lock', 'unlock', 'lock.demo_entity_406').state).toBe('unlocked');
    expect(run('cover', 'open_cover', 'cover.demo_entity_393').state).toBe('open');
    expect(run('alarm_control_panel', 'alarm_arm_away', 'alarm_control_panel.demo_entity_125').state).toBe('armed_away');
    expect(run('climate', 'set_temperature', 'climate.demo_entity_83', { temperature: 22 }).temperature).toBe(22);
    expect(run('climate', 'set_temperature', 'climate.demo_entity_83', { target_temp_low: 19, target_temp_high: 24 })).toMatchObject({ targetTempLow: 19, targetTempHigh: 24 });
    expect(run('climate', 'set_hvac_mode', 'climate.demo_entity_83', { hvac_mode: 'cool' }).state).toBe('cool');
  });
  it('returns the same overlay when nothing is simulated, so a view does not redraw', () => {
    for (const unsimulated of [call('vacuum', 'start', [light]), call('light', 'turn_on', ['light.demo_not_there']), call('climate', 'set_temperature', ['climate.demo_entity_83']),
      call('light', 'turn_on', [])]) expect(applyCall(base, emptyOverlay, unsimulated)).toBe(emptyOverlay);
    const unavailableHouse = house(entity(light, 'unavailable'));
    expect(applyCall(unavailableHouse, emptyOverlay, call('light', 'turn_on', [light]))).toBe(emptyOverlay);
  });
  it('keeps earlier changes when a later call lands, and copies rather than mutating', () => {
    const first = applyCall(base, emptyOverlay, call('lock', 'unlock', ['lock.demo_entity_406']));
    const second = applyCall(base, first, call('light', 'turn_on', [light]));
    expect(second).not.toBe(first);
    expect(second.entities['lock.demo_entity_406']).toBe(first.entities['lock.demo_entity_406']);
    expect(Object.keys(first.entities)).toEqual(['lock.demo_entity_406']);
  });
  it('resolves a call-service action target and data through operands', () => {
    const action: CallService = {
      type: 'call-service', domain: 'light', service: 'turn_on',
      target: { entity_id: { type: 'literal', value: light } },
      data: { type: 'object', fields: { brightness_pct: { type: 'math', op: 'scale', args: [{ type: 'control' }, { type: 'literal', value: 0 }, { type: 'literal', value: 10 }, { type: 'literal', value: 0 }, { type: 'literal', value: 100 }] } } },
    };
    expect(resolveCall(action, createEnvironment(document, base, emptyOverlay, 5))).toEqual({ domain: 'light', service: 'turn_on', entityIds: [light], data: { brightness_pct: 50 } });
    expect(resolveCall(action, createEnvironment(document, base))).toBeUndefined();
    expect(resolveCall({ ...action, data: undefined, target: { entity_id: { type: 'literal', value: ['light.demo_a', 'light.demo_b'] } } }, createEnvironment(document, base)))
      .toEqual({ domain: 'light', service: 'turn_on', entityIds: ['light.demo_a', 'light.demo_b'], data: {} });
    expect(resolveCall({ type: 'call-service', domain: 'light', service: 'turn_off' }, createEnvironment(document, base))?.entityIds).toEqual([]);
    expect(evaluateOperand({ type: 'literal', value: 1 }, createEnvironment(document, base))).toEqual(value(1));
  });
  it('holds local state writes over the initial value', () => {
    const field = document.localState?.[0];
    if (!field) throw new Error('The fixture needs a local state field');
    const initial = localValue(document, emptyOverlay, field.id);
    expect(initial).toBeDefined();
    const written = applyLocal(emptyOverlay, field.id, { type: 'string', value: 'rooms' });
    expect(localValue(document, written, field.id)).toEqual({ type: 'string', value: 'rooms' });
    expect(localValue(document, emptyOverlay, 'missing')).toBeUndefined();
    expect(emptyOverlay.local).toEqual({});
  });
});
