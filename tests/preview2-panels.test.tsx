// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compositionChildren, compositionNodeSchema, type CompositionDocument, type CompositionNode } from '../src/shared/composition/schema';
import { demoHouse } from '../src/preview2/demo-house';
import { hiddenNodeTypes } from '../src/preview2/model';
import { drawnTypes } from '../src/preview2/nodes/registry';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import homeDomains from '../src/preview2/fixtures/home-domains.json';

afterEach(cleanup);
const corpus = path.resolve(__dirname, '../contract/corpus/accept');
const documents = [homeDomains.document as unknown as CompositionDocument, ...readdirSync(corpus).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(path.join(corpus, name), 'utf8')).document as CompositionDocument)];

/** Every node of every type in the fixtures: the first one found, with its document. */
function firstOf(type: string): { document: CompositionDocument; node: CompositionNode } | undefined {
  for (const document of documents) {
    let node: CompositionNode | undefined;
    const each = (candidate: CompositionNode) => { if (!node && candidate.type === type) node = candidate; compositionChildren(candidate).forEach(each); };
    [...document.pages, ...document.modals].forEach(surface => surface.components.forEach(each));
    if (node) return { document, node };
  }
}
/** `camera-video` and `camera-controls` have no fixture of their own; they share the viewer's props. */
function nodeFor(type: string) {
  if (type !== 'camera-video' && type !== 'camera-controls') return firstOf(type);
  const viewer = firstOf('camera-viewer')!;
  const shared = (viewer.node as { props: unknown }).props as { sourceId: string };
  const props = type === 'camera-video' ? { sourceId: shared.sourceId } : (viewer.node as { props: unknown }).props;
  return { document: viewer.document, node: { ...viewer.node, id: `demo_${type}`, type, props } as unknown as CompositionNode };
}
function mount(document: CompositionDocument, node: CompositionNode, mode: 'edit' | 'use' = 'edit',
  house = demoHouse(document), textScale = 1) {
  const base = document.pages[0];
  const page = { ...document, navigation: { ...document.navigation, tabs: [], initialPageId: base.id, initialTabId: null }, pages: [{ ...base, toolbar: { type: 'inherit' as const }, components: [node] }], modals: [] } as CompositionDocument;
  const preview = (state: typeof house) => <Preview2 document={page} mode={mode} surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
    house={state} overlay={emptyOverlay} onOverlayChange={vi.fn()} textScale={textScale}/>;
  const mounted = render(preview(house));
  return { ...mounted, updateHouse: (state: typeof house) => mounted.rerender(preview(state)) };
}

function humidifierDial(control: 'humidifier-mist' | 'humidifier-target') {
  const envelope = JSON.parse(readFileSync(path.join(corpus, 'component-example-humidifier-sheet.json'), 'utf8'));
  const document = envelope.document as CompositionDocument;
  const component = document.componentLibrary?.[0]?.node;
  if (component?.type !== 'local-tabs') throw new Error('Expected humidifier component');
  const target = component.tabs.flatMap(tab => tab.children)
    .find(node => node.type === 'room-device-control' && node.props.control === 'humidifier-target');
  if (target?.type !== 'room-device-control') throw new Error('Expected humidifier target');
  const node = structuredClone(target);
  node.id = control;
  node.title = control === 'humidifier-mist' ? 'Mist' : 'Target';
  node.props.control = control;
  return { document, node };
}

function humidifierPower() {
  const envelope = JSON.parse(readFileSync(path.join(corpus, 'component-example-humidifier-sheet.json'), 'utf8'));
  const document = envelope.document as CompositionDocument;
  const component = document.componentLibrary?.[0]?.node;
  if (component?.type !== 'local-tabs') throw new Error('Expected humidifier component');
  const node = component.tabs.flatMap(tab => tab.children)
    .find(node => node.type === 'room-device-control' && node.props.control === 'humidifier-power');
  if (node?.type !== 'room-device-control') throw new Error('Expected humidifier power');
  return { document, node: structuredClone(node) };
}

function humidifierHouse(values: Partial<{
  power: string; mode: string; mist: string; target: string; humidity: number; tank: string; water: string;
}> = {}) {
  const current = { power: 'on', mode: 'Target Humidity', mist: '5', target: '50', humidity: 41, tank: 'off', water: 'off', ...values };
  return houseFrom({ states: [
    { entityId: 'switch.example_humidifier_power', name: 'Power', state: current.power },
    { entityId: 'select.example_humidifier_mode', name: 'Mode', state: current.mode },
    { entityId: 'number.example_humidifier_mist', name: 'Mist', state: current.mist },
    { entityId: 'number.example_humidifier_target', name: 'Target', state: current.target },
    { entityId: 'sensor.example_humidifier_humidity', name: 'Humidity', state: String(current.humidity) },
    { entityId: 'binary_sensor.example_humidifier_tank', name: 'Tank', state: current.tank },
    { entityId: 'binary_sensor.example_humidifier_water', name: 'Water', state: current.water },
    { entityId: 'binary_sensor.example_humidifier_running', name: 'Humidifying', state: 'on' },
  ] });
}

