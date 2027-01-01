// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { compileCompositionDocument, supportedCompositionCapabilities } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { CompositionDocument } from '../src/shared/composition/schema';

/** The device-specific readings and controls that generic primitives replaced. This file is the one place that still spells them: each must be refused. */
type J = Record<string, any>;
const corpus = (name: string): J => JSON.parse(readFileSync(path.resolve(__dirname, `../contract/corpus/accept/${name}.json`), 'utf8')).document;
const issues = (document: J) => {
  try { compileCompositionDocument(document); return []; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues.map(({ code, pointer }) => ({ code, pointer }));
  }
};
const homeStatus = (inputs: J): J => ({
  id: 'reading', kind: 'model', model: 'home-status@1',
  inputs: { projection: 'entity', format: 'room', entityIds: [{ type: 'literal', value: 'sensor.demo_level' }], ...inputs },
  labels: { idle: 'Idle', active: 'On', countSuffix: ' On', loading: 'Loading', unavailable: 'Unavailable', empty: 'None', hidden: 'Hidden' },
});
const withSource = (source: J) => {
  const document = corpus('fixture-home-domains');
  const at = document.dataSources.push(source) - 1;
  return { document, at: `/document/dataSources/${at}` };
};

describe('removed device-specific kinds are refused', () => {
  it('the air-quality projection', () => {
    const { document, at } = withSource(homeStatus({ projection: 'air-quality' }));
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: `${at}/inputs/projection` });
  });
  it('the second reading of a home-status source', () => {
    const { document, at } = withSource(homeStatus({ secondaryEntityId: { type: 'literal', value: 'sensor.demo_second' } }));
    expect(issues(document)).toContainEqual({ code: 'unknown_field', pointer: `${at}/inputs/secondaryEntityId` });
  });
  it('the contacts projection and what only it read', () => {
    const contacts = withSource(homeStatus({ projection: 'contacts' }));
    expect(issues(contacts.document)).toContainEqual({ code: 'unknown_variant', pointer: `${contacts.at}/inputs/projection` });
    for (const [key, value] of Object.entries({ awayEntityIds: [], alarmEntityId: { type: 'literal', value: 'alarm_control_panel.demo' }, members: [] })) {
      const { document, at } = withSource(homeStatus({ [key]: value }));
      expect(issues(document)).toContainEqual({ code: 'unknown_field', pointer: `${at}/inputs/${key}` });
    }
  });
  it.each(['room-card', 'room-chip'])('the contact kind and the house posture of a %s', type => {
    const document = corpus('family-room-chip');
    const node = document.pages[0].components[0].children[1], at = '/document/pages/0/components/0/children/1/props';
    node.type = type;
    node.props.chipSources = { awaySourceIds: [], pluralContacts: false };
    expect(issues(document)).toContainEqual({ code: 'unknown_field', pointer: `${at}/chipSources` });
    delete node.props.chipSources;
    node.props.kind = 'contact';
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: `${at}/kind` });
  });
  it('the contact line switch of an overview tile', () => {
    const document = corpus('tile-ink-default-room-overview-tile');
    const find = (value: any): J | undefined => value && typeof value === 'object' ? value.type === 'room-overview-tile' ? value : Object.values(value).map(find).find(Boolean) : undefined;
    const node = find(document.pages)!;
    node.props.hidesContactSubtitle = false;
    expect(issues(document).some(issue => issue.code === 'unknown_field' && issue.pointer.endsWith('/props/hidesContactSubtitle'))).toBe(true);
  });
  it('the climate projection and its color', () => {
    const climate = withSource(homeStatus({ projection: 'climate' }));
    expect(issues(climate.document)).toContainEqual({ code: 'unknown_variant', pointer: `${climate.at}/inputs/projection` });
    const color = withSource(homeStatus({ colorEntityId: { type: 'literal', value: 'input_text.demo_color' } }));
    expect(issues(color.document)).toContainEqual({ code: 'unknown_field', pointer: `${color.at}/inputs/colorEntityId` });
  });
  it.each(['room-card', 'room-chip'])('the climate kind and the climate tone of a %s', type => {
    const document = corpus('family-room-chip');
    const node = document.pages[0].components[0].children[1];
    node.type = type;
    const at = '/document/pages/0/components/0/children/1/props';
    node.props.climateActionTone = false;
    expect(issues(document)).toContainEqual({ code: 'unknown_field', pointer: `${at}/climateActionTone` });
    delete node.props.climateActionTone;
    node.props.kind = 'climate';
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: `${at}/kind` });
  });
  it('the climate kind and tone of a room face on a state tile', () => {
    const document = corpus('room-tile-face');
    const node = document.pages[0].components[0], at = '/document/pages/0/components/0/props';
    node.props.climateActionTone = true;
    expect(issues(document)).toContainEqual({ code: 'unknown_field', pointer: `${at}/climateActionTone` });
    delete node.props.climateActionTone;
    node.props.kind = 'climate';
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: `${at}/kind` });
  });
  it('the air purifier model and its capability', () => {
    const { document, at } = withSource({ id: 'purifier', kind: 'model', model: 'air-purifier@1', inputs: {
      roomTitle: 'Demo Room', pm25EntityId: 'sensor.demo_a', aqiEntityId: 'sensor.demo_b',
      autoModeEntityId: 'select.demo_auto', fanEntityId: 'fan.demo_fan', modeEntityId: 'select.demo_mode',
    } });
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: `${at}/model` });
    expect(supportedCompositionCapabilities).not.toContain('sh.air-purifier@1');
  });
  it.each(['purifier-mode', 'purifier-auto', 'purifier-speed'])('the %s control', control => {
    const document = corpus('family-bathroom-fan');
    document.pages[0].components[0].props.control = control;
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: '/document/pages/0/components/0/props/control' });
  });
});

