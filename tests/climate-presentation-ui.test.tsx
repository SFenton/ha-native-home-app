// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { projectNativeState } from '../server/native-home';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { authoredClimateMenus, authoredClimateNotice, newClimateNotice } from '../src/shared/composition/climate-presentation-edit';
import type { ClimateSource } from '../src/shared/composition/climate';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CompositionDocument, CompositionNode, LegacyBoundControlNode } from '../src/shared/composition/schema';
import { compositionSymbol, createCompositionDocument } from '../src/shared/composition/workspace';
import type { NativeState } from '../src/shared/native-state';
import AddPicker from '../src/workspace2/add/AddPicker';
import { endOf } from '../src/workspace2/add/insert';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { Project } from './support/workspace2-surfaces';

afterEach(cleanup);
const source: ClimateSource = { id: 'zone-a', kind: 'model', model: 'climate@1', inputs: {
  entityId: 'climate.demo_a', rangeCommitEntityIds: [], homeAway: {
    modeEntityId: 'sensor.demo_home', reasonEntityId: 'sensor.demo_reason',
    fallbackEntityId: 'binary_sensor.demo_away', vacationEntityId: 'input_boolean.demo_vacation',
  },
} };
const other: ClimateSource = { ...source, id: 'zone-b', inputs: { ...source.inputs, entityId: 'climate.demo_b' } };
const bare: ClimateSource = { ...source, id: 'zone-c', inputs: { entityId: 'climate.demo_c', rangeCommitEntityIds: [] } };
const wrong: ClimateSource = { ...source, id: 'not-a-thermostat', inputs: { ...source.inputs, entityId: 'sensor.demo_zone' } };
const id = { id: 'zone-control', title: 'Zone Control', layout: { span: 1 as const } };
const copy = { hint: 'Zone command', loadingText: 'Reading Zone', unavailableText: 'Zone Offline', errorText: 'Try Again' };
const option = (value: string, label: string) => ({ value, label, icon: 'thermometer', detail: '' });
const menus = { modeLabel: 'Zone Mode', fanLabel: 'Zone Fan',
  modes: [option('off', 'Off'), option('heat', 'Warm'), option('cool', 'Cool')],
  fans: [option('auto', 'Automatic'), option('low', 'Quiet'), option('high', 'High')] };
const hub: Extract<CompositionNode, { type: 'climate-control' }> = {
  ...id, type: 'climate-control', props: { ...copy, kind: 'hub', sourceId: source.id, icon: 'thermometer', hub: menus },
};
const notice: Extract<CompositionNode, { type: 'climate-control' }> = {
  ...id, type: 'climate-control', props: { ...copy, kind: 'notice', sourceId: source.id, icon: 'house',
    notice: { ...newClimateNotice(id, source.id).props.notice, isWarning: true } },
};
const ordinary: LegacyBoundControlNode = { ...id, type: 'bound-control', icon: compositionSymbol('fan'),
  props: { kind: 'choice', unavailableText: 'Offline', options: [{ id: 'old', label: 'Old option',
    selectedWhen: { type: 'state', sourceId: bare.id, path: ['state'], in: ['off'] },
    action: { type: 'call-service', domain: 'climate', service: 'turn_off' },
  }] } };
const doc = (...nodes: CompositionNode[]) => {
  const document = createCompositionDocument('synthetic-climate-presentation');
  document.dataSources = [source, other, bare, wrong];
  document.pages[0].components = nodes;
  return document;
};
const inspector = (start: CompositionDocument) => {
  const seen = { document: start };
  render(<Project.Live document={start} seen={next => { seen.document = next; }}>{ws => {
    const entry = ws.index?.entries.get(`node:${id.id}`);
    if (!entry) throw new Error('Expected the control in the document');
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={vi.fn()}/>;
  }}</Project.Live>);
  return { seen, node: () => seen.document.pages[0].components[0] };
};
const change = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

