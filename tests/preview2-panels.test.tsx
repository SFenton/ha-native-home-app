// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compositionChildren, compositionNodeSchema, isFlowFormProps, type CompositionDocument, type CompositionNode } from '../src/shared/composition/schema';
import { authoredNavigationGrid } from '../src/shared/composition/navigation-grid';
import { authoredVideo } from '../src/shared/composition/video-edit';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { NativeForecast, NativeWeatherBriefing } from '../src/shared/native-state';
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
/** `camera-video` and `camera-controls` have no fixture of their own; they share the viewer's props. */
function nodeFor(type: string) {
  if (type !== 'camera-video' && type !== 'camera-controls') return firstOf(type);
  const viewer = firstOf('camera-viewer')!;
  const shared = (viewer.node as { props: unknown }).props as { sourceId: string };
  const props = type === 'camera-video' ? { sourceId: shared.sourceId } : (viewer.node as { props: unknown }).props;
  return { document: viewer.document, node: { ...viewer.node, id: `demo_${type}`, type, props } as unknown as CompositionNode };
}
function legacyWeatherPanel(panel: 'hourly' | 'daily'): CompositionNode {
  const found = nodeFor('weather-panel')!.node;
  if (found.type !== 'weather-panel') throw new Error('Expected weather panel');
  return { ...structuredClone(found), id: `legacy-weather-${panel}`, title: panel === 'hourly' ? 'Next 24 Hours' : 'Next Seven Days',
    props: { ...found.props, panel } };
}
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

it('draws formatted current weather in generic Text and distinguishes missing temperature from an unavailable entity', () => {
  const envelope = JSON.parse(readFileSync(path.join(corpus, '../accept/weather-current-text.json'), 'utf8'));
  const document: CompositionDocument = envelope.document;
  const weather = (state: string, temperature?: number) => houseFrom({ states: [
    { entityId: 'weather.demo_forecast', name: 'Forecast', state, temperature },
  ] });
  const view = mount(document, document.pages[2].components, 'use', weather('snowy-rainy', -2.5));
  expect(screen.getByText('-2°')).toBeTruthy();
  expect(screen.getByText('Wintry Mix')).toBeTruthy();
  view.updateHouse(weather('partlycloudy'));
  expect(screen.getByText('--')).toBeTruthy();
  expect(screen.getByText('Partly Cloudy')).toBeTruthy();
  view.updateHouse(weather('unavailable', 72));
  expect(screen.getByText('Weather unavailable')).toBeTruthy();
  expect(screen.queryByText('72°')).toBeNull();
  expect(view.calls).toEqual([]);
});

it('draws supplied legacy Hourly and Daily forecasts from the approved snapshot', () => {
  const document = homeDomains.document as unknown as CompositionDocument;
  const house = (hourlyForecast: NativeForecast[] | undefined, dailyForecast: NativeForecast[] | undefined) => houseFrom({
    timeZone: 'UTC', states: [{ entityId: 'weather.demo_entity_134', name: 'Forecast', state: 'partlycloudy', temperature: 12, unit: '°C', precipitationUnit: 'mm', windSpeedUnit: 'km/h',
      hourlyForecast, dailyForecast }],
  });
  const panels = [legacyWeatherPanel('hourly'), legacyWeatherPanel('daily')];
  const view = mount(document, panels, 'use', house([
    { datetime: '2026-11-24T12:00:00Z', condition: 'sunny', temperature: 12, precipitation: 3.25, precipitationProbability: 45, windSpeed: 0.6 },
    { datetime: '2026-11-24T13:00:00Z', condition: 'partlycloudy', temperature: 14 },
  ], [
    { datetime: '2026-11-24T12:00:00Z', condition: 'rainy', temperature: 18, templow: 8, precipitation: 6, precipitationProbability: 80, windSpeed: 11 },
  ]));

  expect(screen.getByRole('group', { name: 'Now Sunny 12°C' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '1 PM Partly Cloudy 14°C' })).toBeTruthy();
  expect(screen.getByRole('group', { name: /Today Rain H:18°\s+L:8°/ })).toBeTruthy();
  expect(screen.getByText('12°')).toBeTruthy();
  expect(screen.getByText('8°')).toBeTruthy();
  expect(screen.getByText('18°')).toBeTruthy();

  const withMode = (mode: 'precipitation' | 'wind') => panels.map(node => node.type === 'weather-panel'
    ? { ...node, props: { ...node.props, initialMode: mode } } : node);
  view.updateNodes(withMode('precipitation'));
  expect(screen.getByRole('group', { name: 'Now precipitation 45%' })).toBeTruthy();
  expect(screen.getByText('3.25 mm')).toBeTruthy();
  expect(screen.getByRole('group', { name: 'Today precipitation 6 mm 80%' })).toBeTruthy();
  view.updateNodes(withMode('wind'));
  expect(screen.getByRole('group', { name: 'Now wind <1 km/h' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '1 PM wind --' })).toBeTruthy();
  expect(screen.getByRole('group', { name: 'Today wind 11 km/h' })).toBeTruthy();

  const forecasts = (count: number, step: number) => Array.from({ length: count }, (_, index) => ({
    datetime: new Date(Date.UTC(2026, 10, 24, 12) + step * index).toISOString(), condition: 'sunny', temperature: 12,
  }));
  view.updateHouse(house(forecasts(25, 3_600_000), forecasts(8, 86_400_000)));
  expect(within(screen.getByRole('group', { name: 'Next 24 Hours' })).getAllByRole('group')).toHaveLength(24);
  expect(within(screen.getByRole('region', { name: 'Next Seven Days' })).getAllByRole('group')).toHaveLength(7);
  expect(view.calls).toEqual([]);
});