describe('the humidifier kinds are refused', () => {
  const room = (props: J) => {
    const document = corpus('family-bathroom-fan');
    Object.assign(document.pages[0].components[0].props, props);
    return document;
  };
  it('the source model', () => {
    const { document, at } = withSource({ id: 'old', kind: 'model', model: 'humidifier@1', inputs: {} });
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: `${at}/model` });
  });
  it.each(['power', 'mist', 'mode', 'presets', 'target', 'warm', 'timer', 'display', 'info', 'scheduling', 'activities', 'fault-notice'])('the %s control', control => {
    expect(issues(room({ control: `humidifier-${control}` }))).toContainEqual({ code: 'unknown_variant', pointer: '/document/pages/0/components/0/props/control' });
  });
  it.each([['info', 'humidity'], ['faultFeedback', 'shared'], ['presentation', { type: 'capsule' }]])('the %s setting of a room device control', (field, value) => {
    expect(issues(room({ [field]: value }))).toContainEqual({ code: 'unknown_field', pointer: `/document/pages/0/components/0/props/${field}` });
  });
  it.each(['sleep', 'tankFault', 'waterFault', 'invalidTarget', 'highTarget'])('the %s label of a room device control', label => {
    const document = corpus('family-bathroom-fan');
    document.pages[0].components[0].props.labels[label] = 'Old';
    expect(issues(document)).toContainEqual({ code: 'unknown_field', pointer: `/document/pages/0/components/0/props/labels/${label}` });
  });
  it.each(['room-card', 'room-chip'])('the kind of a %s', type => {
    const document = corpus('family-room-chip');
    const node = document.pages[0].components[0].children[1];
    node.type = type; node.props.kind = 'humidifier';
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: '/document/pages/0/components/0/children/1/props/kind' });
  });
  it.each([
    ['dial-control', 'humidifier-number@1'], ['bound-control', 'humidifier-boolean@1'], ['bound-control', 'humidifier-choice@1'], ['bound-control', 'humidifier-timer@1'],
    ['status-pill', 'humidifier-info@1'], ['inline-alert', 'humidifier-fault@1'], ['row-collection', 'humidifier-activities@1'],
  ])('the projection of a %s to %s', (type, projection) => {
    const document = corpus('fixture-home-domains');
    const list = type === 'row-collection';
    document.pages[0].components = [{
      id: 'old', title: 'Old', type, layout: { span: 1 }, icon: { type: 'sf-symbol', name: 'drop', rendering: 'canonical', unavailable: 'fallback' },
      ...(list ? {} : { binding: { projection, sourceId: 'old' } }), props: list ? { projection, providerId: 'old' } : { kind: 'toggle', labels: {} },
    }];
    expect(issues(document).length).toBeGreaterThan(0);
  });
  it('every capability', () => {
    expect(supportedCompositionCapabilities.filter(id => /humidifier|room-device-presentation/.test(id))).toEqual([]);
  });
});

