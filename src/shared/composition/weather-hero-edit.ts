import type { CompositionNode, Predicate } from './schema';

type WeatherPanel = Extract<CompositionNode, { type: 'weather-panel' }>;
type Section = Extract<CompositionNode, { type: 'section' }>;
type Text = Extract<CompositionNode, { type: 'text' }>;

/** The independent forecast notice used under a passive weather panel. */
export function weatherForecastNotice(id: string, { sourceId, labels }: WeatherPanel['props']): Text {
  const status = (...inStates: string[]): Predicate => ({ type: 'state', sourceId, path: ['forecastStatus'], in: inStates });
  const states = ['loading', 'empty', 'stale', 'error'] as const;
  const literal = (value: string) => ({ type: 'literal' as const, value });
  return { id, type: 'text', title: 'Forecast Status', layout: { span: 1 }, props: {
    value: { type: 'expr', value: { type: 'choose', cases: states.map(state => ({ when: status(state), then: literal(labels[state]) })),
      otherwise: literal('') } },
    style: 'subheadline', font: { scale: { points: 15, relativeTo: 'subheadline' } }, unavailableText: labels.error,
    ink: { type: 'rgba', red: 255, green: 255, blue: 255, alpha: 0.85 },
  }, visibleWhen: status(...states) };
}

/** Replaces only the passive Hero; its values still come from the original Weather source. */
export function authoredWeatherHero({ props, action, type: _, ...node }: WeatherPanel, newId: (part: string) => string): Section | undefined {
  if (props.panel !== 'hero' || action) return undefined;
  const { sourceId } = props;
  const literal = (value: string) => ({ type: 'literal' as const, value });
  const read = (field: string) => ({ type: 'read' as const, from: { type: 'source' as const, sourceId, path: [field] }, as: 'string' as const, missing: 'unavailable' as const });
  const current = (field: string, fallback: string): Text['props']['value'] => ({
    type: 'expr', value: { type: 'choose', cases: [{
      when: { type: 'state', sourceId, path: ['phase'], in: ['ready'] }, then: read(field),
    }], otherwise: literal(fallback) }, fallback,
  });
  const space = (name: 'xs' | 'm') => ({ type: 'token' as const, name });
  const zero = { type: 'points' as const, value: 0 };
  const scale = (points: number, relativeTo: 'large-title' | 'title3' | 'subheadline') => ({ points, relativeTo });
  const white = { type: 'solid-rgb' as const, red: 255, green: 255, blue: 255 };
  const secondary = { ...white, type: 'rgba' as const, alpha: 0.85 };
  const text = (part: string, title: string, properties: Text['props'], visibleWhen?: Predicate): Text => ({
    id: newId(part), type: 'text', title, layout: { span: 1 }, props: properties, ...(visibleWhen && { visibleWhen }),
  });
  return {
    ...node, type: 'section',
    props: { header: '', footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: space('m') }, children: [{
      id: newId('current'), type: 'stack', title: 'Current Weather', layout: { span: 1 },
      props: { axis: 'vertical', align: 'center', spacing: space('xs'), padding: { top: space('m'), bottom: space('m'), leading: zero, trailing: zero } },
      children: [
        text('temperature', 'Temperature', { value: current('degreeText', '--'), style: 'large-title', unavailableText: '--',
          font: { weight: 'thin', digits: 'monospaced', scale: scale(76, 'large-title') }, ink: white, align: 'center' }),
        text('condition', 'Condition', { value: current('conditionText', 'Weather Unavailable'), style: 'title3',
          unavailableText: 'Weather Unavailable', font: { weight: 'bold', scale: scale(20, 'title3') }, ink: white, align: 'center' }),
        text('range', 'Today’s High and Low', { value: read('todayRangeText'), style: 'subheadline', unavailableText: '—',
          font: { weight: 'semibold', scale: scale(15, 'subheadline') }, ink: secondary, align: 'center' },
        { type: 'compare', op: 'ne', left: read('todayRangeText'), right: literal('') }),
      ],
    }, weatherForecastNotice(newId('notice'), props)],
  };
}
