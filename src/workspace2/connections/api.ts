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
import { useSyncExternalStore } from 'react';
import type { Shape } from '../../shared/composition/pipeline';
import type { Json } from '../../shared/types';
export async function broker<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(apiUrl(`/native/api/http/${path}`), { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The broker could not complete that request.');
  return data as T;
}
export const connectionDraft = (): Connection => ({ id: 'demo-api', name: 'Demo API', baseUrl: 'https://api.example.invalid', authType: 'none', headers: [], allowPrivateNetwork: false, timeoutMs: 10000, maxResponseBytes: 1048576 });
export const requestDraft = (connectionId: string): BrokerRequest => ({ id: 'demo-items', connectionId, name: 'Demo Items', method: 'GET', params: [], pathTemplate: '/', queryTemplate: [], headersTemplate: [], bodyTemplate: { type: 'none' }, responseType: 'json', access: 'authenticated', allowWrite: false, cacheSeconds: 0 });
export const sampleKey = (id: string) => `http-request-sample:${id}`;
const memory = new Map<string, string>(), listeners = new Set<() => void>();
let version = 0;
const notify = () => { version++; listeners.forEach(listener => listener()); };
const get = (key: string) => { try { return sessionStorage.getItem(key) ?? memory.get(key); } catch { return memory.get(key); } };
const put = (key: string, value: string) => { memory.set(key, value); try { sessionStorage.setItem(key, value); } catch { /* session-only fallback */ } notify(); };
const remove = (key: string) => { memory.delete(key); try { sessionStorage.removeItem(key); } catch { /* session-only fallback */ } };
export function useHttpCapture(id?: string): { sample?: Json; image?: string; shape?: Shape } {
  useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => version);
  return id ? { sample: localSample(id), image: localImage(id), shape: localShape(id) } : {};
}
export function localSample(id: string, value?: Json): Json | undefined {
  if (value !== undefined) { put(sampleKey(id), JSON.stringify(value)); return value; }
  try { const raw = get(sampleKey(id)); return raw === undefined ? undefined : JSON.parse(raw) as Json; } catch { return undefined; }
}
const shapeKey = (id: string) => `http-request-shape:${id}`;
export function localShape(id: string, value?: Shape): Shape | undefined {
  if (value) { put(shapeKey(id), JSON.stringify(value)); return value; }
  try { const raw = get(shapeKey(id)); return raw === undefined ? undefined : JSON.parse(raw) as Shape; } catch { return undefined; }
}
export const imageKey = (id: string) => `http-request-image:${id}`;
export function localImage(id: string, value?: { mimeType: string; base64: string }): string | undefined {
  if (value) { const data = `data:${value.mimeType};base64,${value.base64}`; put(imageKey(id), data); return data; }
  return get(imageKey(id));
}
export function clearHttpCapture(id: string): void {
  remove(sampleKey(id)); remove(shapeKey(id)); remove(imageKey(id)); notify();
}