describe('Studio Climate presentation presets', () => {
  it('waits for a Climate model before replacing ordinary Choice options', async () => {
    const { seen, node } = inspector(doc(ordinary));
    const preset = screen.getByRole('combobox', { name: 'Preset' });
    await act(async () => {
      fireEvent.pointerDown(preset, { button: 0, pointerType: 'mouse' });
      fireEvent.mouseDown(preset);
      fireEvent.click(preset);
    });
    const entry = await screen.findByRole('option', { name: 'Thermostat Menus' });
    await act(async () => { fireEvent.pointerDown(entry, { pointerType: 'mouse' }); fireEvent.click(entry); });
    expect(node()).toEqual(ordinary);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a Thermostat Source' }));
    const models = await screen.findByRole('listbox', { name: 'Models' });
    expect(within(models).getAllByRole('option').map(item => item.textContent)).toEqual(['Climatezone-a', 'Climatezone-b', 'Climatezone-c']);
    fireEvent.click(within(models).getByRole('option', { name: /zone-b/ }));
    expect(node()).toMatchObject({ ...id, icon: ordinary.icon, binding: { projection: 'climate-menus@1', sourceId: other.id } });
    expect(node()).not.toHaveProperty('props.options');
    expect(compileCompositionDocument(seen.document).capabilities).toContain('sh.bound-climate-menus@1');
  });

  it('converts a Hub in one edit and keeps mode and fan options independently configurable', async () => {
    const start = doc(hub), { node, seen } = inspector(start);
    fireEvent.click(screen.getByRole('button', { name: 'Convert to Choice' }));
    expect(node()).toEqual(authoredClimateMenus(hub));
    const mode2 = screen.getByRole('group', { name: 'Mode Option 2' });
    change(within(mode2).getByRole('textbox', { name: 'Label' }), 'Heating');
    fireEvent.click(within(mode2).getByRole('button', { name: 'Move mode option 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove fan option 1' }));
    expect(node()).toMatchObject({ props: { menus: {
      modes: [{ value: 'heat', label: 'Heating' }, { value: 'off' }, { value: 'cool' }],
      fans: [{ value: 'low' }, { value: 'high' }],
    } } });
    fireEvent.click(screen.getByRole('button', { name: 'Thermostat Source' }));
    fireEvent.click(within(await screen.findByRole('listbox', { name: 'Models' })).getByRole('option', { name: /zone-b/ }));
    expect(node()).toMatchObject({ binding: { sourceId: other.id } });
    expect(seen.document.dataSources).toEqual(start.dataSources);
    expect(compileCompositionDocument(seen.document).capabilities).not.toContain('sh.climate-hub@1');
  });

  it('adds an Away Notice only from a compatible model and can convert a legacy notice without rewriting copy', () => {
    const start = doc(), destination = endOf(start, `page:${start.pages[0].id}`);
    if (!destination) throw new Error('Expected a destination');
    const onChoose = vi.fn();
    const picker = render(<AddPicker document={start} destination={destination} onChoose={onChoose} onClose={vi.fn()} onError={vi.fn()}/>);
    fireEvent.click(screen.getByText('Inline Alert'));
    const models = screen.getByRole('group', { name: 'Away Status models' });
    expect(within(models).getAllByRole('button')).toHaveLength(2);
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(within(models).getByRole('button', { name: /zone-b/ }));
    expect(onChoose).toHaveBeenCalledWith({ type: 'inline-alert', made: { sources: [], node:
      expect.objectContaining({ binding: { projection: 'climate-away@1', sourceId: other.id } }) } });
    picker.unmount();
    const { node, seen } = inspector(doc(notice));
    fireEvent.click(screen.getByRole('button', { name: 'Convert to Inline Alert' }));
    expect(node()).toEqual(authoredClimateNotice(notice));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Use Effective Mode' }));
    change(screen.getByRole('textbox', { name: 'No Reason' }), 'Reason is not reported');
    expect(node()).toMatchObject({ props: { notice: { useEffectiveMode: false, reasonFallback: 'Reason is not reported' } } });
    expect(compileCompositionDocument(seen.document).capabilities).toContain('sh.inline-alert-climate-away@1');
  });
});

const entity = (entityId: string, state: string, fields?: Partial<NativeState>): NativeState => ({ entityId, name: entityId, state, ...fields });
function PreviewHarness({ document, states, calls }: { document: CompositionDocument; states: NativeState[]; calls: (summary: string) => void }) {
  const [overlay, onOverlayChange] = useState(emptyOverlay);
  return <Preview2 document={document} mode="use" surface={{ kind: 'page', id: document.pages[0].id }}
    onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
    house={houseFrom({ states })} overlay={overlay} onOverlayChange={onOverlayChange} onSimulatedCall={calls}/>;
}

