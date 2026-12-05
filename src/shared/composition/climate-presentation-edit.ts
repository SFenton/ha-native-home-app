import { CLIMATE_AWAY_PROJECTION, CLIMATE_MENUS_PROJECTION, CLIMATE_TOGGLE_PROJECTION, type ClimateInputs, type ClimateSource } from './climate';
import type { ClimateAwayInlineAlertNode, ClimateMenusControlNode, ClimateToggleControlNode, CompositionDocument, CompositionNode, LegacyBoundControlNode } from './schema';

type LegacyClimateNode = Extract<CompositionNode, { type: 'climate-control' }>;
type Identity = Pick<ClimateToggleControlNode, 'id' | 'title' | 'layout' | 'visibleWhen' | 'whenUnknown'>;
const identity = ({ id, title, layout, visibleWhen, whenUnknown }: Identity): Identity =>
  ({ id, title, layout, ...(visibleWhen ? { visibleWhen, ...(whenUnknown ? { whenUnknown } : {}) } : {}) });
const symbol = (name: string): ClimateToggleControlNode['icon'] =>
  ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const defaultCopy = { hint: '', loadingText: 'Loading', unavailableText: 'Unavailable', errorText: "Didn't Respond" };

/** Compatible existing model sources, without allowing a raw entity to bypass its provider. */
export const climateSourcesFor = (document: CompositionDocument, accepts: (inputs: ClimateInputs) => boolean): ClimateSource[] =>
  document.dataSources.filter((source): source is ClimateSource =>
    source.kind === 'model' && source.model === 'climate@1' && accepts(source.inputs));

/** Opt in to a provider command without retaining ordinary action or state fields. */
export function climateToggleFrom(node: LegacyBoundControlNode, sourceId: string): ClimateToggleControlNode {
  const { icon, props } = node;
  return {
    ...identity(node), type: 'bound-control', icon: icon ?? symbol('switch.2'),
    binding: { projection: CLIMATE_TOGGLE_PROJECTION, sourceId },
    props: { kind: 'toggle', hint: props.hint ?? '', unavailableText: props.unavailableText,
      loadingText: 'Loading', errorText: props.failureText ?? "Didn't Respond" },
  };
}

/** Convert the legacy wire without changing identity, scope, provider or authored copy. */
export function authoredClimateToggle(node: LegacyClimateNode): ClimateToggleControlNode {
  const { props } = node;
  if (props.kind !== 'toggle' || node.action) throw new Error('Only a Climate toggle can be converted to a Toggle.');
  const { sourceId, icon, ...copy } = props;
  return { ...identity(node), type: 'bound-control', icon: symbol(icon),
    binding: { projection: CLIMATE_TOGGLE_PROJECTION, sourceId }, props: copy };
}

export function authoredClimateMenus(node: LegacyClimateNode): ClimateMenusControlNode {
  if (node.props.kind !== 'hub' || node.action) throw new Error('Only a Thermostat Hub can be converted to a Choice.');
  const { sourceId, icon, hub, ...copy } = node.props;
  return { ...identity(node), type: 'bound-control', icon: symbol(icon),
    binding: { projection: CLIMATE_MENUS_PROJECTION, sourceId }, props: { ...copy, kind: 'choice', menus: hub } };
}

export function climateMenusFrom(node: LegacyBoundControlNode, sourceId: string): ClimateMenusControlNode {
  return { ...identity(node), type: 'bound-control', icon: node.icon ?? symbol('thermometer.medium'),
    binding: { projection: CLIMATE_MENUS_PROJECTION, sourceId },
    props: { ...defaultCopy, unavailableText: node.props.unavailableText, kind: 'choice', menus: {
      modeLabel: 'Mode', fanLabel: 'Fan', fans: [],
      modes: [['off', 'Off'], ['heat', 'Heat'], ['cool', 'Cool'], ['heat_cool', 'Heat/Cool'], ['auto', 'Auto'], ['dry', 'Dry'], ['fan_only', 'Fan Only']]
        .map(([value, label]) => ({ value, label, icon: 'thermometer.medium', detail: '' })),
    } } };
}

export function authoredClimateNotice(node: LegacyClimateNode): ClimateAwayInlineAlertNode {
  if (node.props.kind !== 'notice' || node.action) throw new Error('Only a Climate notice can be converted to an Inline Alert.');
  const { sourceId, icon, notice, hint, loadingText, unavailableText, errorText } = node.props;
  return { ...identity(node), type: 'inline-alert', icon: symbol(icon),
    binding: { projection: CLIMATE_AWAY_PROJECTION, sourceId },
    props: { hint, loadingText, unavailableText, errorText, notice } };
}

export function newClimateNotice(base: Identity, sourceId: string): ClimateAwayInlineAlertNode {
  return { ...identity(base), type: 'inline-alert', icon: symbol('thermometer.medium'),
    binding: { projection: CLIMATE_AWAY_PROJECTION, sourceId },
    props: { ...defaultCopy, notice: {
      useEffectiveMode: true, isWarning: false, awayText: 'Away Mode Active.', vacationText: 'Vacation Mode Active.',
      unknownText: 'Unknown Mode', unavailableModeText: 'Unavailable Mode',
      reasonFallback: 'Home Assistant did not provide a reason.', separator: ': ',
    } } };
}
