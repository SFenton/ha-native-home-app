import type { Json } from '../types';
import { HUMIDIFIER_INFO_PROJECTION, type HumidifierInfoField } from './humidifier-info';

type Obj = Record<string, Json>;
const isObject = (value: unknown): value is Obj => value !== null && typeof value === 'object' && !Array.isArray(value);
const humidifierInfoSymbol = () => ({ type: 'sf-symbol', name: 'humidifier', rendering: 'canonical', unavailable: 'fallback' });

export interface ReadoutNodeShape {
  id: string;
  title: string;
  layout: Obj;
  type: 'status-pill';
  icon?: Obj;
  props: Obj;
  binding?: Obj;
  [key: string]: Json | undefined;
}

export const isHumidifierInfoReadout = (node: ReadoutNodeShape | undefined): boolean =>
  isObject(node?.binding) && node.binding.projection === HUMIDIFIER_INFO_PROJECTION;

/** Converts an ordinary Readout in one replacement, preserving only the node base the provider projection can legally own. */
export function humidifierInfoReadout(
  node: ReadoutNodeShape,
  sourceId: string,
  info: HumidifierInfoField,
): Obj {
  const next: Obj = {
    id: node.id,
    title: node.title,
    layout: node.layout,
    type: 'status-pill',
    icon: isObject(node.icon) ? node.icon : humidifierInfoSymbol(),
    binding: { projection: HUMIDIFIER_INFO_PROJECTION, sourceId, info },
    props: {
      labels: {
        loading: 'Loading',
        unavailable: typeof node.props.unavailableText === 'string' ? node.props.unavailableText : 'Unavailable',
        tankFault: 'Reinsert the water tank to restore controls.',
        waterFault: 'Refill the tank to restore output controls.',
      },
    },
  };
  if (node.visibleWhen !== undefined) next.visibleWhen = node.visibleWhen;
  if (node.whenUnknown !== undefined) next.whenUnknown = node.whenUnknown;
  return next;
}
