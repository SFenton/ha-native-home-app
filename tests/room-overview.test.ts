import { describe, expect, it } from 'vitest';
import type { NativeState } from '../src/shared/native-state';
import {
  cardState, compact, isActive, lightsActive, lightSubtitle, titleCase, withUnit, type Group, type Read,
} from '../src/preview2/room-overview';

const e = (entityId: string, state: string, rest: Partial<NativeState> = {}): NativeState => ({ entityId, state, name: entityId, ...rest });
const reader = (...states: NativeState[]): Read => id => states.find(item => item.entityId === id && !['unavailable', 'unknown'].includes(item.state));

/** Each function mirrors one of `RoomOverview`, `RoomFormat` and `ClimateLogic` in HassCore. */
describe('RoomFormat', () => {
  it('words a state by its domain', () => {
    expect(compact(undefined)).toBe('Unavailable');
    expect(compact(e('light.demo_a', 'on'))).toBe('On');
    expect(compact(e('light.demo_a', 'off'))).toBe('Off');
    // The name of a sensor decides nothing: a door sensor reads as any other until its tile is given words.
    expect(compact(e('binary_sensor.contact_demo_a', 'on'))).toBe('Active');
    expect(compact(e('binary_sensor.demo_motion', 'on'))).toBe('Active');
    expect(compact(e('binary_sensor.demo_motion', 'off'))).toBe('Clear');
    expect(compact(e('cover.demo_vent', 'unavailable'))).toBe('Unavailable');
    expect(compact(e('select.demo_mode', 'not_home'))).toBe('Not Home');
    expect(titleCase('heat_cool')).toBe('Heat Cool');
  });
  it('knows an active state, an alarm panel being active unless disarmed', () => {
    expect(isActive(e('light.demo_a', 'on'))).toBe(true);
    expect(isActive(e('climate.demo_a', 'heat'))).toBe(true);
    expect(isActive(e('light.demo_a', 'off'))).toBe(false);
    expect(isActive(e('alarm_control_panel.demo_a', 'armed_away'))).toBe(true);
    expect(isActive(e('alarm_control_panel.demo_a', 'disarmed'))).toBe(false);
    expect(isActive(undefined)).toBe(false);
  });
  it('adds a unit once, and takes a configured label before the compact state', () => {
    expect(withUnit(e('sensor.demo_humidity', '45', { unit: '%' }))).toBe('45%');
    expect(withUnit(e('sensor.demo_humidity', '45%', { unit: '%' }))).toBe('45%');
    expect(withUnit(e('sensor.demo_humidity', 'unavailable', { unit: '%' }))).toBe('Unavailable');
    expect(cardState([{ state: 'on', label: 'Running' }], e('switch.demo_a', 'on'))).toBe('Running');
    expect(cardState([], e('light.demo_a', 'on'))).toBe('On');
    expect(cardState([], undefined)).toBe('Unavailable');
  });
});

describe('lights overview', () => {
  const lights = (...ids: string[]): Group => ({ items: ids });
  it('says "On" for one light, "N On" for several, else the group light or "Off"', () => {
    const read = reader(e('light.demo_a', 'on'), e('light.demo_b', 'on'), e('light.demo_c', 'off'));
    expect(lightSubtitle(lights('light.demo_a'), read)).toBe('On');
    expect(lightSubtitle(lights('light.demo_a', 'light.demo_b', 'light.demo_c'), read)).toBe('2 On');
    expect(lightSubtitle(lights('light.demo_c'), read)).toBe('Off');
    expect(lightSubtitle({ entityId: 'light.demo_group', items: ['light.demo_c'] }, reader(e('light.demo_c', 'off'), e('light.demo_group', 'off')))).toBe('Off');
    expect(lightSubtitle({ entityId: 'light.demo_group', items: ['light.demo_c'] }, reader(e('light.demo_c', 'off')))).toBe('Off');
  });
  it('is active while its group light is on or any of its lights is', () => {
    expect(lightsActive({ entityId: 'light.demo_group', items: ['light.demo_c'] }, reader(e('light.demo_group', 'on'), e('light.demo_c', 'off')))).toBe(true);
    expect(lightsActive(lights('light.demo_c'), reader(e('light.demo_c', 'off')))).toBe(false);
    expect(lightsActive(lights('light.demo_a'), reader(e('light.demo_a', 'on')))).toBe(true);
  });
});
