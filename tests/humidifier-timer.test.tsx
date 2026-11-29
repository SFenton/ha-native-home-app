// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import sample from '../contract/corpus/accept/component-example-humidifier-sheet.json';
import firstSlice from './fixtures/composition-first-slice.json';
import { Project } from './support/workspace2-surfaces';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { compositionDocumentSchema, type HumidifierTimerControlNode } from '../src/shared/composition/schema';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';

afterEach(cleanup);

function fixture() {
  const doc = compositionDocumentSchema.parse(firstSlice.document);
  const source = compositionDocumentSchema.parse(sample.document).dataSources.find(item => item.id === 'humidifier-main');
  if (!source || source.kind !== 'model' || source.model !== 'humidifier@1') throw new Error('Missing the example Humidifier.');
  doc.dataSources.push(source);
  return { doc, source };
}

const timer: HumidifierTimerControlNode = {
  id: 'timer-demo', title: 'Room Timer', type: 'bound-control', layout: { span: 1 },
  binding: { projection: 'humidifier-timer@1', sourceId: 'humidifier-main', command: 'timer' },
  props: { kind: 'stepper', faultFeedback: 'shared',
    labels: { off: 'No Timer', loading: 'Reading', unavailable: 'Offline', failed: 'Try Again' } },
};

it('keeps the provider-owned wire closed and requires its capability and source', () => {
  const { doc } = fixture();
  const withNode = (node: unknown) => ({ ...doc, pages: [{ ...doc.pages[0], components: [node] }, ...doc.pages.slice(1)] });
  expect(compileCompositionDocument(withNode(timer)).capabilities).toEqual(expect.arrayContaining([
    'sh.bound-control@1', 'sh.bound-humidifier-timer@1', 'sh.humidifier-fault-notice@1',
  ]));
  const { binding: _, ...missingBinding } = timer;
  const { faultFeedback: __, ...inline } = timer.props;
  for (const [node, code, path] of [
    [missingBinding, 'missing_required', '/binding'],
    [{ ...timer, action: {} }, 'unknown_field', '/action'],
    [{ ...timer, props: { ...timer.props, range: { min: 0, max: 10, step: 1 } } }, 'unknown_field', '/props/range'],
    [{ ...timer, binding: { ...timer.binding, command: 'start' } }, 'unknown_variant', '/binding/command'],
    [{ ...timer, binding: { ...timer.binding, sourceId: 'absent-source' } }, 'invalid_reference', '/binding/sourceId'],
    [{ ...timer, props: inline }, 'missing_required', '/props/labels/tankFault'],
  ] as const) {
    expect(() => compileCompositionDocument(withNode(node))).toThrow(expect.objectContaining({
      issues: expect.arrayContaining([expect.objectContaining({ code, pointer: `/document/pages/0/components/0${path}` })]),
    }));
  }
});

it('converts a generic Stepper only after choosing the existing Humidifier', async () => {
  const { doc } = fixture();
  const generic = {
    id: timer.id, title: timer.title, type: 'bound-control' as const, layout: timer.layout,
    props: { kind: 'stepper' as const, unavailableText: 'Offline', value: { type: 'literal' as const, value: 0 },
      range: { min: 0, max: 10, step: 1 } },
    action: { type: 'call-service' as const, domain: 'number', service: 'set_value' },
  };
  doc.pages[0].components = [generic];
  let current = doc;
  render(<Project.Live document={doc} seen={next => { current = next; }}>{ws => {
    const entry = ws.index && [...ws.index.entries.values()].find(item => item.node?.id === timer.id);
    if (!entry) throw new Error('Missing the selected Stepper.');
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={vi.fn()} onOpenProject={vi.fn()} onError={vi.fn()}/>;
  }}</Project.Live>);

  const preset = screen.getByRole('combobox', { name: 'Preset' });
  await act(async () => {
    fireEvent.pointerDown(preset, { button: 0, pointerType: 'mouse' }); fireEvent.mouseDown(preset); fireEvent.click(preset);
  });
  const option = await waitFor(() => {
    const listId = screen.getByRole('combobox', { name: 'Preset', expanded: true }).getAttribute('aria-controls');
    const list = document.getElementById(listId ?? '');
    if (!list) throw new Error('The Preset menu is not open.');
    return within(list).getByRole('option', { name: 'Humidifier Timer' });
  });
  await act(async () => { fireEvent.pointerDown(option, { pointerType: 'mouse' }); fireEvent.click(option); });
  expect(current.pages[0].components[0]).toEqual(generic);
  fireEvent.click(screen.getByRole('button', { name: 'Choose a Humidifier' }));
  const choices = within(await screen.findByRole('listbox', { name: 'Models' })).getAllByRole('option');
  expect(choices.map(choice => choice.getAttribute('data-choice'))).toEqual(['humidifier-main']);
  fireEvent.click(choices[0]);
  fireEvent.change(screen.getByRole('textbox', { name: 'Off' }), { target: { value: 'No Timer' } });
  const authored = current.pages[0].components[0];
  expect(authored).toMatchObject({ id: timer.id, title: timer.title, layout: timer.layout, binding: timer.binding,
    props: { kind: 'stepper', labels: { off: 'No Timer', unavailable: 'Offline' } } });
  expect(authored).not.toHaveProperty('action');
  expect(authored).not.toHaveProperty('props.range');
  expect(screen.queryByRole('combobox', { name: 'Kind' })).toBeNull();
  expect(compileCompositionDocument(current).capabilities).toContain('sh.bound-humidifier-timer@1');
});