describe('the security system kinds are refused', () => {
  const symbol = (name: string) => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
  const look = { icon: symbol('shield'), fill: { type: 'solid-rgb', red: 1, green: 2, blue: 3 }, text: 'Off' };
  it.each(['alarm-panel', 'door-tile'])('the %s node', type => {
    const document = corpus('fixture-home-domains');
    document.pages[0].components = [{ id: 'old', title: 'Old', type, layout: { span: 1 }, props: { sourceId: 'x', states: [], fallback: look } }];
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: '/document/pages/0/components/0/type' });
  });
  it.each([['alarm-mode@1', {}], ['security-door@1', { kind: 'lock' }]])('the %s model', (model, extra) => {
    const { document, at } = withSource({ id: 'old', kind: 'model', model, inputs: { entityId: { type: 'literal', value: 'lock.demo_old' }, ...extra } });
    expect(issues(document)).toContainEqual({ code: 'unknown_variant', pointer: `${at}/model` });
  });
  it('the alarm look of a navigation tile', () => {
    const document = corpus('fixture-home-domains');
    document.pages[0].components = [{ id: 'old', title: 'Old', type: 'navigation-tile', layout: { span: 1 }, icon: symbol('shield'),
      props: { selected: 'none', subtitle: { type: 'literal', value: '' }, alarm: { sourceId: 'x', states: [], fallback: look } },
      action: { type: 'push', pageId: document.pages[1].id, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' } }];
    expect(issues(document)).toContainEqual({ code: 'unknown_field', pointer: '/document/pages/0/components/0/props/alarm' });
  });
  it('the built-in alarm style and the capabilities', () => {
    const document = corpus('fixture-home-domains');
    document.pages[0].components = [{ id: 'old', title: 'Old', type: 'state-tile', layout: { span: 1 }, icon: symbol('shield'), binding: { entityId: 'sensor.demo_old', builtIn: 'alarm' }, props: {} }];
    expect(issues(document).map(issue => issue.pointer)).toContain('/document/pages/0/components/0/binding/builtIn');
    for (const id of ['sh.alarm-mode@1', 'sh.alarm-panel@1', 'sh.security-door@1']) expect(supportedCompositionCapabilities).not.toContain(id);
  });
});

describe('the room card of kind air', () => {
  afterEach(cleanup);
  const draw = (state: string) => {
    const document = corpus('fixture-home-domains') as CompositionDocument & J;
    document.dataSources.push({ id: 'demo-fan', kind: 'ha-entity', entityId: { type: 'literal', value: 'fan.demo_card' } });
    document.pages[0].components = [{
      id: 'demo-card', title: 'Demo Fan', type: 'room-card', layout: { span: 1 },
      icon: { type: 'sf-symbol', name: 'fan', rendering: 'canonical', unavailable: 'fallback' },
      binding: { sourceId: 'demo-fan', projection: 'room-state@1' },
      props: { kind: 'air', showState: true, subtitleSourceIds: [], activeStates: [], disabledStates: [], stateLabels: [] },
    }] as never;
    compileCompositionDocument(document);
    const { container } = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: document.pages[0].id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={houseFrom({ states: [{ entityId: 'fan.demo_card', state, name: 'Demo' }] })} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    return container.querySelector<HTMLElement>('[data-sel="node:demo-card"]')!;
  };
  it('still compiles, says its state and fills with its family while on', () => {
    const card = draw('on');
    expect(card.textContent).toContain('Demo Fan');
    expect(card.textContent).toContain('On');
    expect(card.innerHTML).toContain('#006E62');
    cleanup();
    expect(draw('off').innerHTML).not.toContain('#006E62');
  });
});

describe('the generic parts that replaced the climate kind', () => {
  afterEach(cleanup);
  const document = corpus('fixture-home-domains') as CompositionDocument & J;
  const draw = (surface: { kind: 'page' | 'modal'; id: string }, states: J[]) => {
    const { container } = render(<Preview2 document={document} mode="use" surface={surface} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={houseFrom({ states: states.map(state => ({ name: 'Demo', ...state })) as never })} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    return (id: string) => container.querySelector<HTMLElement>(`[data-sel="node:${id}"]`)!;
  };
  it('a range chip reads its helper and fills with the color a second helper holds', () => {
    const range = { entityId: 'input_text.demo_entity_127', state: '68.0°F - 72.9°F' };
    const chip = (states: J[]) => draw({ kind: 'page', id: document.pages[0].id }, states)('hc-chip-2').querySelector<HTMLElement>('.sh-chip')!;
    const colored = chip([range, { entityId: 'input_text.demo_entity_126', state: '#195482' }]);
    expect(colored.textContent).toContain('68.0°F - 72.9°F');
    // The helper's color, scaled as every bound fill is (`fillScale`).
    expect(colored.style.background).toBe('rgb(18, 61, 95)');
    cleanup();
    expect(chip([range]).style.background).toBe('');
  });
  it('a sensor tile cuts to one decimal, adds its own unit and says Unknown or Unavailable, and a vent card says its state', () => {
    const tile = draw({ kind: 'page', id: 'hc-climate-demo-room-1-detail' }, [
      { entityId: 'sensor.demo_entity_274', state: '71.26', unit: '°F' }, { entityId: 'sensor.demo_entity_276', state: '21', unit: '°C' },
      { entityId: 'sensor.demo_entity_278', state: 'unknown', unit: '°F' }, { entityId: 'sensor.demo_entity_280', state: 'unavailable', unit: '°F' },
      { entityId: 'cover.demo_entity_281', state: 'open' },
    ]);
    expect([0, 1, 2, 3, 4].map(at => tile(`hc-climate-demo-room-1-item-${at}`).querySelector('.sh-tile-line')?.textContent)).toEqual(['71.2°F', '21.0°C', 'Unknown', 'Unavailable', 'Open']);
    expect(tile('hc-climate-demo-room-1-item-4').innerHTML).toContain('#3B58B8');
  });
  it('the thermostat model is not one of them', () => {
    expect(document.dataSources.some(source => source.kind === 'model' && source.model === 'climate@1')).toBe(true);
    expect(issues(document)).toEqual([]);
  });
});
