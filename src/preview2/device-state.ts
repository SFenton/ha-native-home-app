import type { CompositionDocument } from '../shared/composition/schema';
import { formatDuration } from '../shared/composition/duration-format';
import { roundHalfAwayFromZero } from '../shared/composition/pipeline/text';
import type { RoomDeviceControl } from '../shared/composition/room-devices';
import type { NativeState } from '../shared/native-state';
import type { Json } from '../shared/types';
import { finiteNumber } from './evaluate';
import type { Projection } from './projections';

/**
 * Device-model projections for the 2.0 preview: bedroom, climate, room-device and provider models. Each reads the entities its
 * source names through `read` (the house with the overlay on top) and gives flat
 * fields the drawn nodes ask for. A model whose entity is missing or dead is `unavailable`; before the first read it is
 * `loading`. Nothing here knows the app's provider logic: it is a state, not the app's full sentence.
 */

type Source = CompositionDocument['dataSources'][number];
type HumidifierInfoField = NonNullable<RoomDeviceControl['props']['info']>;
type HumidifierInfoTone = 'neutral' | 'ok' | 'active' | 'warning' | 'danger';
type HumidifierInfoReadout = { text: string; tone: HumidifierInfoTone };
export type HumidifierInfoReadings = Record<HumidifierInfoField, HumidifierInfoReadout | null>;
/** Reads one entity as the preview shows it. */
export type EntityRead = (entityId: string | undefined) => NativeState | undefined;

/** Whether a state says "no data". */
export const isDeadState = (state: string | undefined) => !state || ['unavailable', 'unknown'].includes(state.trim().toLowerCase());
/** The entity's state as a number, when it is one. */
export const numericState = (entity: NativeState | undefined): number | undefined => entity && !isDeadState(entity.state) ? finiteNumber(entity.state) : undefined;
/** `a_b` as `A B`. */
export const titleCase = (text: string) => text.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
/** The fields with every undefined value dropped, so they are valid JSON. */
const compact = (fields: Record<string, Json | undefined>): Record<string, Json> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Record<string, Json>;
/** A select's `options`, empty when it has none. */
const optionsOf = (entity: NativeState | undefined): string[] => entity?.options ?? [];
const live = (entity: NativeState | undefined) => !!entity && !isDeadState(entity.state);
const climateStatus = (state: string | undefined) =>
  state === 'unknown' ? 'Unknown' : state === undefined || state === 'unavailable' ? 'Unavailable' : state;
export const isEffectivelyAway = (mode: string, fallback: boolean) =>
  mode === 'Away' || ((mode === 'Unknown' || mode === 'Unavailable') && fallback);
const phaseFor = (loaded: boolean, ...lead: (NativeState | undefined)[]): Projection['phase'] =>
  !loaded ? 'loading' : lead.some(live) ? 'ready' : 'unavailable';
const done = (model: string, phase: Projection['phase'], fields: Record<string, Json | undefined>): Projection => ({ model, phase, fields: compact({ ...fields, phase }) });

