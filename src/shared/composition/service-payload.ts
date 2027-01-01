import type { Json } from '../types';

const record = (value: unknown): value is Record<string, Json> => value !== null && typeof value === 'object' && !Array.isArray(value);
export function peelServiceResponse(value: Json): Json {
  return record(value) && record(value.service_response) ? value.service_response : value;
}
export function extractServicePayload(value: Json): Json {
  return peelServiceResponse(record(value) ? value.response ?? null : null);
}
