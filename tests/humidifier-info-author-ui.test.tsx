// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDocumentIndex } from '../src/preview2/model';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import {
  HUMIDIFIER_INFO_PROJECTION, STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY,
} from '../src/shared/composition/humidifier-info';
import type { CompositionDocument } from '../src/shared/composition/schema';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import type { Workspace2 } from '../src/workspace2/useWorkspace2';
import firstSlice from './fixtures/composition-first-slice.json';
import { copyOf, voiceIssues } from './support/copy';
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
const generic: J = {
  id: 'readout', title: 'Room status', type: 'status-pill', layout: { span: 1 },
  icon: { type: 'sf-symbol', name: 'sun.max', rendering: 'canonical', unavailable: 'fallback' },
  props: {
    value: { type: 'literal', value: 'Ready' },
    detail: { type: 'literal', value: 'Now' },
    tone: 'neutral',
    unavailableText: 'No reading yet',
  },
  visibleWhen: { type: 'state', sourceId: 'source-entity', path: ['state'], in: ['on'] },
  whenUnknown: 'show',
};
const projected = (shared = false): J => ({
  id: 'readout', title: 'Humidity', type: 'status-pill', layout: { span: 1 },
  icon: { type: 'sf-symbol', name: 'humidity', rendering: 'canonical', unavailable: 'fallback' },
  binding: { projection: HUMIDIFIER_INFO_PROJECTION, sourceId: source.id, info: 'humidity' },
  props: {
    labels: {
      loading: 'Loading humidity', unavailable: 'Humidity unavailable',
      ...(shared ? {} : { tankFault: 'Reinsert tank', waterFault: 'Refill water' }),
    },
    ...(shared ? { faultFeedback: 'shared' } : {}),
  },
  visibleWhen: generic.visibleWhen,
  whenUnknown: 'show',
});
const documentWith = (node: J): CompositionDocument => {
  const document = structuredClone(firstSlice.document) as unknown as J;
  document.pages[0].components = [node];
  document.dataSources = [...document.dataSources, structuredClone(source)];
  return document as CompositionDocument;
};
function inspector(start: CompositionDocument) {
  const updates: CompositionDocument[] = [];
  const seen = { document: start };
  const view = render(<Project.Live document={start} seen={next => { updates.push(next); seen.document = next; }}>{ws => {
    const entry = [...buildDocumentIndex(ws.document!).entries.values()].find(item => item.node?.id === 'readout')!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } } as Workspace2}
      onClose={() => {}} onOpenProject={() => {}} onError={() => {}}/>;
  }}</Project.Live>);
  return { ...view, node: () => seen.document.pages[0].components[0] as J, seen, updates };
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

afterEach(cleanup);

function compileIssues(document: CompositionDocument) {
  try {
    compileCompositionDocument(document);
    return [];
  } catch (error) {
    if (error instanceof CompositionValidationError) return error.issues;
    throw error;
  }
}