it('keeps legacy forecast placeholders pending and distinguishes missing from empty snapshots', () => {
  const document = homeDomains.document as unknown as CompositionDocument;
  const house = (hourlyForecast: NativeForecast[] | undefined, dailyForecast: NativeForecast[] | undefined) => houseFrom({
    states: [{ entityId: 'weather.demo_entity_134', name: 'Forecast', state: 'partlycloudy', hourlyForecast, dailyForecast }],
  });
  const view = mount(document, [legacyWeatherPanel('hourly'), legacyWeatherPanel('daily')], 'use', {});
  const hourly = screen.getByRole('region', { name: 'Next 24 Hours' });
  const daily = screen.getByRole('region', { name: 'Next Seven Days' });
  expect(within(hourly).getByRole('status').textContent).toBe('Loading forecast');
  expect(within(daily).getByRole('status').textContent).toBe('Loading forecast');
  expect(hourly.querySelectorAll('.sh-wx-hour i').length).toBeGreaterThan(0);
  expect(daily.querySelectorAll('.sh-wx-day i').length).toBeGreaterThan(0);

  view.updateHouse(house(undefined, []));
  expect(within(hourly).getByRole('status').textContent).toBe('Forecast unavailable');
  expect(within(daily).getByRole('status').textContent).toBe('No forecast');
  expect(hourly.querySelectorAll('.sh-wx-hour i')).toHaveLength(0);
  expect(daily.querySelectorAll('.sh-wx-day i')).toHaveLength(0);

  view.updateHouse(house([], undefined));
  expect(within(hourly).getByRole('status').textContent).toBe('No forecast');
  expect(within(daily).getByRole('status').textContent).toBe('Forecast unavailable');
});

it('resolves Summary display and spoken reads from snapshots independently of the briefing icon', () => {
  const { document }: { document: CompositionDocument } = JSON.parse(readFileSync(path.join(corpus, '../accept/weather-summary-current.json'), 'utf8'));
  const briefing: NativeWeatherBriefing = {
    headline: 'Storms', symbol: 'cloud.bolt.rain.fill', symbolRole: 'caution', sentences: ['Rain this afternoon.', 'Dry overnight.'],
  };
  const environment = (night: boolean, sentence = briefing.sentences[0], dailyForecast?: NativeForecast[]) =>
    createEnvironment(document, houseFrom({ states: [
      { entityId: 'sun.demo_sun', name: 'Sun', state: night ? 'below_horizon' : 'above_horizon' },
      { entityId: 'weather.demo_forecast', name: 'Forecast', state: 'partlycloudy', temperature: -2.5, unit: '°C',
        weatherBriefing: { ...briefing, sentences: [sentence, briefing.sentences[1]] }, dailyForecast },
    ] }));
  const day = environment(false), night = environment(true, undefined, [
    { datetime: '2026-11-25T12:00:00Z', condition: 'rainy', temperature: 16.5, templow: -2.5 },
  ]);
  const read = (env: typeof day, field: string) => env.read('weather-demo', [field]);
  expect(read(day, 'summaryCurrentSymbol')).toEqual({ status: 'value', value: 'cloud.sun.fill' });
  expect(read(night, 'summaryCurrentSymbol')).toEqual({ status: 'value', value: 'cloud.moon.fill' });
  expect(read(night, 'summaryTemperatureText')).toEqual({ status: 'value', value: '-2°C' });
  expect(read(night, 'summaryTodayRange')).toEqual({ status: 'value', value: 'H:17°  L:-2°' });
  expect(read(night, 'summaryTodaySpoken')).toEqual({ status: 'value', value: 'Today Rain H:17°  L:-2°' });
  expect(read(day, 'summaryTodaySpoken')).toEqual({ status: 'unavailable' });
  expect(read(night, 'summaryBriefingLine')).toEqual({ status: 'value', value: 'Rain this afternoon.' });
  expect(read(environment(true, "Today's outlook appears once Pirate Weather returns forecast data."), 'summaryBriefingLine')).toEqual({ status: 'unavailable' });
});

