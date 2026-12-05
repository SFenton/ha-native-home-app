// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDocumentIndex } from '../src/preview2/model';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import { HUMIDIFIER_ACTIVITIES_PROJECTION } from '../src/shared/composition/humidifier-activities';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { withListProvider } from '../src/workspace2/data/ListStates';
import type { Workspace2 } from '../src/workspace2/useWorkspace2';
import firstSlice from './fixtures/composition-first-slice.json';
import { Project } from './support/workspace2-surfaces';

type J = Record<string, any>;
const humidifier = {
  id: 'humidifier-source', kind: 'model', model: 'humidifier@1',
  inputs: {
    id: 'humidifier-demo', title: 'Bedroom Humidifier', applyProfileScriptService: 'demo_apply', setLevelScriptService: 'demo_set',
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
const otherHumidifier = structuredClone(humidifier);
otherHumidifier.id = 'other-humidifier-source';
otherHumidifier.inputs.title = 'Hall Humidifier';
const flow = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/accept/pipeline-upcoming-chores.json'), 'utf8'))
  .document.dataSources.find((source: J) => source.id === 'upcoming');
const labels = {
  providerId: flow.id, loadingText: 'Loading', emptyText: 'Nothing Scheduled',
  unavailableText: 'Unavailable', errorText: "Couldn't Update", staleText: 'Showing earlier activities',
};
const list = (projected = false): J => ({
  id: 'activities', title: 'Activities', type: 'row-collection', layout: { span: 1 },
  props: { ...labels, ...(projected ? { providerId: humidifier.id, projection: HUMIDIFIER_ACTIVITIES_PROJECTION } : {}) },
});
const documentWith = (node: J): CompositionDocument => {
  const document = structuredClone(firstSlice.document) as unknown as J;
  document.pages[0].components = [node];
  document.dataSources = [...document.dataSources, humidifier, otherHumidifier, flow];
  return document as CompositionDocument;
};
function inspector(start: CompositionDocument) {
  const seen = { document: start };
  const view = render(<Project.Live document={start} seen={next => { seen.document = next; }}>{ws => {
    const entry = [...buildDocumentIndex(ws.document!).entries.values()].find(item => item.node?.id === 'activities')!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } } as Workspace2}
      onClose={() => {}} onOpenProject={() => {}} onError={() => {}}/>;
  }}</Project.Live>);
  return { ...view, node: () => seen.document.pages[0].components[0] as J };
}
async function rowsPicker() {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Rows from' })); });
  return screen.findByRole('dialog', { name: 'Rows from' });
}

afterEach(cleanup);

describe('the List inspector Humidifier Activities choice', () => {
  it('offers every compatible Humidifier and atomically owns provider plus projection', async () => {
    const ordinary = list();
    ordinary.props.rowAction = { type: 'back' };
    ordinary.props.refreshable = false;
    const view = inspector(documentWith(ordinary));
    const picker = await rowsPicker();
    const choices = within(picker).getByRole('region', { name: 'Humidifier Activities' });
    expect(within(choices).getAllByRole('button').map(button => button.textContent)).toEqual(['Bedroom Humidifier', 'Hall Humidifier']);
    await act(async () => { fireEvent.click(within(choices).getByRole('button', { name: 'Hall Humidifier' })); });
    expect(view.node().props).toMatchObject({
      providerId: otherHumidifier.id, projection: HUMIDIFIER_ACTIVITIES_PROJECTION,
    });
    expect(view.node().props).not.toHaveProperty('rowAction');
    expect(view.node().props).not.toHaveProperty('refreshable');
  });

  it('clears projection when an ordinary flow is chosen and offers the typed choice only for row-collection', async () => {
    const view = inspector(documentWith(list(true)));
    const picker = await rowsPicker();
    const data = within(picker).getByRole('region', { name: 'Data Flows' });
    await act(async () => { fireEvent.click(within(data).getByRole('button', { name: flow.inputs.title })); });
    expect(view.node().props).not.toHaveProperty('projection');

    cleanup();
    const collection = list();
    collection.type = 'collection';
    collection.props = { providerId: flow.id, template: 'rows', loadingText: 'Loading', emptyText: 'Empty' };
    inspector(documentWith(collection));
    const otherPicker = await rowsPicker();
    expect(within(otherPicker).queryByRole('region', { name: 'Humidifier Activities' })).toBeNull();
  });

  it('clears projection in the same document change for normal provider choices and owns stale list parts for typed choices', () => {
    const document = documentWith(list(true));
    const path = ['pages', 0, 'components', 0];
    const plain = withListProvider(document, path, flow.id);
    expect((plain.pages[0].components[0] as J).props).not.toHaveProperty('projection');

    const stale = structuredClone(document);
    const node = stale.pages[0].components[0] as J;
    node.props.rowAction = { type: 'back' };
    node.props.refreshable = true;
    const projected = withListProvider(stale, path, otherHumidifier.id, HUMIDIFIER_ACTIVITIES_PROJECTION);
    expect((projected.pages[0].components[0] as J).props).not.toHaveProperty('rowAction');
    expect((projected.pages[0].components[0] as J).props).not.toHaveProperty('refreshable');
  });
});

describe('the passive Humidifier Activities preview', () => {
  function preview(node: CompositionNode, statePreview?: { nodeId: string; state: string }) {
    const document = documentWith(node as J);
    const calls: string[] = [];
    const view = render(<Preview2 document={document} mode="edit" surface={{ kind: 'page', id: document.pages[0].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false} house={{}}
      overlay={emptyOverlay} onOverlayChange={vi.fn()} statePreview={statePreview}
      onSimulatedCall={line => calls.push(line)}/>);
    return { ...view, calls };
  }

  it('does not turn missing activity data into a successful empty result or issue a call', () => {
    const view = preview(compositionWithProjection(list(true)));
    expect(view.getByText('Unavailable')).toBeTruthy();
    expect(view.container.querySelectorAll('.sh-skel')).toHaveLength(0);
    expect(view.container.querySelector('[data-projection="humidifier-activities@1"]')?.getAttribute('data-state')).toBe('unavailable');
    expect(view.calls).toEqual([]);
  });

  it('uses explicit Show state injection but preserves the legacy placeholder UI for unprojected rows', () => {
    const projected = preview(compositionWithProjection(list(true)), { nodeId: 'activities', state: 'empty' });
    expect(projected.getByText('Nothing Scheduled')).toBeTruthy();
    projected.unmount();

    const ordinary = preview(compositionWithProjection(list()));
    expect(ordinary.container.querySelectorAll('.sh-skel').length).toBeGreaterThan(0);
    expect(ordinary.queryByText('Unavailable')).toBeNull();
  });
});

function compositionWithProjection(node: J): CompositionNode {
  return node as CompositionNode;
}
