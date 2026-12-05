// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import sample from '../contract/corpus/accept/component-example-humidifier-sheet.json';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { compositionDocumentSchema, compositionNodeSchema } from '../src/shared/composition/schema';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import firstSlice from './fixtures/composition-first-slice.json';
import { Project } from './support/workspace2-surfaces';

afterEach(cleanup);

function documentWithHumidifier() {
  const document = compositionDocumentSchema.parse(firstSlice.document);
  const source = compositionDocumentSchema.parse(sample.document).dataSources.find(item => item.id === 'humidifier-main');
  if (!source) throw new Error('Missing the example Humidifier.');
  document.dataSources.push(source);
  return document;
}

async function select(label: string, option: string) {
  const trigger = screen.getByRole('combobox', { name: label });
  await act(async () => {
    fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' });
    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
  });
  const item = await screen.findByRole('option', { name: option });
  await act(async () => { fireEvent.pointerDown(item, { pointerType: 'mouse' }); fireEvent.click(item); });
}

it('converts a generic Choice after choosing a Humidifier and edits provider-owned options without actions', async () => {
  const start = documentWithHumidifier();
  const option = (id: string) => ({
    id, label: id, selectedWhen: { type: 'compare', left: { type: 'literal', value: '' }, op: 'eq', right: { type: 'literal', value: id } },
    action: { type: 'call-service', domain: 'light', service: 'turn_on' },
  });
  const generic = {
    id: 'authored-choice', title: 'Room fixture selection', type: 'bound-control', layout: { span: 1 },
    props: { kind: 'choice', unavailableText: 'Unavailable', options: ['one', 'two'].map(option) },
  };
  start.pages[0].components = [compositionNodeSchema.parse(generic)];
  let current = start;
  render(<Project.Live document={start} seen={next => { current = next; }}>{ws => {
    const entry = ws.index && [...ws.index.entries.values()].find(item => item.node?.id === generic.id);
    if (!entry) throw new Error('Missing the selected Choice.');
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={vi.fn()}/>;
  }}</Project.Live>);

  await select('Preset', 'Humidifier Mist Presets');
  expect(current.pages[0].components[0]).toEqual(generic);
  fireEvent.click(screen.getByRole('button', { name: 'Choose a Humidifier' }));
  const picker = await screen.findByRole('listbox', { name: 'Models' });
  const models = within(picker).getAllByRole('option');
  expect(models.map(item => item.getAttribute('data-choice'))).toEqual(['humidifier-main']);
  fireEvent.click(models[0]);
  expect(current.pages[0].components[0]).toMatchObject({
    id: generic.id, title: generic.title, type: generic.type, layout: generic.layout,
    binding: { projection: 'humidifier-choice@1', sourceId: 'humidifier-main', command: 'presets' },
  });
  expect(current.dataSources).toEqual(start.dataSources);
  expect(screen.queryByRole('button', { name: 'Fill From an Entity…' })).toBeNull();
  expect(screen.queryByRole('button', { name: /When chosen/ })).toBeNull();
  expect(screen.queryByRole('combobox', { name: 'Kind' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Move Level 5 up' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Label for 5' }), { target: { value: 'Normal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Remove Level 9' }));
  await select('Add Choice', 'Level 7');
  fireEvent.change(screen.getByRole('combobox', { name: 'Feedback' }), { target: { value: 'shared' } });
  const projected = current.pages[0].components[0];
  expect(projected).toMatchObject({ props: { kind: 'choice', faultFeedback: 'shared', options: [
    { value: '5', label: 'Normal' }, { value: '2', label: 'Level 2' }, { value: '8', label: 'Level 8' }, { value: '7', label: 'Level 7' },
  ] } });
  expect(JSON.stringify(projected)).not.toMatch(/"action"|"selectedWhen"|"entityId"/);
  expect(compileCompositionDocument(current).capabilities).toEqual(expect.arrayContaining([
    'sh.bound-humidifier-choice@1', 'sh.humidifier-fault-notice@1',
  ]));
});

it('previews the ordered segmented device face and never emits a service call', () => {
  const document = documentWithHumidifier();
  document.pages[0].components = [{
    id: 'choice-test', title: 'Device Mode', type: 'bound-control', layout: { span: 1 },
    binding: { projection: 'humidifier-choice@1', sourceId: 'humidifier-main', command: 'mode' },
    props: {
      kind: 'choice', options: [{ value: 'Sleep', label: 'Quiet' }, { value: 'Manual', label: 'Manual' }],
      labels: { loading: 'Reading', unavailable: 'Offline', failed: 'Retry', footnote: 'Pick a mode.' },
      faultFeedback: 'shared',
    },
  }];
  const call = vi.fn();
  render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: document.pages[0].id }}
    onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
    overlay={emptyOverlay} onOverlayChange={vi.fn()} onSimulatedCall={call}/>);
  const radios = within(screen.getByRole('radiogroup', { name: 'Device Mode' })).getAllByRole('radio');
  expect(radios.map(radio => radio.textContent)).toEqual(['Quiet', 'Manual']);
  expect(screen.getByText('Pick a mode.')).toBeTruthy();
  fireEvent.click(radios[0]);
  expect(call).not.toHaveBeenCalled();
});