it('matches both Timer faces across live, off, unavailable, fault, and loading states without dispatch', () => {
  const { doc, source } = fixture();
  const legacy = {
    id: 'legacy-timer', title: 'Legacy Timer', type: 'room-device-control' as const, layout: timer.layout,
    icon: { type: 'sf-symbol' as const, name: 'timer', rendering: 'canonical' as const, unavailable: 'fallback' as const },
    binding: { sourceId: source.id }, props: { control: 'humidifier-timer' as const, family: 'water' as const, options: [],
      labels: { ...timer.props.labels, on: 'On', action: 'Apply', cancel: 'Cancel', footnote: '', sleep: 'Sleep',
        invalidTarget: 'Invalid', highTarget: 'High', tankFault: 'Replace tank', waterFault: 'Refill tank' } },
  };
  const projected = { ...timer, props: { kind: 'stepper' as const, labels: { ...timer.props.labels,
    tankFault: 'Replace tank', waterFault: 'Refill tank' } } };
  doc.pages[0].components = [projected, legacy];
  const house = (power: string, minutes: string, tank: string, water: string) => houseFrom({ states: [
    { entityId: source.inputs.powerEntityId, state: power, name: 'Power' },
    { entityId: source.inputs.timerMinutesEntityId, state: minutes, name: 'Timer' },
    { entityId: source.inputs.timerRemainingEntityId, state: '45', name: 'Remaining' },
    { entityId: source.inputs.tankRemovedEntityId, state: tank, name: 'Tank' },
    { entityId: source.inputs.waterLowEntityId, state: water, name: 'Water' },
  ] });
  const call = vi.fn();
  const preview = (states: ReturnType<typeof house> | object) => <Preview2 document={doc} mode="use" surface={{ kind: 'page', id: doc.pages[0].id }}
    onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
    overlay={emptyOverlay} onOverlayChange={vi.fn()} house={states} onSimulatedCall={call}/>;
  const view = render(preview(house('on', '90.0', 'off', 'off')));
  const expectFaces = (value: string, feedback?: string) => {
    for (const { title } of [projected, legacy]) {
      const face = screen.getByRole('group', { name: title });
      expect(within(face).getByRole('status').textContent).toBe(value);
      expect(within(face).queryByRole('button')).toBeNull();
      expect(face.querySelector('.sh-row-value')?.textContent).toBe(feedback);
      fireEvent.click(face);
    }
  };
  expectFaces('1h 30m');
  view.rerender(preview(house('off', '90', 'off', 'off')));
  expect(screen.queryByRole('group', { name: /Timer/ })).toBeNull();
  view.rerender(preview(house('on', '0', 'off', 'off')));
  expectFaces('No Timer');
  view.rerender(preview(house('on', 'unavailable', 'off', 'off')));
  expectFaces('No Timer', 'Offline');
  view.rerender(preview(house('on', '90', 'on', 'on')));
  expectFaces('1h 30m', 'Replace tank');
  view.rerender(preview({}));
  expectFaces('No Timer', 'Reading');
  expect(call).not.toHaveBeenCalled();
});
