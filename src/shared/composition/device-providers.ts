import { z } from 'zod/v4';
import { identifierSchema as id } from '../validation';
import { visibilityFields } from './expression';
import { foldSideSchema } from './fold-sides';

const object = z.strictObject;
const text = (max: number, blank = false) => z.string().max(max).refine(v => blank || Boolean(v.trim()));
const title = text(240), label = text(80);
const entity = z.string().max(160).regex(/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/);
const bedConfiguration = object({
  id, title, side: z.enum(['left', 'right']), owner: id, climateEntityId: entity, targetLevelEntityId: entity,
  schedulePhaseEntityId: entity, stageLevelEntityIds: object({ bedtime: entity, asleep: entity, dawn: entity }),
  alarmStateEntityId: entity,
  alarmSnoozeButtonEntityId: entity, alarmStopButtonEntityId: entity, hotFlashActiveEntityId: entity,
  hotFlashButtonEntityId: entity, hotFlashCancelButtonEntityId: entity, hotFlashRestoreAtEntityId: entity,
  hotFlashTimerEntityId: entity, heartRateEntityId: entity, breathingRateEntityId: entity, hrvEntityId: entity,
  pumpClogEntityId: entity, pumpStallEntityId: entity, pumpLoopTemperatureEntityId: entity, pumpRpmEntityId: entity,
});
export const bedroomConfigurationSchema = object({
  wakeProviderId: id, beds: z.array(object({ providerId: id, configuration: bedConfiguration })).min(1).max(2),
  environment: object({
    scheduleEntityId: entity, householdAwayEntityId: entity,
    wakeLight: object({ id, title, roomTitle: title, statusEntityId: entity, sources: z.array(object({
      id: text(160), side: z.enum(['left', 'right']), alarmLabel: title, alarmsLabel: title, bedId: id,
    })).max(2) }),
  }),
});
export const sprinklerConfigurationSchema = object({
  controller: object({
    id, title, batteryEntityId: entity, faultEntityId: entity, hubConnectedEntityId: entity, modeEntityId: entity,
    nextWateringEntityId: entity, rainDelayEntityId: entity, smartWateringEntityId: entity, stateEntityId: entity,
    zones: z.array(object({ historyEntityId: entity, programEntityId: entity, valveEntityId: entity })).min(1).max(32),
  }),
  lowBatteryPercent: z.number().min(0).max(100),
  defaultStartTime: z.string().max(5).regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/),
});
export const deviceProviderSchemas = [
  object({ id, kind: z.literal('model'), model: z.literal('bedroom-config@1'), inputs: bedroomConfigurationSchema }),
  object({ id, kind: z.literal('model'), model: z.literal('sprinkler-controller@1'), inputs: sprinklerConfigurationSchema }),
] as const;
export const deviceProviderSourceSchema = z.discriminatedUnion('model', deviceProviderSchemas);
export type DeviceProviderSource = z.infer<typeof deviceProviderSourceSchema>;
export const deviceProviderCapabilities = deviceProviderSchemas.map(s => `sh.${s.shape.model.value}`);
export function isDeviceProvider(source: { kind: string; model?: string }): source is DeviceProviderSource {
  return source.kind === 'model' && deviceProviderSchemas.some(s => s.shape.model.value === source.model);
}

