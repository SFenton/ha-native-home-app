import type { Json } from '../types';
import type { HumidifierBooleanCommand } from './humidifier-boolean';

type Obj = Record<string, Json>;
const isObject = (value: unknown): value is Obj => value !== null && typeof value === 'object' && !Array.isArray(value);
export const humidifierSymbol = () => ({ type: 'sf-symbol', name: 'humidifier', rendering: 'canonical', unavailable: 'fallback' });

export interface ToggleNodeShape {
  id: string;
  title: string;
  layout: Obj;
  type: 'bound-control';
  icon?: Obj;
  props: Obj;
  binding?: Obj;
  [key: string]: Json | undefined;
}

export const isHumidifierBooleanToggle = (node: { binding?: unknown } | undefined): boolean =>
  isObject(node?.binding) && node.binding.projection === 'humidifier-boolean@1';

/** An explicit model choice converts only the ordinary node identity; typed provider state and commands own everything else. */
export function humidifierBooleanToggle(
  node: ToggleNodeShape,
  sourceId: string,
  command: HumidifierBooleanCommand,
  presentation?: 'capsule',
): Obj {
  const labels: Obj = {
    loading: 'Loading', unavailable: 'Unavailable', failed: "Didn't Respond",
    tankFault: 'Reinsert the water tank to restore controls.',
    waterFault: 'Refill the tank to restore output controls.',
  };
  const capsule = command === 'power' && presentation === 'capsule';
  if (capsule) {
    labels.on = 'Turn On';
    labels.off = 'Turn Off';
  }
  return {
    id: node.id, title: node.title, layout: node.layout, type: 'bound-control',
    ...(capsule ? {} : { icon: isObject(node.icon) ? node.icon : humidifierSymbol() }),
    binding: { projection: 'humidifier-boolean@1', sourceId, command },
    props: {
      kind: 'toggle',
      labels,
      ...(capsule ? { presentation: { type: 'capsule' } } : {}),
    },
  };
}