const mine = ['weather-panel', 'alarm-panel', 'door-tile', 'room-navigation-grid', 'room-device-control', 'bedroom-control', 'camera-video', 'camera-controls', 'camera-viewer',
  'row-collection', 'collection', 'form', 'recipe-part', 'pinned-actions', 'bootstrap-message'];

/** The `type` literal of every member of `compositionNodeSchema`. */
function schemaTypes(): string[] {
  const lazy = (compositionNodeSchema as unknown as { _zod: { def: { getter(): { options: { shape: { type: { value: string } } }[] } } } })._zod.def.getter();
  return lazy.options.map(option => option.shape.type.value);
}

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

  it('draws the alarm panel in the state its source reports, with the four modes', () => {
    const hit = firstOf('alarm-panel')!;
    const { container } = mount(hit.document, hit.node);
    const modes = container.querySelectorAll('.sh-alarm-mode');
    expect(modes).toHaveLength(hit.node.type === 'alarm-panel' ? hit.node.props.modes.length : 0);
    expect(container.querySelectorAll('.sh-alarm-mode[data-chosen]')).toHaveLength(1);
    expect(container.querySelectorAll('.sh-alarm-mode[data-selected]')).toHaveLength(0);
  });
  it('draws a camera as a poster frame and never opens a stream', () => {
    const hit = nodeFor('camera-viewer')!;
    const { container } = mount(hit.document, hit.node);
    expect(container.querySelector('video, iframe, img')).toBeNull();
    expect(container.querySelector('.sh-cam-poster')).not.toBeNull();
    expect(container.querySelectorAll('.sh-cam-control').length).toBeGreaterThan(0);
  });
  it('draws every room of the navigation source as a tile of an equal-height grid, 150 wide and at most 4 across', () => {
    const hit = firstOf('room-navigation-grid')!;
    const open = structuredClone(hit.document);
    for (const source of open.dataSources) if (source.kind === 'model' && source.model === 'room-navigation@1') source.items.forEach(item => { delete item.visibility; });
    const { container } = mount(open, hit.node);
    const grid = container.querySelector<HTMLElement>('.sh-room-grid')!;
    expect(grid.hasAttribute('data-equal')).toBe(true);
    expect(grid.style.getPropertyValue('--min')).toBe('150px');
    expect(grid.style.getPropertyValue('--max')).toBe('4');
    expect(grid.children.length).toBeGreaterThan(0);
    expect(screen.getByText('Demo A')).toBeTruthy();
  });
  it('leaves out a room whose visibility source reports another state', () => {
    const hit = firstOf('room-navigation-grid')!;
    const hidden = structuredClone(hit.document);
    for (const source of hidden.dataSources) if (source.kind === 'model' && source.model === 'room-navigation@1') source.items.forEach(item => { if (item.visibility) item.visibility.states = ['never_this_state']; });
    const { container } = mount(hidden, hit.node);
    expect(container.querySelector('.sh-room-grid')!.children).toHaveLength(0);
  });
  it('draws the bootstrap message with its title and text', () => {
    const hit = firstOf('bootstrap-message')!;
    mount(hit.document, hit.node);
    expect(screen.getByText((hit.node as { title: string }).title)).toBeTruthy();
  });
  it('draws humidifier mist and humidity on the canonical numeric dial, with source gates and no second face', () => {
    const { document, node: mist } = humidifierDial('humidifier-mist');
    const mistView = mount(document, mist, 'use', humidifierHouse());
    const mistDial = mistView.getByTestId('dial-control');
    expect(mistDial.classList.contains('sh-dc-modal')).toBe(true);
    expect(mistDial.querySelector('.sh-dc-readout strong')?.textContent).toBe('5');
    expect(mistDial.querySelector('[data-numeral-emphasis]')).toBeNull();
    expect(mistDial.querySelectorAll('.sh-dc-band')).toHaveLength(0);
    fireEvent.keyDown(mistView.getByTestId('stopper-value'), { key: 'ArrowUp' });
    expect(mistDial.querySelector('.sh-dc-readout strong')?.textContent).toBe('6');
    mistView.updateHouse(humidifierHouse({ power: 'off', mode: 'Manual' }));
    expect(mistView.getByTestId('dial-control').querySelector('.sh-dc-readout strong')?.textContent).toBe('Off');
    expect(mistView.getByTestId('stopper-value')).toBeTruthy();
    mistView.updateHouse(humidifierHouse({ mode: 'Sleep' }));
    expect(screen.queryByTestId('stopper-value')).toBeNull();
    expect(mistView.getByTestId('dial-control').querySelector('.sh-dc-readout strong')?.textContent).toBe('Sleep');
    mistView.unmount();

    const { document: targetDocument, node: target } = humidifierDial('humidifier-target');
    const targetView = mount(targetDocument, target, 'use', humidifierHouse());
    const targetDial = targetView.getByTestId('dial-control');
    expect(targetDial.classList.contains('sh-dc-compact')).toBe(true);
    expect(targetDial.querySelector('[data-numeral-emphasis="prominent"] strong')?.textContent).toBe('50%');
    expect(targetDial.querySelectorAll('.sh-dc-band')).toHaveLength(2);
    fireEvent.keyDown(targetView.getByTestId('stopper-value'), { key: 'ArrowUp' });
    expect(targetDial.querySelector('.sh-dc-readout strong')?.textContent).toBe('55%');
    targetView.updateHouse(humidifierHouse({ target: '55' }));
    targetView.updateHouse(humidifierHouse({ target: '90' }));
    expect(targetView.getByTestId('dial-control').querySelector('.sh-dc-readout strong')?.textContent).toBe('50%');
    expect(screen.getByText('Invalid')).toBeTruthy();
    targetView.updateHouse(humidifierHouse({ target: 'unavailable' }));
    expect(screen.queryByTestId('stopper-value')).toBeNull();
    expect(targetView.getByTestId('dial-control').getAttribute('data-state')).toBe('unavailable');
    targetView.updateHouse(humidifierHouse({ mode: 'Manual' }));
    expect(screen.queryByTestId('dial-control')).toBeNull();
  });
  it('shows the target section heading only at standard type and moves its support below the AX dial', () => {
    const { document, node } = humidifierDial('humidifier-target');
    node.props.presentation = { type: 'section-heading' };
    node.props.labels.action = 'Target Humidity';
    const standard = mount(document, node, 'use', humidifierHouse(), 1);
    const standardHeading = standard.container.querySelector<HTMLElement>('.sh-device-section-heading')!;
    expect(standardHeading.textContent).toBe('Target Humidity');
    expect(standardHeading.getAttribute('aria-hidden')).toBe('true');
    expect(standard.container.querySelector('.sh-dc-readout small')?.textContent).toBe('Target Humidity');
    expect(standard.container.querySelector('.sh-device-dial-support')).toBeNull();
    standard.unmount();

    const large = mount(document, node, 'use', humidifierHouse(), 1.6);
    expect(large.container.querySelector('.sh-device-section-heading')).toBeNull();
    expect(large.container.querySelector('.sh-dc-readout small')).toBeNull();
    const support = large.container.querySelector<HTMLElement>('.sh-device-dial-support')!;
    expect(support.getAttribute('aria-hidden')).toBe('true');
    expect(support.querySelector('strong')?.textContent).toBe('Target Humidity');
    expect(support.querySelector('span')?.textContent).toBe('41% current');
    expect(large.getAllByRole('slider')).toHaveLength(1);
    expect(large.getByRole('img', { name: /Target, 50%, 41% current/ })).toBeTruthy();
  });
  it('draws the Power presentation as one centered, synthetic button with the live eligibility', () => {
    const { document, node } = humidifierPower();
    node.props.presentation = { type: 'capsule' };
    node.props.labels.on = 'Turn On';
    node.props.labels.off = 'Turn Off';
    const view = mount(document, node, 'use', humidifierHouse());
    const off = view.getByRole('button', { name: 'Turn Off' }) as HTMLButtonElement;
    expect(off.classList.contains('sh-device-power-capsule')).toBe(true);
    expect(off.disabled).toBe(false);
    expect(view.container.querySelector('.sh-switch')).toBeNull();
    fireEvent.click(off);
    expect(view.getByRole('button', { name: 'Turn Off' })).toBe(off);

    view.updateHouse(humidifierHouse({ power: 'off', tank: 'on' }));
    const on = view.getByRole('button', { name: 'Turn On' }) as HTMLButtonElement;
    expect(on.disabled).toBe(true);
    expect(view.getByText('Tank removed')).toBeTruthy();

    view.updateHouse(humidifierHouse({ power: 'on', tank: 'on' }));
    const stop = view.getByRole('button', { name: 'Turn Off' }) as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    expect(view.container.querySelectorAll('.sh-device-power-capsule')).toHaveLength(1);

    view.updateHouse(humidifierHouse({ power: 'unavailable' }));
    const unavailable = view.getByRole('button', { name: 'Unavailable' }) as HTMLButtonElement;
    expect(unavailable.disabled).toBe(true);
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
  it('draws a form field for every field it declares', () => {
    const hit = firstOf('form')!;
    const { container } = mount(hit.document, hit.node);
    expect(container.querySelectorAll('.sh-form-row')).toHaveLength(hit.node.type === 'form' ? hit.node.props.fields.length : -1);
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
