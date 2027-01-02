// @vitest-environment jsdom
// @ts-nocheck
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compositionChildren, compositionNodeSchema, isFlowFormProps, type CompositionDocument, type CompositionNode } from '../src/shared/composition/schema';

import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { NativeForecast } from '../src/shared/native-state';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { Project } from './support/workspace2-surfaces';
import { demoHouse } from '../src/preview2/demo-house';
import { LiveHouse } from '../src/preview2/live-house';
import { hiddenNodeTypes } from '../src/preview2/model';
import { drawnTypes } from '../src/preview2/nodes/registry';
import { createEnvironment, emptyOverlay, houseFrom } from '../src/preview2/projections';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import homeDomains from '../src/preview2/fixtures/home-domains.json';

afterEach(cleanup);
const corpus = path.resolve(__dirname, '../contract/corpus/accept');
const documents = [homeDomains.document as unknown as CompositionDocument, ...readdirSync(corpus).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(path.join(corpus, name), 'utf8')).document as CompositionDocument)];

/** Every node of every type in the fixtures: the first one found, with its document. */
function firstOf(type: string, matches: (node: CompositionNode) => boolean = () => true): { document: CompositionDocument; node: CompositionNode } | undefined {
  for (const document of documents) {
    let node: CompositionNode | undefined;
    const each = (candidate: CompositionNode) => { if (!node && candidate.type === type && matches(candidate)) node = candidate; compositionChildren(candidate).forEach(each); };
    [...document.pages, ...document.modals].forEach(surface => surface.components.forEach(each));
    if (node) return { document, node };
  }
}