/** The projection of a device model, or undefined for a model this file does not own. */
export function projectDevice(source: Source, sources: ReadonlyMap<string, Source>, read: EntityRead, loaded: boolean): Projection | undefined {
  if (source.kind !== 'model') return undefined;
  switch (source.model) {
    case 'bedroom-provider@1': {
      if (source.inputs.kind !== 'bed-side') return undefined;
      const config = [...sources.values()].find(candidate =>
        candidate.kind === 'model' && candidate.model === 'bedroom-config@1'
        && candidate.inputs.beds.some(bed => bed.providerId === source.inputs.providerId));
      if (!config || config.kind !== 'model' || config.model !== 'bedroom-config@1')
        return done(source.model, loaded ? 'unavailable' : 'loading', {});
      const configured = config.inputs.beds.find(bed => bed.providerId === source.inputs.providerId);
      if (!configured) return done(source.model, loaded ? 'unavailable' : 'loading', {});
      const bed = configured.configuration;
      const climate = read(bed.climateEntityId), targetEntity = read(bed.targetLevelEntityId);
      const phaseEntity = read(bed.schedulePhaseEntityId), hotFlash = read(bed.hotFlashActiveEntityId);
      const target = numericState(targetEntity);
      const available = live(climate) && live(targetEntity);
      const on = available && climate?.state !== 'off';
      const hotFlashActive = hotFlash?.state === 'on';
      const schedulePhase = phaseEntity?.state.trim().toLowerCase();
      const phaseAvailable = !!schedulePhase && (schedulePhase === 'outside' || ['bedtime', 'asleep', 'dawn'].includes(schedulePhase));
      const minimum = targetEntity?.min ?? -10, maximum = targetEntity?.max ?? 10, step = targetEntity?.step ?? 1;
      const validRange = Number.isFinite(minimum) && Number.isFinite(maximum) && maximum > minimum
        && Number.isFinite(step) && step > 0;
      const canSetTarget = available && on && !hotFlashActive && target !== undefined && phaseAvailable && validRange;
      const action = !on ? 'off' : hotFlashActive || (target ?? 0) < -0.5 ? 'cooling' : (target ?? 0) > 0.5 ? 'heating' : 'idle';
      const displayedTarget = hotFlashActive ? minimum : target;
      const signed = displayedTarget === undefined ? undefined : displayedTarget === 0 ? '0' : `${displayedTarget > 0 ? '+' : ''}${displayedTarget}`;
      const actionText = action === 'off' ? 'Off' : hotFlashActive ? 'Hot Flash' : titleCase(action);
      const current = finiteNumber(climate?.currentTemperature);
      const currentText = available && current !== undefined ? `Currently ${current}${climate?.unit ?? ''}` : undefined;
      const stateText = !available ? 'Unavailable' : hotFlashActive ? 'Hot Flash Mode' : !on ? 'Off' : `${actionText} • ${signed}`;
      return done(source.model, loaded ? (available ? 'ready' : 'unavailable') : 'loading', {
        action, actionText, available, canSetTarget, current: on ? current : undefined, currentText,
        providerId: source.inputs.providerId, title: bed.title, side: bed.side,
        hotFlashActive, isOn: on, min: validRange ? minimum : undefined, max: validRange ? maximum : undefined,
        phaseAvailable, schedulePhase, stateText, step: validRange ? step : undefined, target: validRange ? displayedTarget : undefined,
        targetText: signed, unit: '',
      });
    }
    case 'climate@1': {
      const input = source.inputs, entity = read(input.entityId), sensor = read(input.sensorEntityId), occupancy = read(input.occupancyEntityId), action = read(input.actionEntityId);
      const lead = live(entity) ? entity : undefined;
      const away = input.effectiveAway;
      const target = away && isEffectivelyAway(climateStatus(read(away.modeEntityId)?.state), read(away.fallbackEntityId)?.state === 'on')
        ? away.ecoEntityId : input.entityId;
      const selected = target === input.entityId ? entity : read(target);
      const dial = loaded && selected?.entityId.startsWith('climate.') && live(selected) ? selected : undefined;
      const low = finiteNumber(dial?.targetTempLow), high = finiteNumber(dial?.targetTempHigh);
      const dialRange = low !== undefined && high !== undefined && low <= high;
      const actionEntity = action ?? dial;
      const dialAction = actionEntity?.hvacAction ?? actionEntity?.state ?? 'idle';
      const dialThermal = ['heat', 'heating'].includes(dialAction) ? 'heat' : ['cool', 'cooling'].includes(dialAction) ? 'cool' : 'idle';
      const gate = input.trackingGate;
      const trackingAllowed = !gate || (read(gate.selectedEntityId)?.state === 'on'
        && (!gate.criticalEntityId || read(gate.criticalEntityId)?.state === gate.criticalOption)
        && (!gate.trackedEntityId || read(gate.trackedEntityId)?.state !== 'on'));
      const homeAway = input.homeAway, reason = read(homeAway?.reasonEntityId)?.state;
      return done(source.model, phaseFor(loaded, entity), {
        entityId: input.entityId, state: entity?.state, isOn: entity?.state === 'on' || (entity?.entityId.startsWith('climate.') === true && live(entity) && entity.state !== 'off'),
        toggleEnabled: Boolean(loaded && lead && trackingAllowed),
        hvacAction: action?.state ?? lead?.hvacAction, fan: lead?.fanMode, preset: lead?.presetMode, current: lead?.currentTemperature, target: lead?.temperature,
        low: lead?.targetTempLow, high: lead?.targetTempHigh, minTemp: lead?.minTemp, maxTemp: lead?.maxTemp, unit: lead?.unit,
        sensor: numericState(sensor), occupancy: occupancy?.state,
        menuTarget: target, menuMode: selected?.state, menuFan: selected?.fanMode,
        menuModes: selected?.hvacModes, menuFans: selected?.fanModes,
        menuEnabled: loaded && !!selected && !['unknown', 'unavailable'].includes(selected.state) && trackingAllowed,
        homeMode: homeAway ? climateStatus(read(homeAway.modeEntityId)?.state) : undefined,
        homeReason: reason?.trim() && reason !== 'unknown' && reason !== 'unavailable' ? reason : undefined,
        homeAway: homeAway ? selected?.awayModeActive ?? read(homeAway.fallbackEntityId)?.state === 'on' : undefined,
        homeVacation: homeAway ? read(homeAway.vacationEntityId)?.state === 'on' : undefined,
        dialSetpoint: dialRange ? low : finiteNumber(dial?.temperature), dialHigh: dialRange ? high : undefined, dialReading: finiteNumber(dial?.currentTemperature),
        dialAction: dial ? titleCase(dialAction) : undefined, dialThermal: dial ? dialThermal : undefined,
        dialRange: dial ? dialRange : undefined, dialDimmed: dial ? !dialRange && dial.state === 'off' && dialThermal === 'idle' : undefined,
      });
    }
    case 'humidifier@1': {
      const input = source.inputs;
      const power = read(input.powerEntityId), mode = read(input.modeEntityId);
      const mist = read(input.mistLevelEntityId), target = read(input.targetHumidityEntityId);
      const currentHumidity = numericState(read(input.currentHumidityEntityId));
      const tank = read(input.tankRemovedEntityId), water = read(input.waterLowEntityId);
      const tankRemoved = tank?.state === 'on', waterLow = water?.state === 'on';
      const available = live(power), powerOn = available && power!.state === 'on';
      const blocked = !available || tankRemoved || waterLow;
      const modeText = live(mode) ? mode!.state : 'Manual';
      const sleep = modeText === 'Sleep';
      const savedMist = numericState(mist), savedTarget = numericState(target);
      const targetHumidityValid = savedTarget !== undefined && savedTarget >= 40 && savedTarget <= 80;
      const displayedMist = savedMist === undefined ? 5 : Math.min(9, Math.max(1, Math.round(savedMist)));
      const displayedTarget = targetHumidityValid ? Math.round(savedTarget) : 50;
      const fault = tankRemoved ? 'tank' : waterLow ? 'water' : undefined;
      const output = read(input.humidifyingEntityId), humidifying = output?.state === 'on';
      const temperature = read(input.currentTemperatureEntityId), currentTemperature = numericState(temperature);
      const display = read(input.displayEntityId), warm = read(input.warmLevelEntityId);
      const scheduleMaster = read(input.scheduleEnabledEntityId);
      const warmLevel = numericState(warm), timerSeconds = numericState(read(input.timerRemainingEntityId));
      const timer = read(input.timerMinutesEntityId);
      const timerMinutes = numericState(timer);
      const warmSetting = /^[+-]?\d+$/.test(warm?.state ?? '') ? warmLevel ?? 0 : 0;
      const mistSetting = /^[+-]?\d+$/.test(mist?.state ?? '') ? savedMist : undefined;
      const humidityText = currentHumidity === undefined ? 'Unavailable' : `${roundHalfAwayFromZero(currentHumidity)}%`;
      const stateText = !available ? 'Unavailable' : !powerOn ? 'Off' : fault === 'tank' ? 'Tank Removed'
        : fault === 'water' ? 'Water Low' : `${humidifying ? 'Humidifying' : 'On'} • ${humidityText}`;
      // Info readouts follow their own input availability, not the power switch's phase.
      const reading = (text: string | undefined, tone: HumidifierInfoTone = 'neutral'): HumidifierInfoReadout | null =>
        text === undefined ? null : { text, tone };
      const info = {
        output: !available || ![output, tank, water].every(live) ? null
          : fault === 'tank' ? reading('Tank Removed', 'danger') : fault === 'water' ? reading('Water Low', 'warning')
            : humidifying ? reading('Humidifying', 'active') : powerOn ? reading('Idle', 'ok') : reading('Off'),
        water: live(water) ? fault ? reading('Low', 'warning') : reading('OK', 'ok') : null,
        tank: live(tank) ? tankRemoved ? reading('Removed', 'danger') : reading('Installed', 'ok') : null,
        mode: live(mode) && ['Manual', 'Target Humidity', 'Sleep'].includes(modeText)
          ? reading(modeText === 'Target Humidity' ? 'Auto Humidity' : modeText) : null,
        display: live(display) ? reading(display?.state === 'on' ? 'On' : 'Off') : null,
        warm: warmLevel === undefined ? null : reading(['Off', 'Low', 'Medium', 'High'][warmSetting] ?? `Level ${warmSetting}`),
        humidity: currentHumidity === undefined ? null : reading(humidityText),
        temperature: currentTemperature === undefined ? null : reading(`${roundHalfAwayFromZero(currentTemperature)}${temperature?.unit ?? '°'}`),
        mist: !available || savedMist === undefined ? null
          : reading(powerOn ? mistSetting === undefined ? 'Unavailable' : `Level ${mistSetting}` : `Saved ${mistSetting ?? 5}`),
        timer: timerSeconds === undefined ? null : reading(timerSeconds <= 0 ? 'Off' : formatDuration('compact', 'seconds', timerSeconds)),
      } satisfies HumidifierInfoReadings;
      return done(source.model, phaseFor(loaded, power), {
        stateText, powerOn, mode: modeText, fault, info,
        displayOn: live(display) ? display!.state === 'on' : undefined,
        schedulingOn: live(scheduleMaster) ? scheduleMaster?.state === 'on' : undefined,
        timerMinutes: timerMinutes === undefined ? 0 : Math.min(720, Math.max(0, Math.round(timerMinutes))),
        timerAvailable: live(timer),
        mistLevel: live(mist) ? powerOn ? displayedMist : 0 : undefined,
        currentMistLevel: powerOn && !blocked && live(mist) ? savedMist : undefined,
        targetHumidity: live(target) ? displayedTarget : undefined,
        currentHumidity, humidityText,
        canSetMist: !blocked && !sleep && live(mist),
        canSetTarget: !blocked && modeText === 'Target Humidity' && live(target),
        targetHumidityValid,
        canTogglePower: available && (powerOn || fault === undefined),
        canToggleDisplay: available && powerOn && !sleep && fault === undefined && live(display),
      });
    }
    case 'custom-lights@1': {
      const input = source.inputs, manual = read(input.manualEntityId), mode = read(input.modeEntityId);
      return done(source.model, phaseFor(loaded, manual, mode), {
        manualEntityId: input.manualEntityId, manualOn: manual?.state === 'on', mode: live(mode) ? mode!.state : undefined, modes: input.fallbackModes, customMode: input.customMode,
        manualTitle: input.manualTitle, modeTitle: input.modeTitle, sectionTitle: input.sectionTitle,
        swatch: input.palettes.find(palette => palette.mode === (mode?.state ?? input.customMode))?.colors.map(color => `rgb(${color.red} ${color.green} ${color.blue})`),
      });
    }
    case 'sprinkler-controller@1': {
      const c = source.inputs.controller, battery = read(c.batteryEntityId), next = read(c.nextWateringEntityId), hub = read(c.hubConnectedEntityId);
      const zones = c.zones.map(zone => ({ valve: read(zone.valveEntityId)?.state ?? null, program: read(zone.programEntityId)?.state ?? null, last: live(read(zone.historyEntityId)) ? read(zone.historyEntityId)!.state : null }));
      const percent = numericState(battery);
      return done(source.model, phaseFor(loaded, battery, next, hub, read(c.stateEntityId)), {
        title: c.title, batteryPercent: percent, batteryLow: percent !== undefined && percent <= source.inputs.lowBatteryPercent,
        next: live(next) ? next!.state : undefined, hubConnected: live(hub) ? hub!.state === 'on' : undefined, fault: read(c.faultEntityId)?.state === 'on',
        mode: read(c.modeEntityId)?.state, rainDelay: read(c.rainDelayEntityId)?.state === 'on', smart: read(c.smartWateringEntityId)?.state === 'on',
        watering: zones.some(zone => zone.valve === 'open'), stateText: read(c.stateEntityId)?.state, zones, last: zones.find(zone => zone.last)?.last,
      });
    }
    case 'vacuum@1': {
      const d = source.inputs, entity = read(d.entityId), battery = read(d.batteryEntityId), pick = (id?: string) => live(read(id)) ? read(id)!.state : undefined;
      const text = (id: string) => { const found = read(id); return live(found) ? `${found!.state}${found!.unit ? ` ${found!.unit}` : ''}` : null; };
      return done(source.model, phaseFor(loaded, entity), {
        state: entity?.state, battery: numericState(battery) ?? (live(entity) ? entity!.batteryLevel : undefined), status: pick(d.statusEntityId), error: pick(d.errorEntityId),
        mode: pick(d.modeTextEntityId) ?? pick(d.modeEntityId), fan: pick(d.fanEntityId), water: pick(d.waterEntityId), passes: pick(d.passesEntityId),
        // The `options` of each select, for the pull-down menus (`VacuumController.setting`).
        modeOptions: optionsOf(read(d.modeEntityId)), fanOptions: optionsOf(read(d.fanEntityId)), waterOptions: optionsOf(read(d.waterEntityId)), passesOptions: optionsOf(read(d.passesEntityId)),
        dock: pick(d.dockControls?.dockStatusEntityId),
        consumables: d.consumables.map(item => ({ title: item.title, text: text(item.entityId) })),
        autoRooms: d.autoCleanDisabledRooms.map(room => ({ title: room.title, on: read(room.entityId)?.state === 'on' })),
        zones: d.zones.map(zone => ({ title: zone.title, icon: zone.icon, mapName: zone.mapName ?? zone.title, on: read(zone.entityId)?.state === 'on' })),
        mapId: d.vacuumMapId,
        autoTitle: d.autoCleanControl?.title, autoEntityId: d.autoCleanControl?.entityId, autoKind: d.autoCleanControl?.kind,
      });
    }
    case 'media-remote@1': {
      const provider = sources.get(source.inputs.providerId);
      if (!provider || provider.kind !== 'model' || provider.model !== 'media-remote-config@1') return done(source.model, loaded ? 'unavailable' : 'loading', {});
      const c = provider.inputs, media = read(c.mediaEntityId), volume = read(c.volumeEntityId);
      const device = (title: string, entityId: string, stateEntityIds: string[] | undefined, activeStates: string[], labels: Record<string, string>, key?: string) => {
        const entity = read(stateEntityIds?.[0] ?? entityId), state = entity?.state;
        return { title, key: key ?? null, state: state ?? null, text: state && !isDeadState(state) ? labels[state] ?? null : null, active: !!state && activeStates.includes(state) };
      };
      const sync = c.lightSync, input = sync ? read(sync.hdmiInputEntityId) : undefined, inputOptions = optionsOf(input);
      return done(source.model, phaseFor(loaded, media, volume), {
        mediaState: media?.state, isOn: live(media) && !['off', 'standby'].includes(media!.state), volume: volume?.volumeLevel, muted: volume?.isVolumeMuted,
        apps: c.apps.map(app => {
          const entity = read(app.stateEntityId);
          return { title: app.title, available: !app.stateEntityId || live(entity), active: !!entity && app.activeStates.includes(entity.state) };
        }),
        devices: c.devices.map(item => device(item.title, item.entityId, item.stateEntityIds, item.activeStates, item.stateLabels)),
        cards: c.cards.map(item => device(item.configuration.title, item.configuration.entityId, item.configuration.stateEntityIds, item.configuration.activeStates, item.configuration.stateLabels, item.key)),
        hue: sync ? { power: read(sync.powerEntityId)?.state ?? null, sync: read(sync.lightSyncEntityId)?.state ?? null, mode: read(sync.syncModeEntityId)?.state ?? null,
          intensity: read(sync.intensityEntityId)?.state ?? null, brightness: numericState(read(sync.brightnessEntityId)) ?? null, input: input?.state ?? null,
          inputOptions, inputAvailable: live(input) && inputOptions.length > 0,
          connected: sync.hdmiStatusEntityIds.map(id => read(id)?.state ?? null) } : undefined,
      });
    }
    default: return undefined;
  }
}
