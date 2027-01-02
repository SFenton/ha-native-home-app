import type { CompositionDocument, CompositionNode } from '../../src/shared/composition/schema';
import type { SelectionKey } from '../../src/preview2/model';
import { bedSideTargetDial, newClimateSource, newDialControl, newThermostat, type DialNodeShape, type DialStart } from '../../src/shared/composition/dial-control-edit';
import { templateById, templatePreview } from '../../src/shared/composition/templates';
import { mapctlStory, type MapctlScenario } from '../../src/preview2/fixtures/picture-surface-story';
import { flowOf } from '../../src/preview2/fixtures/wgflow-story';
import { makeMap, tileType, type Made, type MakeContext } from '../../src/workspace2/add/catalog';
import { endOf, insertMade } from '../../src/workspace2/add/insert';
import { houseFrom } from '../../src/preview2/projections';
import home from '../../src/preview2/fixtures/home-domains.json';
import devices from '../../src/preview2/fixtures/device-controls.json';
import gallery from '../../src/preview2/fixtures/logic-gallery.json';
import lamps from '../../tests/fixtures/templates-lamps-set.json';
import repeated from '../../tests/fixtures/templates-repeats.json';

type Loose = Record<string, any>;
/** A chooser with its own list of options. */
export const sceneHouse = () => houseFrom({ states: [{ entityId: 'input_select.demo_scene', name: 'Scene', state: 'Movie', options: ['Day', 'Movie', 'Dinner', 'Night'], attributes: { options: ['Day', 'Movie', 'Dinner', 'Night'] } }] });
const copyOf = (fixture: { document: unknown }) => structuredClone(fixture.document) as CompositionDocument;

/** Home, Security, Climate and Camera: what most stories open. */
export const homeDocument = () => copyOf(home);
/** Nodes of the device fixture that show what the renderer does with an invalid control; a document cannot hold them. */
const INVALID = ['lt-missing', 'lt-c1', 'vac-clear', 'vac-editor'];
/**
 * Settings, vacuum, lights, climate, sprinklers and a remote. The fixture is for the renderer's own tests and puts device controls in module lists, which the
 * contract refuses; here those sections are plain, so every page is one a maker can save.
 */
export function devicesDocument(): CompositionDocument {
  const document = copyOf(devices) as Loose;
  const kept = (nodes: Loose[]): Loose[] => nodes.filter(node => !INVALID.includes(node.id)).map(node => ({
    ...node, ...(node.type === 'section' ? { props: { ...node.props, style: 'plain' } } : {}), ...(node.children ? { children: kept(node.children) } : {}),
  }));
  document.pages = document.pages.map((page: Loose) => ({ ...page, components: kept(page.components) }));
  return document as CompositionDocument;
}
/** One saved template used in two places. */
export const templatesDocument = () => copyOf(lamps);
/** A page with pieces that repeat, for Find Repeated Pieces. */
export const repeatedDocument = () => copyOf(repeated);
/** Three logic templates and an hourly data flow. */
export function flowsDocument(): CompositionDocument {
  const document = copyOf(gallery);
  return { ...document, dataSources: [...document.dataSources, flowOf('hourly', 'Hourly Forecast') as CompositionDocument['dataSources'][number]] };
}

