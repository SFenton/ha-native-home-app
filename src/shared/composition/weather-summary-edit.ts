import type { Operand, Predicate } from './expression';
import type { CompositionNode } from './schema';

type WeatherPanel = Extract<CompositionNode, { type: 'weather-panel' }>;
type Stack = Extract<CompositionNode, { type: 'stack' }>;
type Text = Extract<CompositionNode, { type: 'text' }>;

/** Builds the editable Home card around the same source and sheet action. */
export function authoredWeatherSummary({ props, action, type: _, ...node }: WeatherPanel, newId: (part: string) => string): Stack | undefined {
  if (props.panel !== 'summary' || action?.type !== 'present') return undefined;
  const { sourceId, labels } = props;
  const layout = { span: 1 };
  const space = (name: 'xs' | 's' | 'm' | 'l') => ({ type: 'token' as const, name });
  const zero = { type: 'points' as const, value: 0 };
  const literal = (value: string) => ({ type: 'literal' as const, value });
  const read = (field: string) => ({ type: 'read' as const, from: { type: 'source' as const, sourceId, path: [field] }, as: 'string' as const, missing: 'unavailable' as const });
  const current = (field: string, fallback: string): Operand => ({
    type: 'choose', cases: [{ when: { type: 'state', sourceId, path: ['phase'], in: ['ready'] }, then: read(field) }],
    otherwise: literal(fallback),
  });
  const item = (field: string) => ({ type: 'item' as const, path: [field] });
  const itemText = (field: string) => ({ type: 'expr' as const, value: item(field) });
  const white = { type: 'solid-rgb' as const, red: 255, green: 255, blue: 255 };
  const bodyScale = { points: 17, relativeTo: 'body' } as const;
  const ink = (red: number, green: number, blue: number, alpha: number) => ({ type: 'rgba' as const, red, green, blue, alpha });
  const fallbackSymbol = { type: 'sf-symbol' as const, name: 'cloud.fill', rendering: 'canonical' as const, unavailable: 'fallback' as const };
  const text = (part: string, title: string, properties: Text['props']): Text =>
    ({ id: newId(part), type: 'text', title, layout, props: { ink: white, ...properties } });
  const row = (child: CompositionNode) => ({ children: [child.id], grow: true });
  const wrap = (part: string, title: string, child: Text, a11y: Stack['a11y'] = { element: 'hidden' }): Stack =>
    ({ id: newId(part), type: 'stack', title, layout, a11y, props: { axis: 'vertical', spacing: zero, groups: [row(child)] }, children: [child] });
  const symbol = (part: string, points: number, value: Operand): CompositionNode => ({
    id: newId(part), type: 'symbol', title: 'Condition Symbol', layout, a11y: { element: 'hidden' }, props: {
      name: { type: 'bound-symbol', value, fallback: fallbackSymbol },
      rendering: 'multicolor', size: { points, relativeTo: 'body', maxScale: 2 }, trim: 'leading',
    },
  });

  const unavailable = 'Weather Unavailable';
  const condition = wrap('condition-wrap', 'Condition', text('condition', 'Condition', {
    value: { type: 'expr', value: current('conditionText', unavailable) }, unavailableText: unavailable, style: 'headline', lines: 1, overflow: 'ticker-wrap',
  }));
  const numeral = wrap('numeral-wrap', 'Current Temperature', text('numeral', 'Temperature', {
    value: { type: 'expr', value: current('degreeText', '--') }, unavailableText: '--', style: 'large-title', lines: 1, align: 'end',
    font: { weight: 'thin', digits: 'monospaced', scale: { points: 64, relativeTo: 'large-title', maxPoints: 96 } },
  }));
  const rangeStyle = { style: 'body', lines: 1, font: { digits: 'monospaced', scale: bodyScale }, ink: ink(235, 235, 245, 0.68) } as const;
  const hasToday: Predicate = { type: 'exists', value: read('summaryTodaySpoken') };
  const range: Stack = {
    ...wrap('today', 'Today', text('range', 'High and Low', {
      ...rangeStyle, value: read('summaryTodayRange'), unavailableText: '--',
    }), { element: 'group', role: 'text', label: read('summaryTodaySpoken') }),
    visibleWhen: hasToday, whenUnknown: 'hide',
  };
  const blank: Stack = {
    ...wrap('blank-today', 'Empty Range Space', text('blank', 'Empty Line', {
      ...rangeStyle, value: literal(' '), unavailableText: '--',
    })),
    visibleWhen: { type: 'not', of: hasToday }, whenUnknown: 'show',
  };
  const glyph = symbol('glyph', 40, read('summaryCurrentSymbol'));
  const header: Stack = {
    id: newId('header'), type: 'stack', title: 'Weather Header', layout, children: [glyph, condition, range, blank, numeral],
    props: {
      axis: 'horizontal', align: 'center', spacing: space('m'),
      groups: [{ children: [glyph.id, condition.id, range.id, blank.id], grow: true, spacing: space('xs') }, { children: [numeral.id] }],
      collapse: { to: 'vertical', when: ['accessibility-size', 'overflow'], fits: [range.id], spacing: space('s'),
        groups: [{ children: [glyph.id, numeral.id], distribution: 'spread', align: 'center' }, row(condition), row(range), row(blank)] },
    },
  };
  const briefing: Text = { ...text('briefing', 'Briefing Line', {
    value: read('summaryBriefingLine'), unavailableText: labels.empty, style: 'body', font: { weight: 'regular', scale: bodyScale },
  }), visibleWhen: { type: 'exists', value: read('summaryBriefingLine') }, whenUnknown: 'hide' };
  const hourTime = text('hour-time', 'Time', { value: itemText('time'), unavailableText: '--', style: 'footnote',
    font: { weight: 'semibold', scale: { points: 13, relativeTo: 'footnote' } }, align: 'center' });
  const hourSymbol = symbol('hour-symbol', 22, item('symbol'));
  const hourTemperature = text('hour-temperature', 'Temperature', {
    value: itemText('temperature'), unavailableText: '--', style: 'body',
    font: { weight: 'medium', digits: 'monospaced', scale: bodyScale }, align: 'center', lines: 1,
  });
  const cell: Stack = {
    id: newId('hour'), type: 'stack', title: 'Hour', layout, a11y: { element: 'group', role: 'text', label: itemText('spoken') },
    props: { axis: 'vertical', align: 'center', spacing: space('xs'), padding: { top: space('xs'), bottom: space('xs'), leading: zero, trailing: zero },
      groups: [row(hourTime), { children: [hourSymbol.id] }, row(hourTemperature)] },
    children: [hourTime, hourSymbol, hourTemperature],
  };
  const ghost: Stack = {
    id: newId('placeholder'), type: 'stack', title: 'Loading Hour', layout, a11y: { element: 'hidden' },
    props: { axis: 'vertical', align: 'center', spacing: space('s') },
    children: [[28, 8], [22, 22], [24, 8]].map(([width, height], index) => ({
      id: newId(`placeholder-${index + 1}`), type: 'shape', title: 'Loading Shape', layout,
      props: { form: 'capsule', width, height, fill: ink(255, 255, 255, 0.18) },
    })),
  };
  const pager = '24-hour weather forecast';
  const failure = 'Unable to load Pirate Weather hourly forecast.';
  const hours: CompositionNode = {
    id: newId('hourly'), type: 'repeat', title: 'Hourly Forecast', layout, children: [cell, ghost],
    props: {
      providerId: sourceId, recordSet: 'weather-hourly', axis: 'horizontal', spacing: zero, limit: 24,
      placeholder: { count: 24, presentation: 'decorative' }, cellMinHeight: 80, messageMinHeight: 72,
      messageStyle: 'leading-footnote', stalePresentation: 'hidden',
      loadingText: labels.loading, emptyText: labels.empty, unavailableText: failure, errorText: failure, staleText: labels.stale,
      paging: { compact: Math.max(2, props.compactHours), regular: Math.max(2, props.regularHours), scaleByTextSize: [1, 0.8, 0.5, 0.34],
        minimum: 2, indicator: true, buttons: 'regular-width', sizing: 'window-class', buttonPlacement: 'edges',
        label: pager, previousLabel: `Previous ${pager}`, nextLabel: `Next ${pager}` },
    },
  };

  return {
    ...node, type: 'stack', action, children: [header, briefing, hours],
    a11y: { element: 'group', role: 'button', label: { type: 'expr', value: {
      type: 'format', pattern: '{open} {condition}, {temperature}', args: {
        open: literal(labels.open), temperature: current('summaryTemperatureText', '--'), condition: current('conditionText', unavailable),
      },
    }, fallback: `${labels.open} ${unavailable}, --` } },
    props: {
      axis: 'vertical', spacing: space('m'), actionScope: 'background', surface: { type: 'module', density: 'thin' },
      groups: [row(header), row(briefing), { children: [hours.id], distribution: 'spread' }],
      padding: { top: space('l'), bottom: space('l'), leading: space('l'), trailing: space('l') },
      dividers: { width: 1, ink: { type: 'solid-appearance', light: ink(60, 60, 67, 0.29), dark: ink(255, 255, 255, 0.14) } },
    },
  };
}