describe('Studio authoring for Humidifier Info readouts', () => {
  it('keeps ordinary Readout authoring and Default Tone unchanged', async () => {
    const { container, node } = inspector(documentWith(structuredClone(generic)));
    expect(voiceIssues(screen.getByRole('region', { name: 'Start From' }))).toEqual([]);
    await expect(copyOf(container)).toMatchFileSnapshot('./snapshots/copy/properties-readout.txt');
    expect(screen.getByRole('region', { name: 'Start From' })).toBeTruthy();
    expect(screen.getByText('Value', { selector: '.w2-row-label' })).toBeTruthy();
    expect(screen.getByText('Subtitle', { selector: '.w2-row-label' })).toBeTruthy();
    const tone = screen.getByRole('combobox', { name: 'Tone' }) as HTMLSelectElement;
    expect(tone.value).toBe('neutral');
    fireEvent.change(tone, { target: { value: 'warning' } });
    expect(node().props.tone).toBe('warning');
    expect(node().binding).toBeUndefined();
  });

  it('atomically converts only after a ten-field Humidifier choice and filters sources to existing humidifier@1 models', async () => {
    const start = documentWith(structuredClone(generic));
    const sourceCount = start.dataSources.length;
    const { node, updates, seen } = inspector(start);
    expect(() => compileCompositionDocument(start)).not.toThrow();

    await choose('Preset', 'Humidifier Info');
    expect(node()).toEqual(generic);
    expect(updates).toHaveLength(0);
    const fields = await open('Field');
    const expectedFields = [
      'Output', 'Water', 'Tank', 'Mode', 'Display', 'Warm', 'Humidity', 'Temperature', 'Mist', 'Timer',
    ];
    expect(fields.map(option => option.textContent).filter(text => expectedFields.includes(text ?? ''))).toEqual(expectedFields);
    const timer = fields.find(option => option.textContent === 'Timer')!;
    await act(async () => { fireEvent.pointerDown(timer, { pointerType: 'mouse' }); fireEvent.click(timer); });

    fireEvent.click(screen.getByRole('button', { name: 'Choose a Humidifier' }));
    const list = await screen.findByRole('listbox', { name: 'Models' });
    expect(within(list).getAllByRole('option').map(option => option.getAttribute('data-choice'))).toEqual([source.id]);
    expect(screen.queryByRole('searchbox', { name: 'Search entities' })).toBeNull();
    fireEvent.click(within(list).getByRole('option'));

    expect(updates).toHaveLength(1);
    expect(node()).toEqual({
      id: generic.id, title: generic.title, layout: generic.layout, type: 'status-pill', icon: generic.icon,
      binding: { projection: HUMIDIFIER_INFO_PROJECTION, sourceId: source.id, info: 'timer' },
      props: { labels: {
        loading: 'Loading', unavailable: generic.props.unavailableText,
        tankFault: 'Reinsert the water tank to restore controls.',
        waterFault: 'Refill the tank to restore output controls.',
      } },
      visibleWhen: generic.visibleWhen, whenUnknown: generic.whenUnknown,
    });
    expect(node()).not.toHaveProperty('action');
    expect(node().props).not.toHaveProperty('tone');
    expect(node().props).not.toHaveProperty('value');
    expect(node().props).not.toHaveProperty('detail');
    expect(node().props).not.toHaveProperty('unavailableText');
    expect(seen.document.dataSources).toHaveLength(sourceCount);
    expect(compileCompositionDocument(seen.document).capabilities).toContain(STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY);
  });

  it('edits only the projected source, field, icon, copy and legal feedback grammar', async () => {
    const { container, node, seen } = inspector(documentWith(projected()));
    for (const name of ['Humidifier', 'Copy', 'Feedback']) expect(voiceIssues(screen.getByRole('region', { name }))).toEqual([]);
    await expect(copyOf(container)).toMatchFileSnapshot('./snapshots/copy/properties-readout-humidifier-info.txt');
    expect(screen.queryByRole('region', { name: 'Start From' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Tone' })).toBeNull();
    for (const word of ['Value', 'Subtitle', 'Entity', 'When tapped']) {
      expect(screen.queryByText(word, { selector: '.w2-row-label' })).toBeNull();
    }
    expect(screen.getByRole('region', { name: 'Humidifier' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Copy' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Feedback' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Humidifier' }));
    const models = await screen.findByRole('listbox', { name: 'Models' });
    expect(within(models).getAllByRole('option').map(option => option.getAttribute('data-choice'))).toEqual([source.id]);
    fireEvent.click(within(models).getByRole('option'));
    await choose('Field', 'Temperature');
    expect(node().binding.info).toBe('temperature');

    fireEvent.click(screen.getByRole('button', { name: 'Icon' }));
    const search = await screen.findByRole('searchbox', { name: 'Search icons' });
    fireEvent.change(search, { target: { value: 'thermometer.medium' } });
    const icons = search.closest('.w2-icon-list') as HTMLElement;
    fireEvent.click(within(icons).getAllByRole('button').find(button => button.getAttribute('data-symbol') === 'thermometer.medium')!);
    expect(node().icon.name).toBe('thermometer.medium');

    fireEvent.change(screen.getByLabelText('Loading'), { target: { value: 'Reading humidity' } });
    expect(node().props.labels.loading).toBe('Reading humidity');
    fireEvent.change(screen.getByRole('combobox', { name: 'Feedback' }), { target: { value: 'shared' } });
    expect(node().props.faultFeedback).toBe('shared');
    expect(node().props.labels).toMatchObject({ tankFault: 'Reinsert tank', waterFault: 'Refill water' });
    fireEvent.change(screen.getByLabelText('Water Fault'), { target: { value: '' } });
    expect(node().props.labels).not.toHaveProperty('waterFault');
    expect(compileIssues(seen.document)).toEqual([]);

    fireEvent.change(screen.getByRole('combobox', { name: 'Feedback' }), { target: { value: 'own' } });
    expect(node().props).not.toHaveProperty('faultFeedback');
    expect(node().props.labels.waterFault).toBe('Refill the tank to restore output controls.');
    expect(node()).not.toHaveProperty('action');
    expect(node().props).not.toHaveProperty('tone');
    expect(compileIssues(seen.document)).toEqual([]);
  });
});