/** Semantic parity with ServerUIDeviceProviderValidation; paths are relative to inputs. */
export function deviceProviderIssues(source: DeviceProviderSource): string[] {
  const issues: string[] = [];
  const invalid = (field: string) => { issues.push(`/${field}`); };
  const unique = (values: string[], field: string) => { if (new Set(values).size !== values.length) invalid(field); };
  const domain = (value: string, allowed: string[], field: string) => {
    if (!allowed.includes(value.split('.')[0])) invalid(field);
  };
  switch (source.model) {
    case 'bedroom-config@1': {
      const c = source.inputs;
      unique([...c.beds.map(v => v.providerId), c.wakeProviderId], 'beds');
      unique(c.beds.map(v => v.configuration.id), 'beds'); unique(c.beds.map(v => v.configuration.side), 'beds');
      unique(c.environment.wakeLight.sources.map(v => v.id), 'environment/wakeLight/sources');
      unique(c.environment.wakeLight.sources.map(v => v.side), 'environment/wakeLight/sources');
      c.environment.wakeLight.sources.forEach((v, i) => {
        if (!c.beds.some(b => b.configuration.id === v.bedId && b.configuration.side === v.side))
          invalid(`environment/wakeLight/sources/${i}/bedId`);
      });
      c.beds.forEach(({ configuration: b }, i) => {
        domain(b.climateEntityId, ['climate'], `beds/${i}/configuration/climateEntityId`);
        Object.entries(b.stageLevelEntityIds).forEach(([key, value]) => domain(value, ['input_number'], `beds/${i}/configuration/stageLevelEntityIds/${key}`));
      });
      domain(c.environment.scheduleEntityId, ['sensor'], 'environment/scheduleEntityId');
      domain(c.environment.wakeLight.statusEntityId, ['sensor'], 'environment/wakeLight/statusEntityId');
      break;
    }
    case 'sprinkler-controller@1': {
      const c = source.inputs.controller;
      unique(c.zones.map(v => v.valveEntityId), 'controller/zones'); unique(c.zones.map(v => v.programEntityId), 'controller/zones');
      const domains = { batteryEntityId: 'sensor', faultEntityId: 'binary_sensor', hubConnectedEntityId: 'binary_sensor',
        modeEntityId: 'select', nextWateringEntityId: 'sensor', stateEntityId: 'sensor', rainDelayEntityId: 'switch', smartWateringEntityId: 'switch' } as const;
      for (const key of Object.keys(domains) as (keyof typeof domains)[]) domain(c[key], [domains[key]], `controller/${key}`);
      c.zones.forEach((v, i) => {
        domain(v.valveEntityId, ['valve'], `controller/zones/${i}/valveEntityId`);
        domain(v.programEntityId, ['switch'], `controller/zones/${i}/programEntityId`);
        domain(v.historyEntityId, ['sensor'], `controller/zones/${i}/historyEntityId`);
      });
    }
  }
  return issues;
}

export function deviceControlSchemas<A extends z.ZodType>(action: A) {
  const node = { id, title, layout: object({ span: z.number().int().min(1).max(4).optional(), foldSide: foldSideSchema.optional() }), ...visibilityFields };
  const base = { sourceId: id };
  const zone = z.number().int().min(0).max(31);
  return [
    object({ ...node, type: z.literal('sprinkler-control'), props: z.discriminatedUnion('kind', [
      object({ ...base, kind: z.literal('card'), action }), object({ ...base, kind: z.literal('status') }),
      object({ ...base, kind: z.literal('zone'), zone, action }), object({ ...base, kind: z.literal('program'), zone, action }),
      object({ ...base, kind: z.literal('rain-delay') }), object({ ...base, kind: z.literal('smart-watering') }),
      object({ ...base, kind: z.literal('stop') }), object({ ...base, kind: z.literal('duration'), zone }),
      object({ ...base, kind: z.literal('presets'), zone }), object({ ...base, kind: z.literal('start'), zone }),
      object({ ...base, kind: z.literal('days'), zone }), object({ ...base, kind: z.literal('times'), zone }),
      object({ ...base, kind: z.literal('budget'), zone }), object({ ...base, kind: z.literal('apply'), zone }),
      object({ ...base, kind: z.literal('reload'), zone }),
      object({ ...base, kind: z.literal('program-enabled'), zone }),
      object({ ...base, kind: z.literal('start-program'), zone }),
      object({ ...base, kind: z.literal('water-blocker') }),
    ]) }),
  ] as const;
}