const push = (pageId: string) => ({ type: 'push', pageId, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' });
/**
 * Home with a sheet two levels deep: Home presents `demo_sheet`, whose tile opens `demo_level_a`, whose tile opens `demo_level_b`. `presentation` changes how the
 * sheet is presented (a full-screen modal, a page-width flyout).
 */
export function levelsDocument(presentation: Loose = {}): CompositionDocument {
  const document = homeDocument() as Loose;
  const sample = document.modals[1].components[0].children[0];
  const tileTo = (id: string, title: string, action: object) => ({ ...structuredClone(sample), id, title, action });
  const { presentation: shown, ...surface } = structuredClone(document.modals[0]);
  document.levels = [
    { ...structuredClone(surface), id: 'demo_level_a', title: 'Demo Level A', components: [tileTo('demo_a_to_b', 'Open Level B', push('demo_level_b'))] },
    { ...structuredClone(surface), id: 'demo_level_b', title: 'Demo Level B', components: [] },
  ];
  document.modals.push({ ...surface, id: 'demo_sheet', title: 'Demo Sheet', presentation: { ...shown, ...presentation }, components: [tileTo('demo_sheet_to_a', 'Open Level A', push('demo_level_a'))] });
  document.pages[0].components.unshift(tileTo('demo_open_sheet', 'Open Demo Sheet', { type: 'present', modalId: 'demo_sheet', arguments: {}, ifPresented: 'reject' }));
  return document as CompositionDocument;
}

/** A tile a finger drags to set a cover's position; `live` sends while the finger is down. */
const coverTile = (id: string, title: string, entityId: string, icon: string, styleId: string, live: boolean) => ({
  id, title, type: 'state-tile', layout: { span: 1 }, icon: { type: 'sf-symbol', name: icon, rendering: 'canonical', unavailable: 'fallback' }, binding: { entityId, styleId },
  props: { swipe: {
    axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, value: { type: 'literal', value: 50 }, label: 'position', format: '{value}%', commit: live ? { mode: 'live', intervalMs: 300 } : 'release',
    action: { type: 'call-service', domain: 'cover', service: 'set_cover_position', target: { entity_id: { type: 'literal', value: entityId } }, data: { type: 'object', fields: { position: { type: 'control' } } } },
  } },
});
function coversDocument(...tiles: ReturnType<typeof coverTile>[]): CompositionDocument {
  const document = homeDocument() as Loose;
  document.pages[0].components = tiles;
  return document as CompositionDocument;
}
/** Two blinds that follow a finger: one sends while it moves, one when it lifts. */
export const swipeDocument = () => coversDocument(coverTile('demo_blind_live', 'Live Blind', 'cover.demo_blind_a', 'blinds.horizontal.open', 'blind', true), coverTile('demo_blind_release', 'Blind on Release', 'cover.demo_blind_b', 'blinds.horizontal.open', 'blind', false));
/** One problem that blocks Publish: a garage door that would open while a finger drags. It needs `garageHouse`. */
export const problemDocument = () => coversDocument(coverTile('demo_garage', 'Garage Door', 'cover.demo_garage', 'door.garage.closed', 'garage-door', true));
export const garageHouse = () => houseFrom({ states: [{ entityId: 'cover.demo_garage', name: 'Demo Garage', state: 'closed', deviceClass: 'garage' }] });
/** Everybody is away, for the notice that only shows then. */
export const awayHouse = () => houseFrom({ states: [{ entityId: 'sensor.demo_entity_84', name: 'Home Mode', state: 'Away' }] });

/** The node every catalog story places, so a story can select it. */
export const PLACED = 'placed';
/** `document` with only `made` on its first page. */
function alone(document: CompositionDocument, made: Made, rail = false): CompositionDocument {
  const page = document.pages[0], owner = `page:${page.id}` as SelectionKey;
  let bare = { ...document, pages: [{ ...page, components: [] }, ...document.pages.slice(1)] } as CompositionDocument;
  const node = { ...made.node, id: PLACED } as CompositionNode;
  if (!rail) return insertMade(bare, endOf(bare, owner)!, { ...made, node }).document;
  const held = tileType('status-rail')!.make({ document: bare });
  bare = insertMade(bare, endOf(bare, owner)!, { ...held, node: { ...held.node, id: 'rail' } as CompositionNode }).document;
  return insertMade(bare, endOf(bare, 'node:rail')!, { ...made, node }).document;
}

/** A page holding one thing the Add picker offers, exactly as the picker adds it. `key` is its catalog key (`src/workspace2/add/catalog.ts`). */
export function placedDocument(key: string): CompositionDocument {
  if (key === 'map') return alone(homeDocument(), makeMap('', 'Picture'));
  const type = tileType(key);
  if (!type) throw new Error(`The catalog has no "${key}"`);
  const document = homeDocument();
  const context: MakeContext = { document };
  if (type.templateDefinition) {
    const sample = type.templateDefinition.sample;
    Object.assign(context, { entityId: sample.entityId, name: sample.name, entities: Object.fromEntries(Object.entries(sample.entities ?? {}).map(([id, entity]) => [id, entity.entityId])) });
  }
  switch (type.asks) {
    case 'video': {
      const source = document.dataSources.find(item => item.kind === 'model' && item.model === 'stream@1');
      if (!source) throw new Error('The story document has no video source.');
      Object.assign(context, { sourceId: source.id, name: 'Demo Camera' });
      break;
    }
    default:
      if (key === 'readout' || key === 'row') Object.assign(context, { entityId: 'sensor.demo_temperature', name: 'Temperature' });
      else if (key === 'dropdown') Object.assign(context, { entityId: 'input_select.demo_scene', name: 'Scene' });
      else if (key === 'inline-alert') {
        const made = type.make(context);
        if (made.node.type !== 'inline-alert') throw new Error('The alert catalog entry is not an inline alert.');
        return alone(document, { ...made, node: { ...made.node, props: { ...made.node.props, message: { type: 'literal', value: 'Everyone is away.' } } } });
      } else if (type.domains?.length && !type.templateDefinition) Object.assign(context, { entityId: `${type.domains[0]}.demo_kitchen`, name: 'Kitchen' });
  }
  return alone(document, type.make(context), key === 'status-pill');
}

/** The generic template's own simulated states, with no Home Assistant connection. */
export function templateHouse(key: string) {
  const template = templateById(key);
  if (!template) throw new Error(`The catalog has no template "${key}"`);
  return houseFrom({ states: [...templatePreview(template).states] });
}

/** A page holding a dial as each Start From preset makes it. */
export function dialDocument(start: DialStart): CompositionDocument {
  const document = homeDocument();
  const base = { id: PLACED, title: 'New dial control', layout: { span: 1 } };
  const add = (id: string, model: string, inputs: Loose) => ({ id, kind: 'model', model, inputs }) as unknown as Made['sources'][number];
  const made = (node: unknown, ...sources: Made['sources']): CompositionDocument => alone(document, { node: node as CompositionNode, sources });
  switch (start) {
    case 'blank': case 'one': case 'range': return made(newDialControl(start, base));
    case 'thermostat': return made(newThermostat(base, 'dial-climate'), newClimateSource('dial-climate', 'climate.demo_hall') as unknown as Made['sources'][number]);
    case 'bed': return made(bedSideTargetDial(newDialControl('one', base) as unknown as DialNodeShape, 'dial-bed'), add('dial-bed', 'bedroom-provider@1', { providerId: 'demo-bed', kind: 'bed-side' }));
  }
}

/** The thermostat the preset reads, on and working. */
export const dialHouse = () => houseFrom({ states: [
  { entityId: 'climate.demo_hall', name: 'Demo Hall', state: 'heat', temperature: 70, currentTemperature: 68, hvacAction: 'heating', hvacModes: ['off', 'heat', 'cool'], unit: '°F' },
] });

/** `document` opened on one page, with no tabs over it. */
export const startingAt = (document: CompositionDocument, pageId: string): CompositionDocument =>
  ({ ...document, navigation: { ...document.navigation, tabs: [], initialTabId: null, initialPageId: pageId } });

/** Home with a picture surface and its corner buttons in place of the page. */
export const mapDocument = (scenario: MapctlScenario = 'row-of-three'): CompositionDocument => mapctlStory(homeDocument(), scenario).document;

/** The first guest tile becomes a generic button that calls a demo service; navigation tiles cannot ask first or call services. */
export function serviceDocument(confirmation = false): CompositionDocument {
  const document = homeDocument();
  const replace = (nodes: CompositionNode[]): CompositionNode[] => nodes.map(node => {
    if (node.id === 'hc-home-guest-0') {
      if (node.type !== 'navigation-tile') throw new Error('The story guest tile is no longer a navigation tile.');
      return {
        id: node.id, title: node.title, type: 'primary-button', layout: node.layout,
        icon: { type: 'sf-symbol', name: 'power', rendering: 'canonical', unavailable: 'fallback' }, props: {},
        action: { type: 'call-service', domain: 'light', service: 'toggle', target: { entity_id: { type: 'literal', value: 'light.demo_guest' } },
          ...(confirmation ? { confirmation: { type: 'additional', style: 'alert', title: 'Switch the demo tile?', message: 'Someone may be asleep.', confirmLabel: 'Switch', cancelLabel: 'Cancel', destructive: false } } : {}) },
      };
    }
    if (node.type === 'section' || node.type === 'tile-grid') return { ...node, children: replace(node.children) };
    return node;
  });
  return { ...document, pages: document.pages.map((page, index) => index === 0 ? { ...page, components: replace(page.components) } : page) };
}
/** Home with a question before the first guest button switches. */
export const askDocument = () => serviceDocument(true);

/** A weekly schedule with one of each kind of field an activity can have. */
export function scheduleDocument(): CompositionDocument {
  const document = homeDocument();
  const made = tileType('schedule-editor')!.make({ document });
  const node = made.node as Extract<CompositionNode, { type: 'schedule-editor' }>;
  return alone(document, { ...made, node: { ...node, props: {
    ...node.props, scheduleId: 'demo_heating', scheduleEntityId: 'schedule.demo_heating',
    fields: [
      { key: 'mode', kind: 'choice', label: 'Mode', options: [{ value: 'auto', label: 'Automatic' }, { value: 'heat', label: 'Heat' }, { value: 'cool', label: 'Cool' }], defaultValue: 'heat' },
      { key: 'fan', kind: 'choice', style: 'grid', label: 'Fan', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], defaultValue: 'low' },
      { key: 'target', kind: 'number', style: 'dial', label: 'Target', min: 50, max: 80, step: 1, unit: '°', color: '#ff9500', defaultValue: 68 },
      { key: 'delay', kind: 'number', style: 'stepper', label: 'Delay', min: 0, max: 60, step: 5, unit: ' min', defaultValue: 0 },
      { key: 'quiet', kind: 'boolean', label: 'Quiet', defaultValue: false },
    ],
    summary: [{ template: '{mode:label} to {target}°' }],
  } } });
}
const activity = (id: string, label: string, days: string[], start: string, end: string, target: number) => ({ id, label, days, start, end, mode: 'heat', fan: 'low', target, delay: 0, quiet: false });
/** Two activities, the first of them running. */
export const scheduleHouse = () => houseFrom({ states: [{ entityId: 'schedule.demo_heating', name: 'Demo Heating', state: 'on', attributes: { rule_id: 'morning', activities: [
  activity('morning', 'Morning', ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], '06:30', '09:00', 70), activity('evening', 'Evening', ['saturday', 'sunday'], '17:00', '22:30', 68),
] } }] });