const nodeFor = (type: string) => firstOf(type);
function mount(document: CompositionDocument, node: CompositionNode | CompositionNode[], mode: 'edit' | 'use' = 'edit',
  house = demoHouse(document), textScale = 1, live?: LiveHouse) {
  const calls: string[] = [];
  const base = document.pages[0];
  let state = house, nodes = Array.isArray(node) ? node : [node];
  const page = (shown: CompositionNode[]) => ({ ...document, navigation: { ...document.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
    pages: [{ ...base, toolbar: { type: 'inherit' as const }, components: shown }], modals: [] }) as CompositionDocument;
  const preview = () => <Preview2 document={page(nodes)} mode={mode} surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
    house={state} live={live} overlay={emptyOverlay} onOverlayChange={vi.fn()} textScale={textScale} onSimulatedCall={(line: string) => calls.push(line)}/>;
  const mounted = render(preview());
  return {
    ...mounted, calls,
    updateHouse: (next: typeof house) => { state = next; mounted.rerender(preview()); },
    updateNodes: (next: CompositionNode[], shownState = state) => { nodes = next; state = shownState; mounted.rerender(preview()); },
  };
}

function schemaTypes(): string[] { const lazy = (compositionNodeSchema as unknown as { _zod: { def: { getter(): { options: { shape: { type: { value: string } } }[] } } } })._zod.def.getter(); return lazy.options.map(option => option.shape.type.value); }
const mine = ['room-device-control', 'bedroom-control', 'video', 'collection', 'form', 'recipe-part', 'pinned-actions', 'row-collection', 'bootstrap-message'];
describe('node types of the panels, rooms, cameras and records', () => {
  for (const type of mine) {
    it(`draws ${type} from a fixture node, in Edit and Use, and not as a placeholder`, () => {
      const hit = nodeFor(type);
      expect(hit, `a fixture node of type ${type}`).toBeDefined();
      for (const mode of ['edit', 'use'] as const) {
        const { container, unmount } = mount(hit!.document, hit!.node, mode);
        const frame = container.querySelector<HTMLElement>(`[data-sel="node:${hit!.node.id}"]`)!;
        expect(frame.getAttribute('data-type')).toBe(type);
        expect(frame.querySelector('.sh-placeholder'), `${type} in ${mode}`).toBeNull();
        expect(frame.children.length).toBeGreaterThan(0);
        unmount();
      }
    });
  }

  it('draws the bootstrap message with its title and text', () => {
    const hit = firstOf('bootstrap-message')!;
    mount(hit.document, hit.node);
    expect(screen.getByText((hit.node as { title: string }).title)).toBeTruthy();
  });
  it('renders bed-target with the canonical dial and authored scope choices', () => {
    const hit = documents.flatMap(document => document.pages.flatMap(page => page.components))
      .find(node => node.type === 'bedroom-control' && node.props.control === 'bed-target');
    const document = documents.find(candidate => candidate.pages.some(page => page.components.includes(hit!)));
    expect(hit).toBeDefined();
    expect(document).toBeDefined();
    const owned = structuredClone(document!);
    owned.dataSources.push({
      id: 'bedroom-config', kind: 'model', model: 'bedroom-config@1',
      inputs: {
        wakeProviderId: 'wake', environment: { scheduleEntityId: 'sensor.fixture_schedule', householdAwayEntityId: 'sensor.fixture_away',
          wakeLight: { id: 'wake', title: 'Wake', roomTitle: 'Bedroom', statusEntityId: 'sensor.fixture_wake', sources: [] } },
        beds: [{
          providerId: 'synthetic-provider',
          configuration: {
            id: 'bed', title: 'Bed {phase} $&', side: 'left', owner: 'alex', climateEntityId: 'climate.fixture_bed',
            targetLevelEntityId: 'number.fixture_bed_target', schedulePhaseEntityId: 'sensor.fixture_bed_phase',
            hotFlashActiveEntityId: 'input_boolean.fixture_bed_hot_flash',
          },
        }],
      },
    } as never);
    if (hit?.type !== 'bedroom-control' || hit.props.control !== 'bed-target') throw new Error('bed target fixture');
    const node = structuredClone(hit) as Extract<CompositionNode, { type: 'bedroom-control' }> & {
      props: Extract<Extract<CompositionNode, { type: 'bedroom-control' }>['props'], { control: 'bed-target' }>;
    };
    node.props.scope = {
      title: 'Set Bed Temperature',
      message: '{bed} • {phase} • {target}\nTonight changes the current Pod target only. '
        + 'All Nights also becomes the {phase} setting for future nights. '
        + 'Cancel keeps the new target for tonight only.',
      tonightLabel: 'Tonight', allNightsLabel: 'All Nights', cancelLabel: 'Cancel',
      messageFormat: 'bed-scope',
    };
    const bedHouse = (phase: string, power = 'auto') => houseFrom({ states: [
      { entityId: 'climate.fixture_bed', name: 'Bed', state: power, currentTemperature: 90.5, unit: '°F' },
      { entityId: 'number.fixture_bed_target', name: 'Target', state: '3', min: -10, max: 10, step: 1 },
      { entityId: 'sensor.fixture_bed_phase', name: 'Phase', state: phase },
      { entityId: 'input_boolean.fixture_bed_hot_flash', name: 'Hot flash', state: 'off' },
    ] });
    const { container, updateHouse } = mount(owned, node, 'use', bedHouse('asleep'));
    const dial = screen.getByTestId('dial-control');
    expect(dial.querySelector('.sh-dc-readout strong')?.textContent).toBe('+3');
    expect(dial.querySelector('.sh-dc-track')).toBeTruthy();
    expect(dial.querySelector('.sh-dc-trail')).toBeNull();
    expect(screen.getByText('Currently 90.5°F').querySelector('[data-icon="thermometer.medium"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('[data-type="dial-control"]')).toBeNull();
    fireEvent.keyDown(screen.getByTestId('stopper-target'), { key: 'ArrowUp' });
    expect(screen.getByRole('dialog', { name: 'Set Bed Temperature' })).toBeTruthy();
    expect(screen.getByText('Bed {phase} $& • Asleep • +4', { exact: false })).toBeTruthy();
    expect(screen.getByText('Tonight changes the current Pod target only.', { exact: false })).toBeTruthy();
    for (const label of ['Tonight', 'All Nights', 'Cancel']) expect(screen.getByRole('button', { name: label })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Set Bed Temperature' })).toBeNull();

    fireEvent.keyDown(screen.getByTestId('stopper-target'), { key: 'ArrowUp' });
    expect(screen.getByRole('dialog', { name: 'Set Bed Temperature' })).toBeTruthy();
    updateHouse(bedHouse('dawn'));
    expect(screen.queryByRole('dialog', { name: 'Set Bed Temperature' })).toBeNull();
    expect(dial.isConnected).toBe(false);
    expect(screen.getByTestId('dial-control').querySelector('.sh-dc-readout strong')?.textContent).toBe('+3');
    fireEvent.keyDown(screen.getByTestId('stopper-target'), { key: 'ArrowDown' });
    expect(screen.getByRole('dialog', { name: 'Set Bed Temperature' })).toBeTruthy();
    updateHouse(bedHouse('outside'));
    fireEvent.keyDown(screen.getByTestId('stopper-target'), { key: 'ArrowDown' });
    expect(screen.queryByRole('dialog', { name: 'Set Bed Temperature' })).toBeNull();

    updateHouse(bedHouse('outside', 'off'));
    expect(screen.getByTestId('dial-control').querySelector('.sh-dc-readout strong')?.textContent).toBe('OFF');
    expect(screen.getByText('Currently 90.5°F')).toBeTruthy();
  });
  it('previews projected Bed dials with local scope, visibility and no service dispatch', () => {
    const legacy = documents.flatMap(document => document.pages.flatMap(page => page.components))
      .find(node => node.type === 'bedroom-control' && node.props.control === 'bed-target');
    const document = structuredClone(documents.find(candidate => candidate.pages.some(page => page.components.includes(legacy!)))!);
    document.dataSources.push(
      { id: 'bed-left-source', kind: 'model', model: 'bedroom-provider@1',
        inputs: { providerId: 'bed-left-provider', kind: 'bed-side' } },
      { id: 'bed-left-alternate-source', kind: 'model', model: 'bedroom-provider@1',
        inputs: { providerId: 'bed-left-provider', kind: 'bed-side' } },
      { id: 'bed-solo-source', kind: 'model', model: 'bedroom-provider@1',
        inputs: { providerId: 'bed-solo-provider', kind: 'bed-side' } },
      { id: 'bed-solo-visible', kind: 'ha-entity', entityId: { type: 'literal', value: 'input_boolean.demo_solo_visible' } },
      {
        id: 'bedroom-config', kind: 'model', model: 'bedroom-config@1',
        inputs: {
          wakeProviderId: 'wake', environment: { scheduleEntityId: 'sensor.fixture_schedule', householdAwayEntityId: 'sensor.fixture_away',
            wakeLight: { id: 'wake', title: 'Wake', roomTitle: 'Bedroom', statusEntityId: 'sensor.fixture_wake', sources: [] } },
          beds: [
            { providerId: 'bed-left-provider', configuration: {
              id: 'left', title: 'Alex Bed', side: 'left', owner: 'alex', climateEntityId: 'climate.fixture_left',
              targetLevelEntityId: 'number.fixture_left_target', schedulePhaseEntityId: 'sensor.fixture_left_phase',
              hotFlashActiveEntityId: 'input_boolean.fixture_left_hot_flash',
            } },
            { providerId: 'bed-solo-provider', configuration: {
              id: 'solo', title: 'Solo Trip', side: 'right', owner: 'sam', climateEntityId: 'climate.fixture_solo',
              targetLevelEntityId: 'number.fixture_solo_target', schedulePhaseEntityId: 'sensor.fixture_solo_phase',
              hotFlashActiveEntityId: 'input_boolean.fixture_solo_hot_flash',
            } },
          ],
        },
      } as never,
    );
    const bedDial = (id: string, sourceId: string, label: string, visible = false) => ({
      id, title: label, type: 'dial-control', layout: { span: 1 },
      binding: { sourceId, projection: 'bed-side-target@1' },
      props: {
        size: 'modal', stoppers: [{ id: 'target', label: { type: 'literal', value: `${label} target level` } }],
        scope: {
          title: `${label} scope`, message: '{bed} • {phase} • {target}', messageFormat: 'bed-scope',
          tonightLabel: 'Tonight', allNightsLabel: 'All Nights', cancelLabel: 'Cancel',
        },
        unavailableText: `${label} unavailable`, failureText: `Could not set ${label} {value}`,
      },
      a11y: { label: { type: 'literal', value: `${label} target` } },
      ...(visible ? {
        visibleWhen: { type: 'state' as const, sourceId: 'bed-solo-visible', path: ['state'], in: ['on'] },
        whenUnknown: 'hide' as const,
      } : {}),
    } as CompositionNode);
    const left = bedDial('left-projected', 'bed-left-source', 'Alex Bed');
    const solo = bedDial('solo-projected', 'bed-solo-source', 'Solo Trip', true);
    const bedHouse = (leftPhase: string, soloPhase: string, soloPower = 'auto', soloTarget = '2', shown = 'on') => houseFrom({ states: [
      { entityId: 'climate.fixture_left', name: 'Left', state: 'auto', currentTemperature: 90 },
      { entityId: 'number.fixture_left_target', name: 'Left target', state: '3', min: -10, max: 10, step: 1 },
      { entityId: 'sensor.fixture_left_phase', name: 'Left phase', state: leftPhase },
      { entityId: 'input_boolean.fixture_left_hot_flash', name: 'Left hot flash', state: 'off' },
      { entityId: 'climate.fixture_solo', name: 'Solo', state: soloPower, currentTemperature: 91 },
      { entityId: 'number.fixture_solo_target', name: 'Solo target', state: soloTarget, min: -10, max: 10, step: 1 },
      { entityId: 'sensor.fixture_solo_phase', name: 'Solo phase', state: soloPhase },
      { entityId: 'input_boolean.fixture_solo_hot_flash', name: 'Solo hot flash', state: 'off' },
      { entityId: 'input_boolean.demo_solo_visible', name: 'Show Solo', state: shown },
    ] });
    const view = mount(document, [left, solo], 'use', bedHouse('asleep', 'asleep'));
    expect(screen.getAllByTestId('stopper-target')).toHaveLength(2);

    fireEvent.keyDown(screen.getAllByTestId('stopper-target')[0], { key: 'ArrowUp' });
    expect(screen.getByRole('dialog', { name: 'Alex Bed scope' })).toBeTruthy();
    fireEvent.keyDown(screen.getAllByTestId('stopper-target')[1], { key: 'ArrowUp' });
    expect(screen.getByRole('dialog', { name: 'Solo Trip scope' })).toBeTruthy();

    const rebound = structuredClone(left);
    if (rebound.type !== 'dial-control' || !('binding' in rebound)) throw new Error('projected bed fixture');
    rebound.binding.sourceId = 'bed-left-alternate-source';
    view.updateNodes([rebound, solo]);
    expect(screen.queryByRole('dialog', { name: 'Alex Bed scope' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Solo Trip scope' })).toBeTruthy();
    fireEvent.keyDown(screen.getAllByTestId('stopper-target')[0], { key: 'ArrowUp' });
    expect(screen.getByRole('dialog', { name: 'Alex Bed scope' })).toBeTruthy();

    view.updateHouse(bedHouse('dawn', 'asleep'));
    expect(screen.queryByRole('dialog', { name: 'Alex Bed scope' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Solo Trip scope' })).toBeTruthy();
    expect(view.calls).toEqual([]);

    view.updateHouse(bedHouse('dawn', 'outside'));
    expect(screen.queryByRole('dialog', { name: 'Solo Trip scope' })).toBeNull();
    fireEvent.keyDown(screen.getAllByTestId('stopper-target')[1], { key: 'ArrowUp' });
    expect(screen.queryByRole('dialog', { name: 'Solo Trip scope' })).toBeNull();
    expect(view.calls).toEqual([]);

    view.updateHouse(bedHouse('dawn', 'outside', 'off'));
    expect(screen.getAllByTestId('dial-control')[1].getAttribute('data-state')).toBe('read-only');
    expect(screen.getAllByTestId('stopper-target')).toHaveLength(1);
    view.updateHouse(bedHouse('dawn', 'outside', 'auto', 'unavailable'));
    expect(screen.getAllByTestId('dial-control')[1].getAttribute('data-state')).toBe('unavailable');
    expect(screen.getByText('Solo Trip unavailable')).toBeTruthy();
    view.updateHouse(bedHouse('dawn', 'asleep', 'auto', '2', 'off'));
    expect(screen.getAllByTestId('dial-control')).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: 'Solo Trip scope' })).toBeNull();
  });
  it('draws a form field for every field it declares', () => {
    const hit = firstOf('form', node => node.type === 'form' && !isFlowFormProps(node.props))!;
    if (hit.node.type !== 'form' || isFlowFormProps(hit.node.props)) throw new Error('Expected provider form');
    const { container } = mount(hit.document, hit.node);
    expect(container.querySelectorAll('.sh-form-row')).toHaveLength(hit.node.props.fields.length);
  });

  it('draws a flow form interactively instead of substituting provider fields or a fallback', () => {
    const provider = firstOf('form', node => node.type === 'form' && !isFlowFormProps(node.props))!;
    if (provider.node.type !== 'form' || isFlowFormProps(provider.node.props)) throw new Error('Expected provider form');
    const envelope = JSON.parse(readFileSync(path.join(corpus, 'form-flow-minimal.json'), 'utf8'));
    const flow = envelope.document.pages[2].components[0] as CompositionNode;
    if (flow.type !== 'form' || !isFlowFormProps(flow.props)) throw new Error('Expected flow form');
    flow.props.fallback = structuredClone(provider.node.props);
    const view = mount(provider.document, flow);
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeTruthy();
    expect(screen.getByTestId('formflow.primary').textContent).toContain('Continue');
    expect(screen.queryByText(provider.node.props.fields[0].label)).toBeNull();
    expect(screen.queryByText(provider.node.props.saveLabel)).toBeNull();

    view.updateNodes([{ ...flow, id: 'flow-without-fallback', props: { flow: flow.props.flow } }]);
    expect(view.container.querySelector('[data-form-flow-placeholder]')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeTruthy();
    expect(view.container.querySelectorAll('.sh-form-row')).toHaveLength(1);
  });
});

describe('every node type the schema accepts', () => {
  it('is drawn or hidden by the Studio; none falls back to the placeholder', () => {
    const types = schemaTypes();
    expect(types.length).toBeGreaterThan(40);
    // A component reference is expanded into its body by `Children`, so it never reaches the registry.
    expect(types.filter(type => type !== 'component-ref' && !drawnTypes.includes(type) && !hiddenNodeTypes.includes(type))).toEqual([]);
    expect(hiddenNodeTypes.every(type => types.includes(type))).toBe(true);
  });
});
