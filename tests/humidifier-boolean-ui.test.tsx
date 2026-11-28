// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDocumentIndex } from '../src/preview2/model';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { HumidifierBooleanCommand } from '../src/shared/composition/humidifier-boolean';
import type { CompositionDocument } from '../src/shared/composition/schema';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import type { Workspace2 } from '../src/workspace2/useWorkspace2';
import firstSlice from './fixtures/composition-first-slice.json';
import { Project } from './support/workspace2-surfaces';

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
const generic = {
  id: 'toggle', title: 'Bedroom Power', type: 'bound-control', layout: { span: 1 },
  icon: { type: 'sf-symbol', name: 'power', rendering: 'canonical', unavailable: 'fallback' },
  props: { kind: 'toggle', surface: 'row', unavailableText: 'Unavailable',
    isOn: { type: 'state', sourceId: 'source-entity', path: ['state'], in: ['on'] } },
  onAction: { type: 'call-service', domain: 'switch', service: 'turn_on' },
  offAction: { type: 'call-service', domain: 'switch', service: 'turn_off' },
};
const documentWith = (node: J, extraSources: J[] = []): CompositionDocument => {
  const document = structuredClone(firstSlice.document) as unknown as J;
  document.pages[0].components = [node];
  document.dataSources = [...document.dataSources, source, ...extraSources];
  return document as CompositionDocument;
};
function inspector(start: CompositionDocument) {
  const seen = { document: start };
  const view = render(<Project.Live document={start} seen={next => { seen.document = next; }}>{ws => {
    const entry = [...buildDocumentIndex(ws.document!).entries.values()].find(item => item.node?.id === 'toggle')!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } } as Workspace2}
      onClose={() => {}} onOpenProject={() => {}} onError={() => {}}/>;
  }}</Project.Live>);
  return { ...view, node: () => seen.document.pages[0].components[0] as J, seen };
}
async function open(name: string) {
  const trigger = screen.getByRole('combobox', { name });
  await act(async () => {
    fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' });
    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
  });
  return screen.findAllByRole('option');
}
async function choose(name: string, option: string) {
  const item = (await open(name)).find(entry => entry.textContent?.startsWith(option));
  if (!item) throw new Error(`No option ${option}`);
  await act(async () => { fireEvent.pointerDown(item, { pointerType: 'mouse' }); fireEvent.click(item); });
}
const states = (values: Partial<{ power: string; mode: string; display: string; tank: string; water: string; scheduling: string }> = {}) => {
  const state = { power: 'on', mode: 'Manual', display: 'off', tank: 'off', water: 'off', scheduling: 'off', ...values };
  return houseFrom({ states: [
    { entityId: 'switch.demo_power', name: 'Power', state: state.power },
    { entityId: 'switch.demo_display', name: 'Display', state: state.display },
    { entityId: 'select.demo_mode', name: 'Mode', state: state.mode },
    { entityId: 'binary_sensor.demo_tank', name: 'Tank', state: state.tank },
    { entityId: 'binary_sensor.demo_water', name: 'Water', state: state.water },
    { entityId: 'input_boolean.demo_enabled', name: 'Schedule master', state: state.scheduling },
  ] });
};
const projected = (command: HumidifierBooleanCommand, capsule = false, shared = false): J => ({
  id: 'toggle', title: command === 'power' ? 'Power' : command === 'display' ? 'Display' : 'Scheduling',
  type: 'bound-control', layout: { span: 1 },
  ...(capsule ? {} : { icon: { type: 'sf-symbol', name: 'humidifier', rendering: 'canonical', unavailable: 'fallback' } }),
  binding: { projection: 'humidifier-boolean@1', sourceId: source.id, command },
  props: {
    kind: 'toggle',
    labels: {
      loading: 'Loading', unavailable: 'Unavailable', failed: "Didn't Respond",
      ...(shared ? {} : { tankFault: 'Tank removed', waterFault: 'Water low' }),
      ...(capsule ? { on: 'Turn On', off: 'Turn Off' } : {}),
    },
    ...(capsule ? { presentation: { type: 'capsule' } } : {}),
    ...(shared ? { faultFeedback: 'shared' } : {}),
  },
});
function preview(node: J, mode: 'edit' | 'use', house = states()) {
  const calls: string[] = [];
  const document = documentWith(node);
  const view = render(<Preview2 document={document} mode={mode} surface={{ kind: 'page', id: document.pages[0].id }}
    onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false} house={house}
    overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={line => calls.push(line)}/>);
  return { ...view, calls };
}