it('converts the passive Weather Hero into an editable Section, Stack and Text, with forecast values from the existing snapshot', () => {
  const envelope = JSON.parse(readFileSync(path.join(corpus, '../accept/weather-forecast-hero.json'), 'utf8'));
  const document: CompositionDocument = envelope.document;
  const id = 'weather-hero';
  document.pages[2].components = [{
    id, type: 'weather-panel', title: 'Weather', layout: { span: 1 },
    props: { sourceId: 'weather-demo', panel: 'hero', modes: ['condition'], initialMode: 'condition', highlights: [], compactHours: 6, regularHours: 9,
      labels: { loading: 'Fetching outlook', empty: 'Nothing predicted', stale: 'Saved outlook', error: 'Outlook unavailable', open: 'Open outlook' } },
  }];
  let current = document;
  const inspector = render(<Project.Live document={document} seen={next => { current = next; }}>{ws => {
    const entry = ws.index!.entries.get(`node:${id}`)!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={() => {}} onOpenProject={() => {}} onError={message => { throw Error(message); }}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to Section, Stack and Text' }));
  inspector.unmount();
  const [hero] = current.pages[2].components;
  expect(hero).toMatchObject({ id, type: 'section', props: { header: '', footer: '' },
    children: [{ type: 'stack', props: { align: 'center' }, children: [{ type: 'text' }, { type: 'text' }, { type: 'text' }] }, { type: 'text' }] });
  expect(current.dataSources).toEqual(document.dataSources);
  expect(compileCompositionDocument(current).capabilities).toContain('sh.weather-forecast-reads@1');
  const house = (dailyForecast: NativeForecast[] | undefined, hourlyForecast: NativeForecast[] = []) => houseFrom({ states: [
    { entityId: 'weather.demo_forecast', name: 'Forecast', state: 'partlycloudy', temperature: 61, dailyForecast, hourlyForecast },
  ] });
  const view = mount(current, hero, 'use', {});
  expect(screen.getByText('Fetching outlook')).toBeTruthy();
  view.updateHouse(house([]));
  expect(screen.getByText('Nothing predicted')).toBeTruthy();
  const today = { datetime: '2026-11-25T12:00:00Z', temperature: 72.5, templow: -2.5 };
  view.updateHouse(house([today]));
  expect(screen.getByText('61°')).toBeTruthy();
  expect(screen.getByText('Partly Cloudy')).toBeTruthy();
  expect(screen.getByText(/High: 73°\s+Low: -2°/)).toBeTruthy();
  expect(screen.queryByText('Nothing predicted')).toBeNull();
  view.updateHouse(house(undefined));
  expect(screen.getByText('Outlook unavailable')).toBeTruthy();
  expect(view.calls).toEqual([]);
});

it('converts Weather Briefing atomically and allows the Repeat source to be inspected', () => {
  const envelope = JSON.parse(readFileSync(path.join(corpus, '../accept/weather-briefing-repeat.json'), 'utf8'));
  const document: CompositionDocument = envelope.document;
  const id = 'weather-briefing';
  const visibleWhen = { type: 'exists' as const, value: { type: 'literal' as const, value: true } };
  document.pages[2].components = [{
    id, type: 'weather-panel', title: 'Today', layout: { span: 1 }, visibleWhen,
    props: { sourceId: 'weather-demo', panel: 'briefing', modes: ['condition'], initialMode: 'condition', highlights: [], compactHours: 6, regularHours: 9,
      labels: { loading: 'Fetching outlook', empty: 'Nothing predicted', stale: 'Saved outlook', error: 'Outlook unavailable', open: 'Open outlook' } },
  }];
  let draft = document;
  const inspector = render(<Project.Live document={document} seen={next => { draft = next; }}>{ws => {
    const root = ws.index!.entries.get(`node:${id}`)!;
    const node = root.node;
    const card = node?.type === 'stack' ? node.children[0] : undefined;
    const repeat = card?.type === 'stack' ? card.children.find(child => child.type === 'repeat') : undefined;
    const entry = repeat ? ws.index!.entries.get(`node:${repeat.id}`)! : root;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={() => {}} onOpenProject={() => {}} onError={message => { throw Error(message); }}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to Stack, Symbol, Text and Repeat' }));
  expect(draft.pages[2].components[0]).toMatchObject({ id, type: 'stack', title: 'Today', layout: { span: 1 }, visibleWhen,
    children: [{ children: [{ type: 'stack' }, { type: 'repeat', props: { providerId: 'weather-demo', recordSet: 'weather-briefing', emptyText: 'Nothing predicted' } }] }, { type: 'text' }] });
  expect(draft.dataSources).toEqual(document.dataSources);
  expect(compileCompositionDocument(draft).capabilities).toContain('sh.weather-briefing-reads@1');
  fireEvent.click(screen.getByRole('button', { name: /Repeat over/i }));
  expect(screen.getByRole('button', { name: 'Weather Briefing' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByRole('button', { name: 'Edit Data Flow' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'New Data Flow…' }));
  const [converted] = draft.pages[2].components;
  const card = converted.type === 'stack' ? converted.children[0] : undefined;
  const repeat = card?.type === 'stack' ? card.children.find(node => node.type === 'repeat') : undefined;
  expect(repeat?.props.recordSet).toBeUndefined();
  expect(draft.dataSources.find(source => source.id === repeat?.props.providerId)).toMatchObject({ model: 'pipeline@1' });
  expect(screen.getByRole('button', { name: 'Edit Data Flow' })).toBeTruthy();
  inspector.unmount();
});

it('converts only the selected Summary and previews its loading and ready states from one Weather source', () => {
  const { document }: { document: CompositionDocument } = JSON.parse(readFileSync(path.join(corpus, '../accept/weather-summary-current.json'), 'utf8'));
  const original: CompositionNode = {
    id: 'weather-summary', type: 'weather-panel', title: 'Weather', layout: { span: 1, foldSide: 'leading' },
    visibleWhen: { type: 'exists', value: { type: 'literal', value: true } }, whenUnknown: 'keep',
    action: { type: 'present', modalId: 'modal-swatch', arguments: {}, ifPresented: 'reject' },
    props: { sourceId: 'weather-demo', panel: 'summary', modes: ['condition'], initialMode: 'condition', highlights: [], compactHours: 6, regularHours: 9,
      labels: { loading: 'Fetching hours', empty: 'No hours', stale: 'Saved hours', error: 'Hours unavailable', open: 'Open forecast.' } },
  };
  document.pages[2].components.unshift(original);
  let draft = document;
  const inspector = render(<Project.Live document={document} seen={next => { draft = next; }}>{ws => {
    const entry = ws.index!.entries.get(`node:${original.id}`)!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={() => {}} onOpenProject={() => {}} onError={message => { throw Error(message); }}/>;
  }}</Project.Live>);
  fireEvent.click(screen.getByRole('button', { name: 'Convert to Editable Weather Summary' }));
  inspector.unmount();
  const [summary, ...siblings] = draft.pages[2].components;
  expect(summary).toMatchObject({ id: original.id, title: original.title, layout: original.layout, type: 'stack',
    visibleWhen: original.visibleWhen, whenUnknown: original.whenUnknown, action: original.action,
    children: [{ type: 'stack' }, { type: 'text' }, { type: 'repeat', props: { providerId: 'weather-demo', recordSet: 'weather-hourly' } }] });
  expect(siblings).toEqual(document.pages[2].components.slice(1));
  expect(draft.dataSources).toEqual(document.dataSources);
  expect(draft.modals).toEqual(document.modals);
  expect(compileCompositionDocument(draft).capabilities).toEqual(expect.arrayContaining([
    'sh.repeat-paging-options@1', 'sh.repeat-presentation@1', 'sh.stack-background-action@1',
    'sh.text-ticker-wrap@1', 'sh.weather-hourly-records@1', 'sh.weather-summary-reads@1',
  ]));

  const house = (hourlyForecast: NativeForecast[] | undefined, dailyForecast?: NativeForecast[], weatherBriefing?: NativeWeatherBriefing) =>
    houseFrom({ states: [{ entityId: 'weather.demo_forecast', name: 'Forecast', state: 'partlycloudy', temperature: -2.5,
      unit: '°C', hourlyForecast, dailyForecast, weatherBriefing }] });
  const shown = mount(draft, summary, 'use', {});
  const card = shown.container.querySelector('[data-stack-background]')!;
  expect(screen.getByRole('button', { name: 'Open forecast. Weather Unavailable, --' })).toBeTruthy();
  expect(within(card as HTMLElement).getByRole('status').textContent).toBe('Fetching hours');
  expect(card.querySelectorAll('[data-form="capsule"]')).toHaveLength(72);
  expect(card.querySelectorAll('.sh-stack-divider')).toHaveLength(1);
  expect(screen.queryByRole('group', { name: /^Today / })).toBeNull();

  const datetime = '2026-11-25T12:00:00Z';
  const hours = [{ datetime, condition: 'sunny', temperature: 19 }];
  const today = [{ datetime, condition: 'rainy', temperature: 16.5, templow: -2.5 }];
  shown.updateHouse(house(hours, today, { headline: 'Rain', symbol: 'cloud.rain.fill', symbolRole: 'condition', sentences: ['Rain this afternoon.'] }));
  expect(screen.getByRole('button', { name: 'Open forecast. Partly Cloudy, -2°C' })).toBeTruthy();
  expect(screen.getByText('-2°').closest('[aria-hidden=true]')).toBeTruthy();
  expect(screen.getByRole('group', { name: 'Today Rain H:17° L:-2°' })).toBeTruthy();
  expect(screen.getByRole('group', { name: 'Now Sunny 19°C' })).toBeTruthy();
  expect(screen.getByText('Rain this afternoon.')).toBeTruthy();
  expect(card.querySelectorAll('.sh-stack-divider')).toHaveLength(2);
  expect(screen.queryByText('Fetching hours')).toBeNull();

  shown.updateHouse(house([], []));
  expect(within(card as HTMLElement).getByRole('status').textContent).toBe('No hours');
  expect(card.querySelectorAll('.sh-stack-divider')).toHaveLength(1);
  shown.updateHouse(house(undefined, []));
  expect(within(card as HTMLElement).getByRole('status').textContent).toBe('Unable to load Pirate Weather hourly forecast.');
  expect(shown.calls).toEqual([]);
});

it('renders only a supplied frozen forecast narrative, ordered and read once, without running a flow', () => {
  const envelope = JSON.parse(readFileSync(path.join(corpus, '../accept/weather-briefing-repeat.json'), 'utf8'));
  const document: CompositionDocument = envelope.document;
  const house = (weatherBriefing?: NativeWeatherBriefing) => houseFrom({ states: [{
    entityId: 'weather.demo_forecast', name: 'Forecast', state: 'partlycloudy',
    dailyForecast: [{ datetime: '2026-11-25T12:00:00Z', temperature: 102 }], hourlyForecast: [], weatherBriefing,
  }] });
  const view = mount(document, document.pages[2].components, 'use', house());
  expect(screen.getByRole('heading', { name: 'Partly Cloudy' })).toBeTruthy();
  expect(screen.getByText(/outlook appears once/)).toBeTruthy();
  expect(screen.queryByText('Extreme Heat')).toBeNull();
  const sentences = ['Hot throughout the afternoon.', 'Cooling slowly after sunset.'];
  view.updateHouse(house({ headline: 'Extreme Heat', symbol: 'thermometer.sun.fill', symbolRole: 'alert', sentences }));
  expect(screen.getByRole('heading', { name: 'Extreme Heat' })).toBeTruthy();
  const spoken = screen.getAllByRole('group').filter(element => sentences.includes(element.getAttribute('aria-label') ?? ''));
  expect(spoken.map(element => element.getAttribute('aria-label'))).toEqual(sentences);
  expect(spoken.every(element => element.querySelector('[aria-hidden=true]')?.textContent?.includes('•'))).toBe(true);
  expect(view.container.querySelector('[data-symbol="thermometer.sun.fill"]')?.getAttribute('data-rendering')).toBe('monochrome');
  expect(view.calls).toEqual([]);
});

function hourlyDocument(): CompositionDocument {
  return JSON.parse(readFileSync(path.join(corpus, '../accept/weather-hourly-repeat.json'), 'utf8')).document;
}

it('selects Hourly Weather on a Repeat and lets a Symbol use the text from its current item', () => {
  const document = hourlyDocument();
  const repeat = document.pages[2].components[0];
  if (repeat.type !== 'repeat') throw new Error('Expected hourly Repeat');
  const cell = repeat.children[0];
  if (cell.type !== 'stack') throw new Error('Expected hourly cell');
  const [time, symbol, temperature] = cell.children;
  if (time.type !== 'text' || temperature.type !== 'text' || symbol.type !== 'symbol' || symbol.props.name.type !== 'bound-symbol')
    throw new Error('Expected hourly cell parts');
  repeat.props.recordSet = 'weather-briefing';
  cell.a11y = { element: 'group', role: 'text', label: { type: 'literal', value: 'Forecast' } };
  time.props.value = { type: 'literal', value: 'Now' };
  temperature.props.value = { type: 'literal', value: '--' };
  symbol.props.name.value = { type: 'literal', value: 'cloud.fill' };
  let draft = document;
  let selection = repeat.id;
  const panel = () => <Project.Live document={document} seen={next => { draft = next; }}>{ws => {
    const entry = ws.index!.entries.get(`node:${selection}`)!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } }}
      onClose={() => {}} onOpenProject={() => {}} onError={message => { throw Error(message); }}/>;
  }}</Project.Live>;
  const inspector = render(panel());
  fireEvent.click(screen.getByRole('button', { name: /Repeat over/i }));
  expect(screen.getByRole('button', { name: 'Weather Briefing' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Hourly Weather' }));
  expect(draft.pages[2].components[0]).toMatchObject({ props: { providerId: 'weather-demo', recordSet: 'weather-hourly' } });
  expect(draft.dataSources).toEqual(document.dataSources);

  selection = symbol.id;
  inspector.rerender(panel());
  fireEvent.click(screen.getByTestId('value-field'));
  expect(screen.getByRole('button', { name: "If there's no icon" })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'From' }));
  const group = within(screen.getByRole('region', { name: "This Item's Fields" }));
  expect(group.getAllByRole('button').map(button => button.textContent)).toEqual(['time', 'symbol', 'temperature', 'spoken']);
  fireEvent.click(group.getByRole('button', { name: 'symbol' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(draft.pages[2].components[0]).toMatchObject({ children: [{ children: [
    {}, { props: { name: { type: 'bound-symbol', value: { type: 'item', path: ['symbol'] } } } }, {},
  ] }, {}] });
  expect(compileCompositionDocument(draft).capabilities).toContain('sh.weather-hourly-records@1');
});

it('uses only the live snapshot for hourly phases, local labels and the spoken unit', () => {
  const document = hourlyDocument();
  const live = new LiveHouse();
  const view = mount(document, document.pages[2].components, 'use', {}, 1, live);
  const snapshot = (hourlyForecast?: NativeForecast[], timeZone = 'UTC') => act(() => live.applySnapshot([
    { entityId: 'weather.demo_forecast', name: 'Forecast', state: 'sunny', unit: '°C', hourlyForecast },
  ], undefined, timeZone));
  expect(screen.getByText('Loading hours')).toBeTruthy();
  expect(view.container.querySelector('[data-placeholder]')).not.toBeNull();
  act(() => live.applySnapshot([]));
  expect(screen.getByText('No weather source')).toBeTruthy();
  snapshot(undefined);
  expect(screen.getByText('Hourly forecast failed')).toBeTruthy();
  snapshot([]);
  expect(screen.getByText('No hourly forecast')).toBeTruthy();

  const hours = [
    { datetime: '2026-09-06T01:00:00Z', condition: 'sunny', temperature: -2.5 },
    { datetime: '2026-09-06T02:00:00Z', condition: 'snowy-rainy', temperature: 65 },
    { datetime: 'missing', temperature: 1e100 },
  ];
  snapshot(hours);
  const second = screen.getByRole('group', { name: '2 AM Wintry Mix 65°C' });
  expect(screen.getByRole('group', { name: 'Now Sunny -2°C' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '2h Weather Unavailable --' })).toBeTruthy();
  expect(view.container.querySelector('[data-symbol="cloud.sleet.fill"]')).not.toBeNull();
  snapshot(hours, 'America/Los_Angeles');
  expect(screen.getByRole('group', { name: '7 PM Wintry Mix 65°C' })).toBe(second);
  expect(screen.queryByText('Saved hours')).toBeNull();
  expect(view.calls).toEqual([]);
});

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

function projectedHumidifierDial(control: 'humidifier-mist' | 'humidifier-target') {
  const { document, node } = humidifierDial(control);
  const mist = control === 'humidifier-mist';
  const { action, loading, unavailable, failed, off, sleep, invalidTarget, highTarget, tankFault, waterFault, footnote } = node.props.labels;
  const projected = {
    id: `${node.id}-projected`, title: node.title, type: 'dial-control' as const, layout: node.layout,
    binding: {
      projection: 'humidifier-number@1' as const, sourceId: node.binding.sourceId,
      command: mist ? 'mist' as const : 'target-humidity' as const,
    },
    props: {
      labels: {
        action, loading, unavailable, failed, tankFault, waterFault, footnote,
        ...(mist ? { off, sleep } : { invalidTarget, highTarget }),
      },
      ...(mist ? {} : { presentation: { type: 'section-heading' as const } }),
    },
  } satisfies CompositionNode;
  return { document, node: projected, legacy: node };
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

function humidifierNotice() {
  const { document, node: target } = humidifierDial('humidifier-target');
  const node = structuredClone(target);
  node.id = 'humidifier-fault-notice';
  node.title = 'Humidifier fault';
  node.props.control = 'humidifier-fault-notice';
  delete node.props.options;
  delete node.props.presentation;
  delete node.props.info;
  return { document, node };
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
  it.each([false, true])('draws a camera as a poster and never opens a stream (projected=%s)', (projected) => {
    const hit = nodeFor('camera-viewer')!;
    if (hit.node.type !== 'camera-viewer') throw Error('Expected camera viewer');
    const { container } = mount(hit.document, projected ? authoredVideo(hit.node) : hit.node);
    expect(container.querySelector('video, iframe, img')).toBeNull();
    expect(container.querySelector('.sh-cam-poster')).not.toBeNull();
    expect(container.querySelectorAll('.sh-cam-control').length).toBeGreaterThan(0);
  });
  it.each([false, true])('draws every room as an equal-height tile, 150 wide and at most four across (projected=%s)', (projected) => {
    const hit = firstOf('room-navigation-grid')!;
    const open = structuredClone(hit.document);
    for (const source of open.dataSources) if (source.kind === 'model' && source.model === 'room-navigation@1') source.items.forEach(item => { delete item.visibility; });
    if (hit.node.type !== 'room-navigation-grid') throw Error('Expected a Room Navigation Grid');
    const { container } = mount(open, projected ? authoredNavigationGrid(hit.node) : hit.node);
    const grid = container.querySelector<HTMLElement>('.sh-room-grid')!;
    expect(grid.hasAttribute('data-equal')).toBe(true);
    expect(grid.style.getPropertyValue('--min')).toBe('150px');
    expect(grid.style.getPropertyValue('--max')).toBe('4');
    expect(grid.children.length).toBeGreaterThan(0);
    expect(screen.getByText('Demo A')).toBeTruthy();
  });
  it.each([false, true])('leaves out a room whose visibility source reports another state (projected=%s)', (projected) => {
    const hit = firstOf('room-navigation-grid')!;
    const hidden = structuredClone(hit.document);
    for (const source of hidden.dataSources) if (source.kind === 'model' && source.model === 'room-navigation@1') source.items.forEach(item => { if (item.visibility) item.visibility.states = ['never_this_state']; });
    if (hit.node.type !== 'room-navigation-grid') throw Error('Expected a Room Navigation Grid');
    const { container } = mount(hidden, projected ? authoredNavigationGrid(hit.node) : hit.node);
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
  it('previews both Humidifier dial projections with the legacy face and never dispatches local edits', () => {
    for (const control of ['humidifier-mist', 'humidifier-target'] as const) {
      const { document, node } = projectedHumidifierDial(control);
      const edited = mount(document, node, 'edit', humidifierHouse());
      const editStopper = edited.getByTestId('stopper-value');
      const editStart = editStopper.getAttribute('aria-valuenow');
      fireEvent.keyDown(editStopper, { key: 'ArrowUp' });
      expect(editStopper.getAttribute('aria-valuenow')).toBe(editStart);
      expect(edited.calls).toEqual([]);
      edited.unmount();

      const used = mount(document, node, 'use', humidifierHouse());
      const dial = used.getByTestId('dial-control');
      expect(dial.classList.contains(control === 'humidifier-mist' ? 'sh-dc-modal' : 'sh-dc-compact')).toBe(true);
      expect(dial.textContent).toContain('41% current');
      expect((dial.querySelector('.sh-dc-knob') as SVGElement).style.getPropertyValue('stroke')).toBe('rgb(48 180 220)');
      expect(dial.querySelectorAll('.sh-dc-band')).toHaveLength(control === 'humidifier-mist' ? 0 : 2);
      if (control === 'humidifier-target') expect(used.container.querySelector('.sh-device-section-heading')?.textContent).toBe(node.props.labels.action);
      const stopper = used.getByTestId('stopper-value');
      const start = Number(stopper.getAttribute('aria-valuenow'));
      fireEvent.keyDown(stopper, { key: 'ArrowUp' });
      expect(Number(stopper.getAttribute('aria-valuenow'))).toBe(start + (control === 'humidifier-mist' ? 1 : 5));
      expect(used.calls).toEqual([]);
      used.unmount();
    }

    const { document, node } = projectedHumidifierDial('humidifier-target');
    const unavailable = mount(document, node, 'use', humidifierHouse({ target: 'unavailable' }));
    expect(unavailable.queryByTestId('stopper-value')).toBeNull();
    expect(unavailable.getByTestId('dial-control').getAttribute('data-state')).toBe('unavailable');
    expect(unavailable.calls).toEqual([]);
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
  it('draws one shared humidifier fault only where a notice is authored, while target warnings stay local', () => {
    const { document, node: notice } = humidifierNotice();
    const { node: power } = humidifierPower();
    const { node: target } = humidifierDial('humidifier-target');
    power.props.faultFeedback = 'shared';
    target.props.faultFeedback = 'shared';
    delete power.props.labels.tankFault;
    delete power.props.labels.waterFault;
    delete target.props.labels.tankFault;
    delete target.props.labels.waterFault;
    const view = mount(document, [notice, power, target], 'use', humidifierHouse({ tank: 'on', target: '65' }));
    expect(view.getAllByText('Tank removed')).toHaveLength(1);
    expect(view.getByText('High')).toBeTruthy();
    view.unmount();

    const suppressedOnly = mount(document, [power, target], 'use', humidifierHouse({ tank: 'on', target: '65' }));
    expect(suppressedOnly.queryByText('Tank removed')).toBeNull();
    expect(suppressedOnly.getByText('High')).toBeTruthy();
    suppressedOnly.unmount();

    const legacyPower = humidifierPower().node, legacyTarget = humidifierDial('humidifier-target').node;
    legacyPower.props.presentation = { type: 'capsule' };
    const legacy = mount(document, [legacyPower, legacyTarget], 'use', humidifierHouse({ tank: 'on', target: '65' }));
    expect(legacy.getAllByText('Tank removed')).toHaveLength(2);
    legacy.unmount();
  });
  it('keeps the shared notice passive through loading, no fault, unavailable Power and a missing source', () => {
    const { document, node: notice } = humidifierNotice();
    const view = mount(document, notice, 'use', humidifierHouse({ power: 'off', tank: 'on', water: 'on' }));
    expect(view.getAllByText('Tank removed')).toHaveLength(1);
    view.updateHouse(humidifierHouse({ power: 'off' }));
    expect(view.queryByText('Tank removed')).toBeNull();
    view.updateHouse({});
    expect(view.queryByText('Tank removed')).toBeNull();
    view.updateHouse(humidifierHouse({ power: 'unavailable', tank: 'on' }));
    expect(view.getAllByText('Tank removed')).toHaveLength(1);
    view.unmount();

    notice.binding.sourceId = 'missing-humidifier';
    const missing = mount(document, notice, 'use', humidifierHouse({ tank: 'on' }));
    expect(missing.queryByText('Tank removed')).toBeNull();
  });
  it('preserves opted-in unavailable and missing-target feedback without fabricating shared fault text', () => {
    const { document, node: target } = humidifierDial('humidifier-target');
    target.props.faultFeedback = 'shared';
    delete target.props.labels.tankFault;
    delete target.props.labels.waterFault;
    const view = mount(document, target, 'use', humidifierHouse({ tank: 'on', target: 'unavailable' }));
    expect(view.getByText('Invalid')).toBeTruthy();
    expect(view.queryByText('Tank removed')).toBeNull();
    expect(view.getByTestId('dial-control').getAttribute('data-state')).toBe('unavailable');
    view.unmount();

    const { node: power } = humidifierPower();
    power.props.presentation = { type: 'capsule' };
    power.props.faultFeedback = 'shared';
    const unavailable = mount(document, power, 'use', humidifierHouse({ power: 'unavailable', tank: 'on' }));
    expect(unavailable.getByRole('button', { name: 'Unavailable' })).toBeTruthy();
    expect(unavailable.getAllByText('Unavailable')).toHaveLength(2);
    expect(unavailable.queryByText('Tank removed')).toBeNull();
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
