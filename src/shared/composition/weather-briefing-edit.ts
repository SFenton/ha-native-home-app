import type { CompositionNode, Predicate } from './schema';
import { weatherForecastNotice } from './weather-hero-edit';

type WeatherPanel = Extract<CompositionNode, { type: 'weather-panel' }>;
type Stack = Extract<CompositionNode, { type: 'stack' }>;
type Symbol = Extract<CompositionNode, { type: 'symbol' }>;
type Text = Extract<CompositionNode, { type: 'text' }>;

/** Gives the frozen briefing's presentation to generic components, without moving any forecast logic into the document. */
export function authoredWeatherBriefing({ props, action, type: _, ...node }: WeatherPanel, newId: (part: string) => string): Stack | undefined {
  if (props.panel !== 'briefing' || action) return undefined;
  const { sourceId, labels } = props;
  const space = (name: 's' | 'm' | 'l') => ({ type: 'token' as const, name });
  const layout = { span: 1 };
  const white = { type: 'solid-rgb' as const, red: 255, green: 255, blue: 255 };
  const literal = (value: string) => ({ type: 'literal' as const, value });
  const read = (field: string) => ({ type: 'read' as const, from: { type: 'source' as const, sourceId, path: [field] }, as: 'string' as const, missing: 'unavailable' as const });
  const text = (part: string, title: string, properties: Text['props']): Text => ({
    id: newId(part), type: 'text', title, layout, props: properties,
  });
  const wrap = (children: CompositionNode[], flexible: CompositionNode) => [
    { children: children.map(child => child.id) }, { children: [flexible.id], grow: true },
  ];
  const size = (points: number, relativeTo: 'footnote' | 'title3' | 'subheadline') => ({ points, relativeTo });
  const headline = text('headline', 'Briefing Headline', {
    style: 'section-title', value: read('briefingHeadline'), unavailableText: 'Weather Unavailable', ink: white,
    font: { scale: size(20, 'title3') },
  });
  const caption = text('caption', 'Caption', {
    style: 'footnote', value: literal(node.title), unavailableText: node.title, ink: { ...white, type: 'rgba', alpha: 0.85 },
    font: { weight: 'semibold', scale: size(13, 'footnote') },
  });
  const headings: Stack = {
    id: newId('headings'), type: 'stack', title: 'Briefing Headings', layout,
    props: { axis: 'vertical', spacing: { type: 'points', value: 2 } }, children: [caption, headline],
  };
  const symbol = (id: string, title: string, role: string[], condition: boolean, tint: Symbol['props']['tint']): Symbol => {
    const visibleWhen: Predicate = { type: 'state', sourceId, path: ['briefingSymbolRole'], in: role };
    return { id, title, type: 'symbol', layout, visibleWhen, a11y: { element: 'hidden' }, props: {
      name: { type: 'bound-symbol', value: read('briefingSymbol'),
        fallback: { type: 'sf-symbol', name: 'cloud.fill', rendering: 'canonical', unavailable: 'fallback' } },
      size: condition ? { points: 32, relativeTo: 'body', maxScale: 2 } : { points: 28, relativeTo: 'title1' },
      rendering: condition ? 'multicolor' : 'monochrome', trim: condition ? 'leading' : 'none', ...(!condition && { tint }),
    } };
  };
  const symbols = [
    symbol(newId('condition'), 'Condition Symbol', ['condition'], true, white),
    symbol(newId('hazard'), 'Hazard Symbol', ['calm', 'notable'], false, white),
    symbol(newId('caution'), 'Caution Symbol', ['caution'], false, { ...white, green: 209, blue: 77 }),
    symbol(newId('alert'), 'Alert Symbol', ['alert'], false, { ...white, green: 153, blue: 61 }),
  ];
  const header: Stack = {
    id: newId('header'), type: 'stack', title: 'Briefing Header', layout, children: [...symbols, headings],
    props: { axis: 'horizontal', align: 'center', spacing: space('m'), groups: wrap(symbols, headings) },
  };
  const sentenceValue = { type: 'expr' as const, value: { type: 'item' as const, path: ['text'] } };
  const sentence = text('sentence', 'Sentence', {
    style: 'subheadline', value: sentenceValue, unavailableText: labels.empty, ink: white,
    font: { scale: size(15, 'subheadline') },
  });
  const bullet = text('bullet', 'Bullet', {
    style: 'subheadline', value: literal('•'), unavailableText: '•', ink: white,
    font: { scale: size(15, 'subheadline') },
  });
  return { ...node, type: 'stack', props: { axis: 'vertical', spacing: space('m') }, children: [{
    id: newId('surface'), type: 'stack', title: 'Briefing Card', layout, props: {
      axis: 'vertical', spacing: space('m'),
      padding: { top: space('l'), bottom: space('l'), leading: space('l'), trailing: space('l') },
      surface: { type: 'fill', fill: { type: 'rgba', red: 0, green: 0, blue: 0, alpha: 0.28 },
        border: { ink: { ...white, type: 'rgba', alpha: 0.14 }, width: 1 }, radius: { type: 'token', name: 'tile' } },
    }, children: [header, {
      id: newId('narrative'), type: 'repeat', title: 'Briefing Sentences', layout, props: {
        providerId: sourceId, recordSet: 'weather-briefing', axis: 'vertical', spacing: space('s'), limit: 5,
        loadingText: labels.loading, emptyText: labels.empty, unavailableText: labels.empty, errorText: labels.error, staleText: labels.stale,
      }, children: [{
        id: newId('row'), type: 'stack', title: 'Briefing Sentence', layout,
        props: { axis: 'horizontal', spacing: space('s'), groups: wrap([bullet], sentence) },
        children: [bullet, sentence], a11y: { element: 'group', role: 'text', label: sentenceValue },
      }],
    }],
  }, weatherForecastNotice(newId('notice'), props)] };
}
