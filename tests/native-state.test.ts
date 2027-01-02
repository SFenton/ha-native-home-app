import { documentEntityIds } from '../server/ha-live';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeHomeSnapshot, readNativeSnapshot, type NativeHouseConfig } from '../server/native-home';

const credentials = ['fixture-ha-private-token', 'fixture-studio-private-token'];
const identity = { id: 'fixture-user', name: 'Authenticated fixture', is_owner: false, is_admin: true };
const forecastEntry = {
  datetime: '2026-11-12T12:00:00+00:00', condition: 'cloudy', temperature: 0, templow: -2,
  precipitation: 0, precipitation_probability: 0, humidity: 50, wind_speed: 0,
};
const rawState = (entity_id: string, attributes: Record<string, unknown> = {}, state = 'off') => ({ entity_id, state, attributes });
const envelope = (entities: string[]): NativeHouseConfig => ({
  schema: 2, hash: 'a'.repeat(64), config: {
    home: { entities }, security: {}, climate: {}, customLights: {}, food: {}, chores: {}, household: {},
    media: {}, roomDevices: {}, sprinklers: {}, vacation: {}, vacuums: {}, bedroom: {}, rooms: [],
  },
});

type Command = Record<string, unknown>;
type SocketControl = {
  emit: (value: unknown) => void;
  result: (command: Command, result?: unknown, success?: boolean) => void;
};
function transport(options: {
  states?: unknown;
  house?: NativeHouseConfig;
  user?: unknown;
  command?: (command: Command, socket: SocketControl) => boolean;
} = {}) {
  const states = options.states ?? [
    rawState('weather.fixture', { supported_features: 3, temperature: 0, temperature_unit: 'C', wind_speed_unit: 'km/h', precipitation_unit: 'mm' }, 'cloudy'),
    rawState('person.linked', { user_id: identity.id, entity_picture: '/api/image/serve/private?token=never-forward' }),
    rawState('person.other', { user_id: 'different-user' }),
  ];
  const sockets: FakeSocket[] = [];
  const commands: Command[] = [];
  class FakeSocket extends EventTarget {
    closed = false;
    constructor() {
      super();
      sockets.push(this);
      queueMicrotask(() => this.emit({ type: 'auth_required' }));
    }
    emit(value: unknown) {
      if (!this.closed) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) }));
    }
    result(command: Command, result?: unknown, success = true) { this.emit({ type: 'result', id: command.id, success, result }); }
    send(value: string) {
      const command = JSON.parse(value) as Command;
      commands.push(command);
      queueMicrotask(() => {
        if (this.closed || options.command?.(command, this)) return;
        if (command.type === 'auth') this.emit({ type: 'auth_ok' });
        else if (command.type === 'fenton_home/house_config') this.result(command, options.house ?? envelope(['weather.fixture']));
        else if (command.type === 'auth/current_user') this.result(command, options.user ?? identity);
        else if (command.type === 'weather/subscribe_forecast') {
          this.result(command);
          this.emit({ type: 'event', id: command.id, event: { type: command.forecast_type, forecast: [forecastEntry] } });
        } else if (command.type === 'unsubscribe_events') this.result(command);
        else throw new Error('Unapproved fixture request');
      });
    }
    close() { this.closed = true; }
  }
  vi.stubGlobal('WebSocket', FakeSocket);
  const readStates = vi.fn(async () => states);
  const snapshot = (signal = new AbortController().signal, draftTodoLists?: ReadonlySet<string>) =>
    readNativeSnapshot('ws://fixture.invalid/api/websocket', credentials[0], signal, credentials, readStates, draftTodoLists);
  return { snapshot, readStates, states, commands, sockets };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('safe native control projections', () => {
  it('preserves author metadata and structured public content in native-house configuration', () => {
    const house = envelope(['sensor.demo_metadata']);
    house.config.home = {
      author: 'Demo Owner', entity: 'sensor.demo_metadata',
      details: { links: ['https://demo.invalid/home?width=120'], description: 'x '.repeat(129) },
    };
    const snapshot = nativeHomeSnapshot(house, [rawState('sensor.demo_metadata')], credentials);
    expect(snapshot.houseConfig).toEqual(house);
    expect(snapshot.states).toEqual([{ entityId: 'sensor.demo_metadata', state: 'off', name: 'sensor.demo_metadata' }]);
  });

  it('keeps todo state as a generic entity and never calls the legacy list command', async () => {
    const house = envelope(['todo.unrelated']);
    const api = transport({ house, states: [rawState('todo.unrelated', {}, '12')] });
    const snapshot = await api.snapshot(undefined, new Set(['todo.unrelated']));
    expect(snapshot.states[0]).toMatchObject({ entityId: 'todo.unrelated', state: '12' });
    expect(api.commands.some(command => command.type === 'todo/item/list')).toBe(false);
    expect(documentEntityIds({ entityId: 'todo.demo_list' })).toEqual(new Set(['todo.demo_list']));
  });
  it('projects actual control capabilities and preserves zero, false, missing and unrelated state behavior', () => {
    const raw = [
      rawState('light.fixture', {
        supported_features: 4, brightness: 0, supported_color_modes: ['color_temp', 'hs'], color_mode: 'color_temp',
        color_temp_kelvin: 2700, min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500,
        hs_color: [0, 0], rgb_color: [0, 0, 0], xy_color: [0, 0], effect: 'none', effect_list: ['none'],
        access_token: 'discarded', entity_picture: '/private?token=discarded',
      }),
      rawState('climate.fixture', {
        temperature: 0, current_temperature: 0, min_temp: -5, max_temp: 35, target_temp_step: 0.5,
        target_temp_high: 23, target_temp_low: 18, hvac_modes: ['off', 'heat_cool'], hvac_action: 'idle',
        preset_mode: 'home', preset_modes: ['home', 'away'], fan_mode: 'auto', fan_modes: ['auto'],
        swing_mode: 'off', swing_modes: ['off'], current_humidity: 0, humidity: 0,
      }),
      rawState('select.fixture', { options: ['A', 'B'] }),
      rawState('input_select.fixture', { options: [] }),
      rawState('fan.fixture', { percentage: 0, percentage_step: 25, direction: 'forward', oscillating: false, preset_mode: 'auto', preset_modes: ['auto'] }),
      rawState('cover.fixture', { current_position: 0, current_tilt_position: 0 }),
      rawState('media_player.fixture', {
        volume_level: 0, is_volume_muted: false, media_title: 'Fixture title', media_artist: 'Fixture artist',
        media_album_name: 'Fixture album', media_content_type: 'music', media_duration: 0, media_position: 0,
        media_position_updated_at: '2026-11-12T12:00:00+00:00', source: 'Radio', source_list: ['Radio'],
        sound_mode: 'normal', sound_mode_list: ['normal'], repeat: 'off', shuffle: false,
        media_content_id: 'https://private.invalid/?access_token=discarded',
      }),
      rawState('vacuum.fixture', { battery_level: 0, fan_speed: 'quiet', fan_speed_list: ['quiet'], status: 'Docked' }),
      rawState('weather.fixture', {
        temperature: 0, temperature_unit: 'C', apparent_temperature: -2, humidity: 0, dew_point: -3,
        pressure: 1000, pressure_unit: 'hPa', wind_speed: 0, wind_gust_speed: 0, wind_bearing: 0,
        wind_speed_unit: 'km/h', precipitation_unit: 'mm', visibility: 0, visibility_unit: 'km', cloud_coverage: 0, uv_index: 0,
      }),
      rawState('sensor.unreferenced', { friendly_name: 'private unreferenced' }),
    ];
    const snapshot = nativeHomeSnapshot(envelope(raw.slice(0, -1).map(state => state.entity_id)), raw, credentials);
    expect(snapshot.states).toHaveLength(9);
    expect(snapshot.states[0]).toMatchObject({ brightness: 0, supportedColorModes: ['color_temp', 'hs'], colorTempKelvin: 2700, hsColor: [0, 0], rgbColor: [0, 0, 0], xyColor: [0, 0], supportedFeatures: 4 });
    expect(snapshot.states[1]).toMatchObject({ targetTempHigh: 23, targetTempLow: 18, targetTempStep: 0.5, minTemp: -5, maxTemp: 35, hvacModes: ['off', 'heat_cool'], currentHumidity: 0, targetHumidity: 0, fanModes: ['auto'], swingModes: ['off'] });
    expect(snapshot.states[2].options).toEqual(['A', 'B']);
    expect(snapshot.states[3].options).toEqual([]);
    expect(snapshot.states[4]).toMatchObject({ percentage: 0, percentageStep: 25, oscillating: false, direction: 'forward', presetModes: ['auto'] });
    expect(snapshot.states[5]).toMatchObject({ currentPosition: 0, currentTiltPosition: 0 });
    expect(snapshot.states[6]).toMatchObject({ volumeLevel: 0, isVolumeMuted: false, mediaPosition: 0, mediaTitle: 'Fixture title', sourceList: ['Radio'], shuffle: false });
    expect(snapshot.states[7]).toMatchObject({ batteryLevel: 0, fanSpeedList: ['quiet'], status: 'Docked' });
    expect(snapshot.states[8]).toMatchObject({ unit: 'C', temperature: 0, humidity: 0, windSpeed: 0, windBearing: 0, precipitationUnit: 'mm', uvIndex: 0 });
    for (const forbidden of ['discarded', 'private unreferenced', 'media_content_id', 'entity_picture', 'access_token']) expect(JSON.stringify(snapshot)).not.toContain(forbidden);
    expect(snapshot.states[0].dailyForecast).toBeUndefined();
    expect(nativeHomeSnapshot(envelope(['light.missing']), raw, credentials).states).toEqual([]);
  });

  it.each([
    ['light.fixture', { hs_color: [361, 0] }],
    ['light.fixture', { rgb_color: [0, 0, 256] }],
    ['light.fixture', { color_temp_kelvin: -1 }],
    ['climate.fixture', { hvac_modes: 'heat' }],
    ['climate.fixture', { target_temp_step: 0 }],
    ['number.fixture', { step: 0 }],
    ['input_number.fixture', { max: '10' }],
    ['select.fixture', { options: Array(101).fill('over-limit') }],
    ['fan.fixture', { oscillating: 'false' }],
    ['cover.fixture', { current_tilt_position: 101 }],
    ['media_player.fixture', { source: 'Bearer fixture-private' }],
    ['vacuum.fixture', { fan_speed_list: ['https://private.invalid/?token=credential'] }],
    ['weather.fixture', { humidity: 101 }],
  ] as const)('rejects malformed or credential-bearing %s capabilities', (id, attributes) => {
    expect(() => nativeHomeSnapshot(envelope([id]), [rawState(id, attributes)], credentials)).toThrow();
  });

  it('omits null weather units and optional controls rather than fabricating defaults', () => {
    const snapshot = nativeHomeSnapshot(envelope(['weather.fixture', 'light.fixture']), [
      rawState('weather.fixture', { temperature_unit: null, humidity: null }),
      rawState('light.fixture', { supported_color_modes: null, color_temp_kelvin: null }),
    ], credentials);
    expect(snapshot.states).toEqual([
      { entityId: 'weather.fixture', name: 'weather.fixture', state: 'off' },
      { entityId: 'light.fixture', name: 'light.fixture', state: 'off' },
    ]);
  });
});