afterEach(cleanup);

describe('the Toggle inspector Humidifier presets', () => {
  it('waits for an explicit existing model choice, then preserves identity and emits the closed capsule wire', async () => {
    const start = documentWith(structuredClone(generic));
    const sourceCount = start.dataSources.length;
    const { node, seen } = inspector(start);
    await choose('Preset', 'Humidifier Power Capsule');
    expect(node()).toEqual(generic);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a Humidifier' }));
    const list = await screen.findByRole('listbox', { name: 'Models' });
    expect(within(list).getAllByRole('option').map(option => option.getAttribute('data-choice'))).toEqual([source.id]);
    fireEvent.click(within(list).getByRole('option'));
    expect(node()).toMatchObject({
      id: generic.id, title: generic.title, layout: generic.layout, type: 'bound-control',
      binding: { projection: 'humidifier-boolean@1', sourceId: source.id, command: 'power' },
      props: { kind: 'toggle', presentation: { type: 'capsule' } },
    });
    expect(node()).not.toHaveProperty('icon');
    expect(node()).not.toHaveProperty('onAction');
    expect(node()).not.toHaveProperty('offAction');
    expect(node().props).not.toHaveProperty('isOn');
    expect(seen.document.dataSources).toHaveLength(sourceCount);
    expect(compileCompositionDocument(seen.document).capabilities).toEqual(expect.arrayContaining([
      'sh.bound-humidifier-boolean@1', 'sh.room-device-presentation@1',
    ]));
    expect(screen.getByText('humidifier-boolean@1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /When turned on/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Only show when/ })).toBeNull();
  });
  it('changes only Presentation in the projected inspector and keeps Display on a switch', async () => {
    const { node } = inspector(documentWith(projected('power', true)));
    fireEvent.change(screen.getByRole('combobox', { name: 'Power' }), { target: { value: 'switch' } });
    expect(node().props).not.toHaveProperty('presentation');
    expect(node().props.labels).not.toHaveProperty('on');
    expect(node().icon.name).toBe('humidifier');
    fireEvent.change(screen.getByRole('combobox', { name: 'Power' }), { target: { value: 'capsule' } });
    expect(node()).not.toHaveProperty('icon');
    expect(node().props.labels).toMatchObject({ on: 'Turn On', off: 'Turn Off' });

    cleanup();
    const display = inspector(documentWith(projected('display')));
    expect(screen.queryByRole('combobox', { name: 'Power' })).toBeNull();
    expect(screen.getByText('Display', { selector: '.w2-row-label' })).toBeTruthy();
    expect(display.node().binding.command).toBe('display');
  });
  it('authors Scheduling only after choosing a Humidifier and keeps it a provider-owned switch', async () => {
    const { node, seen } = inspector(documentWith(structuredClone(generic)));
    await choose('Preset', 'Humidifier Scheduling');
    expect(node()).toEqual(generic);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a Humidifier' }));
    fireEvent.click(within(await screen.findByRole('listbox', { name: 'Models' })).getByRole('option'));
    expect(node()).toMatchObject({
      id: generic.id, title: generic.title, layout: generic.layout,
      binding: { projection: 'humidifier-boolean@1', sourceId: source.id, command: 'scheduling' },
      props: { kind: 'toggle' },
    });
    expect(screen.getByText('Scheduling', { selector: '.w2-row-label' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Power' })).toBeNull();
    expect(node()).not.toHaveProperty('onAction');
    expect(compileCompositionDocument(seen.document).capabilities).toContain('sh.bound-humidifier-scheduling@1');
  });
});

describe('Climate Switch in the generic Toggle', () => {
  const climate = (id: string, entityId: string, tracking = false) => ({ id, kind: 'model', model: 'climate@1',
    inputs: { entityId, rangeCommitEntityIds: [], ...(tracking ? { trackingGate: { selectedEntityId: 'switch.demo_gate' } } : {}) } });
  const sources = [
    climate('economy', 'switch.demo_economy'), climate('tracking', 'input_boolean.demo_tracking', true),
    climate('thermostat', 'climate.demo_thermostat'), climate('weather', 'sensor.demo_weather'),
  ];
  const legacy = { id: generic.id, title: 'Tracking', layout: generic.layout, type: 'climate-control',
    props: { kind: 'toggle', sourceId: 'tracking', icon: 'leaf', hint: 'Save energy',
      loadingText: 'Reading zone', unavailableText: 'No zone', errorText: 'Retry zone' } };
  const authored = { id: legacy.id, title: legacy.title, layout: legacy.layout, type: 'bound-control',
    binding: { projection: 'climate-toggle@1', sourceId: 'tracking' },
    icon: { type: 'sf-symbol', name: 'leaf', rendering: 'canonical', unavailable: 'fallback' },
    props: { kind: 'toggle', hint: 'Save energy', loadingText: 'Reading zone', unavailableText: 'No zone', errorText: 'Retry zone' } };

  it('opts in atomically and only offers model sources that can toggle', async () => {
    const start = { ...generic, visibleWhen: { type: 'state', sourceId: 'source-entity', path: ['state'], in: ['on'] }, whenUnknown: 'hide' };
    const { node, seen } = inspector(documentWith(start, sources));
    await choose('Preset', 'Climate Switch');
    expect(node()).toEqual(start);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a Climate Switch Source' }));
    const picker = await screen.findByRole('listbox', { name: 'Models' });
    expect(within(picker).getAllByRole('option').map(item => item.getAttribute('data-choice'))).toEqual(['economy', 'tracking']);
    fireEvent.click(within(picker).getAllByRole('option')[0]);
    expect(node()).toMatchObject({ id: start.id, title: start.title, icon: start.icon, layout: start.layout,
      visibleWhen: start.visibleWhen, whenUnknown: start.whenUnknown,
      binding: { projection: 'climate-toggle@1', sourceId: 'economy' } });
    expect(node()).not.toHaveProperty('onAction');
    expect(node()).not.toHaveProperty('offAction');
    expect(screen.queryByRole('button', { name: /When turned on/ })).toBeNull();
    expect(compileCompositionDocument(seen.document).capabilities).toContain('sh.bound-climate-toggle@1');
    fireEvent.click(screen.getByRole('button', { name: 'Climate Switch Source' }));
    fireEvent.click(within(await screen.findByRole('listbox', { name: 'Models' })).getAllByRole('option')[1]);
    expect(node().binding.sourceId).toBe('tracking');
    expect(seen.document.dataSources).toEqual(documentWith(start, sources).dataSources);
  });

  it('converts only on request and preserves all authored copy', () => {
    const { node } = inspector(documentWith(legacy, sources));
    expect(node()).toEqual(legacy);
    fireEvent.click(screen.getByRole('button', { name: 'Convert to Toggle' }));
    expect(node()).toEqual(authored);
    expect(screen.getByRole('textbox', { name: 'Failed' })).toHaveProperty('value', 'Retry zone');
  });

  it('previews the typed toggle, refuses when gated, and never interacts in Edit', () => {
    const calls: string[] = [];
    const document = documentWith(authored, sources);
    const fixture = (gate: string) => houseFrom({ states: [
      { entityId: 'input_boolean.demo_tracking', name: 'Tracking', state: 'off' },
      { entityId: 'switch.demo_gate', name: 'Gate', state: gate },
    ] });
    function Demo({ mode, gate }: { mode: 'edit' | 'use'; gate: string }) {
      const [overlay, setOverlay] = useState(emptyOverlay);
      return <Preview2 document={document} mode={mode} surface={{ kind: 'page', id: document.pages[0].id }}
        onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false} house={fixture(gate)}
        overlay={overlay} onOverlayChange={setOverlay} onSimulatedCall={line => calls.push(line)}/>;
    }
    const view = render(<Demo mode="edit" gate="on"/>);
    const toggle = () => screen.getByRole('switch', { name: 'Tracking' });
    expect(toggle()).toHaveProperty('ariaDescription', 'Save energy');
    fireEvent.click(toggle());
    view.rerender(<Demo mode="use" gate="off"/>);
    expect(toggle()).toHaveProperty('disabled', true);
    fireEvent.click(toggle());
    expect(calls).toEqual([]);
    view.rerender(<Demo mode="use" gate="on"/>);
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(calls).toEqual(['Tracking: toggle']);
  });
});

describe('projected Humidifier Preview', () => {
  it('shows the scheduling master even with Power off but cannot enable edits without loaded activities', () => {
    const view = preview(projected('scheduling'), 'use', states({ power: 'off', scheduling: 'on' }));
    const control = view.getByRole('switch', { name: 'Scheduling' });
    expect(control.getAttribute('aria-checked')).toBe('true');
    expect(control).toHaveProperty('disabled', true);
    expect(view.getByText('Unavailable')).toBeTruthy();
    fireEvent.click(control);
    expect(control.getAttribute('aria-checked')).toBe('true');
    expect(view.calls).toEqual([]);
  });
  it('draws the Power capsule as the next action, stays inert in Edit and dispatches nothing in Use', () => {
    const edit = preview(projected('power', true), 'edit', states({ display: 'on' }));
    const before = edit.getByRole('button', { name: 'Turn Off' });
    fireEvent.click(before);
    expect(edit.getByRole('button', { name: 'Turn Off' })).toBeTruthy();
    expect(edit.calls).toEqual([]);
    edit.unmount();

    const use = preview(projected('power', true), 'use', states({ display: 'on' }));
    fireEvent.click(use.getByRole('button', { name: 'Turn Off' }));
    expect(use.getByRole('button', { name: 'Turn On' })).toBeTruthy();
    expect(use.calls).toEqual([]);
  });
  it('hides Display while Power is Off and leaves Sleep, fault and missing display unavailable', () => {
    const off = preview(projected('display'), 'use', states({ power: 'off' }));
    expect(screen.queryByRole('switch', { name: 'Display' })).toBeNull();
    off.unmount();

    const sleep = preview(projected('display'), 'use', states({ mode: 'Sleep', display: 'on' }));
    expect(screen.getByRole('switch', { name: 'Display' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Unavailable')).toBeTruthy();
    sleep.unmount();

    const fault = preview(projected('display'), 'use', states({ display: 'on', tank: 'on' }));
    expect(screen.getByRole('switch', { name: 'Display' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Tank removed')).toBeTruthy();
    fault.unmount();

    const shared = preview(projected('display', false, true), 'use', states({ display: 'on', water: 'on' }));
    expect(screen.getByRole('switch', { name: 'Display' })).toHaveProperty('disabled', true);
    expect(screen.queryByText('Water low')).toBeNull();
    shared.unmount();

    const missing = preview(projected('display'), 'use', houseFrom({ states: [
      { entityId: 'switch.demo_power', name: 'Power', state: 'on' },
      { entityId: 'select.demo_mode', name: 'Mode', state: 'Manual' },
      { entityId: 'binary_sensor.demo_tank', name: 'Tank', state: 'off' },
      { entityId: 'binary_sensor.demo_water', name: 'Water', state: 'off' },
    ] }));
    expect(screen.getByRole('switch', { name: 'Display' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Unavailable')).toBeTruthy();
  });
  it('uses a native switch role for both rows and changes Display only in the local Preview store', () => {
    const power = preview(projected('power'), 'use', states());
    const powerSwitch = power.getByRole('switch', { name: 'Power' });
    expect(powerSwitch.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(powerSwitch);
    expect(powerSwitch.getAttribute('aria-checked')).toBe('false');
    expect(power.calls).toEqual([]);
    power.unmount();

    const display = preview(projected('display'), 'use', states({ display: 'off' }));
    const displaySwitch = display.getByRole('switch', { name: 'Display' });
    fireEvent.click(displaySwitch);
    expect(displaySwitch.getAttribute('aria-checked')).toBe('true');
    expect(display.calls).toEqual([]);
  });
  it('allows a faulted-On Stop but blocks a faulted-Off Start', () => {
    const off = preview(projected('power', true), 'use', states({ power: 'off', tank: 'on' }));
    expect(off.getByRole('button', { name: 'Turn On' })).toHaveProperty('disabled', true);
    expect(off.calls).toEqual([]);
    off.unmount();

    const on = preview(projected('power', true), 'use', states({ power: 'on', tank: 'on' }));
    expect(on.getByRole('button', { name: 'Turn Off' })).toHaveProperty('disabled', false);
    expect(on.getByText('Tank removed')).toBeTruthy();
  });
});
