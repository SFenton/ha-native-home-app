export interface Connection {
  id: string; name: string; baseUrl: string | null; authType: 'none' | 'bearer' | 'api-key-header' | 'api-key-query' | 'basic' | 'ha-internal';
  authHeaderName?: string | null; authQueryParam?: string | null; authUsername?: string | null; headers?: { name: string; value?: string; hasValue?: true }[];
  hasSecret?: boolean; allowPrivateNetwork: boolean; timeoutMs: number; maxResponseBytes: number;
}
export interface BrokerRequest {
  id: string; connectionId: string; name: string; method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  params: { name: string; type: 'string' | 'integer' | 'number' | 'boolean' | 'path' | 'json'; required: boolean; maxLength?: number; enum?: string[]; min?: number; max?: number }[];
  pathTemplate: string; queryTemplate: { name: string; value: string }[]; headersTemplate: { name: string; value: string }[];
  bodyTemplate: { type: 'none' } | { type: 'json'; value: import('../../shared/types').Json } | { type: 'form'; fields: { name: string; value: string }[] }
    | { type: 'client-json'; maxBytes: number } | { type: 'upload'; encoding: 'multipart' | 'binary'; fileField?: string; fields?: { name: string; value: string }[]; contentTypes: string[]; maxBytes: number };
  responseType: 'json' | 'text' | 'binary'; access: 'authenticated' | 'admin'; allowWrite: boolean; cacheSeconds: number; published?: boolean;
}
export interface BrokerResult { ok: boolean; status: number; durationMs: number; contentType: string | null; bytes: number; body?: import('../../shared/types').Json; image?: { mimeType: string; base64: string } }
import { apiUrl } from '../../api';
export async function broker<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(apiUrl(`/native/api/http/${path}`), { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The broker could not complete that request.');
  return data as T;
}
export const connectionDraft = (): Connection => ({ id: 'demo-api', name: 'Demo API', baseUrl: 'https://api.example.invalid', authType: 'none', headers: [], allowPrivateNetwork: false, timeoutMs: 10000, maxResponseBytes: 1048576 });
export const requestDraft = (connectionId: string): BrokerRequest => ({ id: 'demo-items', connectionId, name: 'Demo Items', method: 'GET', params: [], pathTemplate: '/', queryTemplate: [], headersTemplate: [], bodyTemplate: { type: 'none' }, responseType: 'json', access: 'authenticated', allowWrite: false, cacheSeconds: 0 });
export const sampleKey = (id: string) => `http-request-sample:${id}`;
export function localSample(id: string, value?: unknown): unknown {
  if (value !== undefined) { try { sessionStorage.setItem(sampleKey(id), JSON.stringify(value)); } catch { /* private preview storage unavailable */ } return value; }
  try { return JSON.parse(sessionStorage.getItem(sampleKey(id)) ?? 'null'); } catch { return null; }
}
export const imageKey = (id: string) => `http-request-image:${id}`;
export function localImage(id: string, value?: { mimeType: string; base64: string }): string | undefined {
  try {
    if (value) sessionStorage.setItem(imageKey(id), `data:${value.mimeType};base64,${value.base64}`);
    return sessionStorage.getItem(imageKey(id)) ?? undefined;
  } catch { return undefined; }
}
