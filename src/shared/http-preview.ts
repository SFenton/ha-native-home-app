import type { Json } from './types';

export const sampleKey = (id: string) => `http-request-sample:${id}`;
const memory = new Map<string, string>(), listeners = new Set<() => void>();
let version = 0;
export const notifyHttpCapture = () => { version++; listeners.forEach(listener => listener()); };
export const subscribeHttpCapture = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const httpCaptureVersion = () => version;
export const getHttpCapture = (key: string) => { try { return sessionStorage.getItem(key) ?? memory.get(key); } catch { return memory.get(key); } };
export const putHttpCapture = (key: string, value: string) => { memory.set(key, value); try { sessionStorage.setItem(key, value); } catch { /* session-only fallback */ } notifyHttpCapture(); };
export const removeHttpCapture = (key: string) => { memory.delete(key); try { sessionStorage.removeItem(key); } catch { /* session-only fallback */ } };

/** A request's saved preview answer; absent and explicitly saved JSON null stay distinct. */
export function localSample(id: string, value?: Json): Json | undefined {
  if (value !== undefined) { putHttpCapture(sampleKey(id), JSON.stringify(value)); return value; }
  try { const raw = getHttpCapture(sampleKey(id)); return raw === undefined ? undefined : JSON.parse(raw) as Json; } catch { return undefined; }
}
