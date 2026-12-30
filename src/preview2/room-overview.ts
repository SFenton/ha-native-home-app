import type { NativeState } from '../shared/native-state';

/**
 * The words a room overview tile and a room card draw, as the app computes them (`HassCore/Rooms/RoomOverview.swift`, `RoomFormat.swift`,
 * `Climate/ClimateLogic.swift`). Pure functions over entities; the
 * `home-status@1` projection and the `room-card` node call them.
 */

/** Reads one entity, or nothing for a missing or unavailable one (`RoomOverview.Read` over `safeRead`). */
export type Read = (entityId: string) => NativeState | undefined;
/** A room's lights (`RoomGroup`): the group light's own entity, when it has one, and each light. */
export interface Group { entityId?: string; items: readonly string[] }

/** `StateText.titleCase`: each word's first letter raised, underscores read as spaces. */
export const titleCase = (text: string) => text.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const domainOf = (entity: NativeState) => entity.entityId.split('.')[0];
/** `PluralCopy.count`: "1 sensor", "3 sensors". */
export const pluralCount = (count: number, singular: string) => `${count} ${count === 1 ? singular : `${singular}s`}`;

// MARK: Entity states

/** `RoomFormat.compact`: binary sensors read Active/Clear, lights On/Off, the rest their text. */
export function compact(entity: NativeState | undefined): string {
  if (!entity) return 'Unavailable';
  if (entity.state === 'unavailable') return 'Unavailable';
  const binary = domainOf(entity) === 'binary_sensor';
  if (binary) return entity.state === 'on' ? 'Active' : 'Clear';
  if (domainOf(entity) === 'light') return entity.state === 'on' ? 'On' : 'Off';
  return titleCase(entity.state);
}
/** `RoomFormat.isOpen`. */
export const isOpen = (entity: NativeState | undefined) => ['on', 'open'].includes(entity?.state ?? '');
/** `RoomFormat.isActive`: alarm panels are active unless disarmed; others when on, open, playing, recording, home, heat or cool. */
export function isActive(entity: NativeState | undefined): boolean {
  if (!entity) return false;
  if (domainOf(entity) === 'alarm_control_panel') return entity.state !== 'disarmed';
  return ['on', 'open', 'playing', 'recording', 'home', 'heat', 'cool'].includes(entity.state);
}
/** `RoomFormat.withUnit`: the compact state plus its unit, "45%". */
export function withUnit(entity: NativeState | undefined): string {
  const value = compact(entity);
  const unit = entity?.unit;
  return !unit || value === 'Unavailable' || value === 'Unknown' || value.endsWith(unit) ? value : value + unit;
}
/** `RoomFormat.cardState`: a configured label for the state, else the compact state. */
export function cardState(stateLabels: readonly { state: string; label: string }[], entity: NativeState | undefined): string {
  if (!entity) return 'Unavailable';
  return stateLabels.find(item => item.state === entity.state)?.label ?? compact(entity);
}

// MARK: Lights

/** `RoomOverview.lightActiveCount`. */
export const lightActiveCount = (group: Group, read: Read) => group.items.filter(id => isActive(read(id))).length;
/** `RoomOverview.lightSubtitle`: "On", "3 On", else the group light's state, or "Off" when it is missing. */
export function lightSubtitle(group: Group, read: Read): string {
  const active = lightActiveCount(group, read);
  if (active > 0) return group.items.length === 1 ? 'On' : `${active} On`;
  const entity = group.entityId ? read(group.entityId) : undefined;
  return entity ? compact(entity) : 'Off';
}
/** `RoomOverview.isActive`: a room is lit while its group light is on or any of its lights is. */
export const lightsActive = (group: Group, read: Read) => (group.entityId ? isActive(read(group.entityId)) : false) || lightActiveCount(group, read) > 0;