describe('shared Climate Preview', () => {
  it('filters live options in authored order, simulates typed picks, and keeps a rebind isolated', () => {
    const calls = vi.fn();
    const states = [
      entity('climate.demo_a', 'heat', { hvacModes: ['cool', 'heat'], fanMode: 'auto', fanModes: ['low', 'auto'] }),
      entity('climate.demo_b', 'off', { hvacModes: ['off'] }),
    ];
    const first = authoredClimateMenus(hub);
    const scene = (document: CompositionDocument) => <PreviewHarness document={document} states={states} calls={calls}/>;
    const view = render(scene(doc(first)));
    const button = (name: string) => screen.getByRole('button', { name });
    const options = () => within(screen.getByRole('menu')).getAllByRole('menuitemradio');
    fireEvent.click(button('Zone Mode'));
    expect(options().map(item => item.textContent)).toEqual(['Warm', 'Cool']);
    expect(options()[0].getAttribute('aria-checked')).toBe('true');
    fireEvent.click(options()[1]);
    expect(button('Zone Mode').textContent).toBe('Cool');
    fireEvent.click(button('Zone Fan'));
    expect(options().map(item => item.textContent)).toEqual(['Automatic', 'Quiet']);
    fireEvent.click(options()[1]);
    expect(button('Zone Fan').textContent).toBe('Quiet');
    expect(calls.mock.calls.map(([line]) => line)).toEqual(expect.arrayContaining([
      expect.stringContaining('set hvac mode'), expect.stringContaining('set fan mode'),
    ]));
    fireEvent.click(button('Zone Mode'));
    view.rerender(scene(doc({ ...first, binding: { ...first.binding, sourceId: other.id } })));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button('Zone Mode').textContent).toBe('Off');
    expect(screen.queryByRole('button', { name: 'Zone Fan' })).toBeNull();
  });

  it('shows identical legacy and generic notices with Native’s exact visibility, reason, and vacation priority', () => {
    const projected = authoredClimateNotice(notice);
    const options = projected.props.notice, calls = vi.fn();
    const scenario = (mode: string, away: boolean, reason = 'unknown', vacation = 'off') => [
      entity('climate.demo_a', 'heat', { awayModeActive: away }), entity('sensor.demo_home', mode),
      entity('sensor.demo_reason', reason), entity('binary_sensor.demo_away', 'on'),
      entity('input_boolean.demo_vacation', vacation),
    ];
    const scene = (state: NativeState[], node: CompositionNode = projected) =>
      <PreviewHarness document={doc(node)} states={state} calls={calls}/>;
    const view = render(scene(scenario('Home', true)));
    expect(screen.queryByRole('note')).toBeNull();
    view.rerender(scene(scenario('unknown', false, '  No presence signal  ')));
    const unknown = screen.getByRole('note');
    expect(unknown.textContent).toBe('Unknown Mode:   No presence signal  ');
    expect(unknown.classList.contains('sh-tone-warning')).toBe(true);
    const previously = unknown.outerHTML;
    view.rerender(scene(scenario('unknown', false, '  No presence signal  '), notice));
    expect(screen.getByRole('note').outerHTML).toBe(previously);
    view.rerender(scene(scenario('unavailable', false, '   ')));
    expect(screen.getByRole('note').textContent).toBe(`Unavailable Mode: ${options.reasonFallback}`);
    view.rerender(scene(scenario('Away', false, 'unknown', 'on')));
    expect(screen.getByRole('note').textContent).toBe(options.vacationText);
    view.rerender(scene(scenario('away summer', false)));
    expect(screen.queryByRole('note')).toBeNull();
    expect(calls).not.toHaveBeenCalled();
  });

  it('forwards only a Boolean climate away flag', () => {
    const state = (entity_id: string, flag: unknown) =>
      projectNativeState({ entity_id, state: 'heat', attributes: { away_mode_active: flag, extra: 'unrequested' } });
    expect(state('climate.demo_a', false)).toMatchObject({ awayModeActive: false });
    expect(state('climate.demo_a', false)).not.toHaveProperty('attributes');
    expect(state('climate.demo_a', 'false')).not.toHaveProperty('awayModeActive');
    expect(state('sensor.demo_a', true)).not.toHaveProperty('awayModeActive');
  });
});