describe('native authenticated identity and bounded forecast reads', () => {
  it('uses one authenticated socket, the exact authenticated user, unique person link, and fixed supported forecast reads only', async () => {
    const fixture = transport({ user: { ...identity, credentials: [{ auth_provider_type: 'homeassistant' }], mfa_modules: [], access_token: 'discarded' } });
    const snapshot = await fixture.snapshot();
    expect(snapshot.currentUser).toEqual({ id: identity.id, name: identity.name, isOwner: false, isAdmin: true, personEntityId: 'person.linked' });
    expect(snapshot.states[0].dailyForecast).toEqual([{ datetime: forecastEntry.datetime, condition: 'cloudy', temperature: 0, templow: -2, precipitation: 0, precipitationProbability: 0, humidity: 50, windSpeed: 0 }]);
    expect(snapshot.states[0].hourlyForecast).toEqual(snapshot.states[0].dailyForecast);
    expect(snapshot.warnings).toBeUndefined();
    expect(fixture.sockets).toHaveLength(1);
    expect(fixture.sockets[0].closed).toBe(true);
    expect(fixture.readStates).toHaveBeenCalledTimes(1);
    expect(fixture.commands.map(command => command.type)).toEqual([
      'auth', 'fenton_home/house_config', 'auth/current_user', 'weather/subscribe_forecast',
      'weather/subscribe_forecast', 'unsubscribe_events', 'unsubscribe_events',
    ]);
    expect(fixture.commands.filter(command => command.type === 'weather/subscribe_forecast')).toEqual([
      { id: 3, type: 'weather/subscribe_forecast', entity_id: 'weather.fixture', forecast_type: 'daily' },
      { id: 4, type: 'weather/subscribe_forecast', entity_id: 'weather.fixture', forecast_type: 'hourly' },
    ]);
    for (const forbidden of ['access_token', 'mfa_modules', 'credentials', 'entity_picture', ...credentials]) expect(JSON.stringify(snapshot)).not.toContain(forbidden);
  });

  it.each([
    { ...identity, id: 123 },
    { ...identity, name: null },
    { ...identity, is_admin: 'true' },
    { ...identity, name: credentials[0] },
    { ...identity, name: 'Bearer fixture-other-secret' },
    { ...identity, name: '/api/image?access_token=fixture-other-secret' },
  ])('does not infer an identity from malformed or unsafe current-user responses', async user => {
    const fixture = transport({ user });
    const snapshot = await fixture.snapshot();
    expect(snapshot.currentUser).toBeUndefined();
    expect(snapshot.warnings).toContain('Current user response was invalid or unsafe');
    expect(snapshot.states[0].dailyForecast).toHaveLength(1);
    expect(JSON.stringify(snapshot)).not.toContain('fixture-other-secret');
  });

  it('never guesses a person from friendly names or ambiguous matching users', async () => {
    const fixture = transport({ house: envelope([]), states: [
      rawState('person.first', { user_id: identity.id }), rawState('person.second', { user_id: identity.id }),
      rawState('person.named', { friendly_name: identity.name, user_id: 'different' }),
    ] });
    expect((await fixture.snapshot()).currentUser).toEqual({ id: identity.id, name: identity.name, isOwner: false, isAdmin: true });
  });

  it('explicitly rejects an empty successful current-user response', async () => {
    const fixture = transport({ command(command, socket) {
      if (command.type !== 'auth/current_user') return false;
      socket.result(command);
      return true;
    } });
    const snapshot = await fixture.snapshot();
    expect(snapshot.currentUser).toBeUndefined();
    expect(snapshot.warnings).toContain('Current user response was invalid or unsafe');
  });

  it('preserves valid states and explicitly reports unavailable optional reads without upstream error contents', async () => {
    const fixture = transport({ command(command, socket) {
      if (command.type === 'auth/current_user' || command.type === 'weather/subscribe_forecast') {
        socket.emit({ id: command.id, type: 'result', success: false, error: { code: 'not_allowed', message: credentials[0] } });
        return true;
      }
      return false;
    } });
    const snapshot = await fixture.snapshot();
    expect(snapshot.currentUser).toBeUndefined();
    expect(snapshot.states).toHaveLength(1);
    expect(snapshot.states[0].dailyForecast).toBeUndefined();
    expect(snapshot.warnings).toHaveLength(3);
    expect(JSON.stringify(snapshot)).not.toContain(credentials[0]);
    expect(fixture.commands.some(command => command.type === 'unsubscribe_events')).toBe(false);
  });

  it.each([
    ['daily', Array(33).fill(forecastEntry)],
    ['hourly', Array(193).fill(forecastEntry)],
    ['daily', [{ ...forecastEntry, datetime: 'not-a-date' }]],
    ['daily', [{ ...forecastEntry, temperature: '0' }]],
    ['daily', [{ ...forecastEntry, humidity: 101 }]],
    ['daily', [{ ...forecastEntry, condition: credentials[1] }]],
    ['daily', null],
  ] as const)('rejects an invalid or oversized %s forecast while retaining other valid data', async (kind, forecast) => {
    const fixture = transport({ command(command, socket) {
      if (command.type !== 'weather/subscribe_forecast' || command.forecast_type !== kind) return false;
      socket.result(command);
      socket.emit({ id: command.id, type: 'event', event: { type: kind, forecast } });
      return true;
    } });
    const snapshot = await fixture.snapshot();
    expect(snapshot.states[0][kind === 'daily' ? 'dailyForecast' : 'hourlyForecast']).toBeUndefined();
    expect(snapshot.states[0][kind === 'daily' ? 'hourlyForecast' : 'dailyForecast']).toHaveLength(1);
    expect(snapshot.warnings).toHaveLength(1);
    expect(snapshot.currentUser?.id).toBe(identity.id);
    expect(JSON.stringify(snapshot)).not.toContain(credentials[1]);
  });

  it('accepts the exact forecast caps without truncation and projects no unlisted fields', async () => {
    const fixture = transport({ command(command, socket) {
      if (command.type !== 'weather/subscribe_forecast') return false;
      socket.result(command);
      socket.emit({ id: command.id, type: 'event', event: { type: command.forecast_type, forecast: Array(command.forecast_type === 'daily' ? 32 : 192).fill({ ...forecastEntry, access_token: 'discarded' }) } });
      return true;
    } });
    const snapshot = await fixture.snapshot();
    expect(snapshot.states[0].dailyForecast).toHaveLength(32);
    expect(snapshot.states[0].hourlyForecast).toHaveLength(192);
    expect(snapshot.warnings).toBeUndefined();
    expect(JSON.stringify(snapshot)).not.toContain('discarded');
  });

  it('does not request unreferenced weather or unsupported forecast kinds and bounds weather targets', async () => {
    const ids = Array.from({ length: 9 }, (_, i) => `weather.fixture_${i}`);
    const fixture = transport({
      house: envelope([...ids, ids[0]]),
      states: [...ids.map(id => rawState(id, { supported_features: 1 })), rawState('weather.unreferenced', { supported_features: 3 })],
    });
    const snapshot = await fixture.snapshot();
    const requests = fixture.commands.filter(command => command.type === 'weather/subscribe_forecast');
    expect(requests).toHaveLength(8);
    expect(new Set(requests.map(command => command.entity_id)).size).toBe(8);
    expect(requests.every(command => command.forecast_type === 'daily')).toBe(true);
    expect(snapshot.warnings).toContain('Weather forecast entity limit exceeded; only the first 8 referenced weather entities were read');
    expect(snapshot.states[8].dailyForecast).toBeUndefined();
  });

  it('bounds optional timeouts and unsubscribes acknowledged forecasts without discarding valid states', async () => {
    vi.useFakeTimers();
    const fixture = transport({ command(command, socket) {
      if (command.type === 'auth/current_user') return true;
      if (command.type === 'weather/subscribe_forecast') { socket.result(command); return true; }
      return false;
    } });
    const pending = fixture.snapshot();
    await vi.advanceTimersByTimeAsync(2400);
    const snapshot = await pending;
    expect(snapshot.states).toHaveLength(1);
    expect(snapshot.warnings).toHaveLength(3);
    expect(fixture.commands.filter(command => command.type === 'unsubscribe_events')).toHaveLength(2);
    expect(fixture.sockets[0].closed).toBe(true);
  });

  it.each(['cancel', 'timeout'] as const)('propagates %s during forecasts and closes the shared socket', async reason => {
    const controller = new AbortController();
    const fixture = transport({ command(command, socket) {
      if (command.type !== 'weather/subscribe_forecast') return false;
      socket.result(command);
      controller.abort(reason === 'timeout' ? new DOMException('fixture', 'TimeoutError') : undefined);
      return true;
    } });
    await expect(fixture.snapshot(controller.signal)).rejects.toMatchObject({ status: reason === 'timeout' ? 504 : 503 });
    expect(fixture.sockets[0].closed).toBe(true);
  });

  it('does not open a socket or read states for an already cancelled caller', async () => {
    const fixture = transport();
    const controller = new AbortController();
    controller.abort();
    await expect(fixture.snapshot(controller.signal)).rejects.toMatchObject({ status: 503 });
    expect(fixture.commands).toEqual([]);
    expect(fixture.sockets).toEqual([]);
    expect(fixture.readStates).not.toHaveBeenCalled();
  });

  it('bounds unsubscription acknowledgments and reports failure instead of leaving a socket open', async () => {
    vi.useFakeTimers();
    const fixture = transport({ command(command) { return command.type === 'unsubscribe_events'; } });
    const pending = fixture.snapshot();
    await vi.advanceTimersByTimeAsync(1200);
    const snapshot = await pending;
    expect(snapshot.states[0].dailyForecast).toBeUndefined();
    expect(snapshot.warnings).toHaveLength(2);
    expect(fixture.sockets[0].closed).toBe(true);
    expect(fixture.commands.filter(command => command.type === 'unsubscribe_events')).toHaveLength(2);
  });

  it('rejects malformed authentication before sending commands or HTTP reads', async () => {
    const fixture = transport({ command(command, socket) {
      if (command.type !== 'auth') return false;
      socket.emit({ type: 'auth_invalid', message: credentials[0] });
      return true;
    } });
    await expect(fixture.snapshot()).rejects.toMatchObject({ status: 502, message: 'Home Assistant WebSocket authentication failed' });
    expect(fixture.readStates).not.toHaveBeenCalled();
    expect(fixture.commands).toHaveLength(1);
    expect(fixture.sockets[0].closed).toBe(true);
  });

  it('rejects oversized forecast frames explicitly without wiping valid current states', async () => {
    const fixture = transport({ command(command, socket) {
      if (command.type !== 'weather/subscribe_forecast') return false;
      socket.emit({ id: command.id, type: 'event', event: { padding: 'x'.repeat(260 * 1024) } });
      return true;
    } });
    const snapshot = await fixture.snapshot();
    expect(snapshot.states[0].temperature).toBe(0);
    expect(snapshot.warnings).toHaveLength(2);
    expect(fixture.sockets[0].closed).toBe(true);
  });
});
