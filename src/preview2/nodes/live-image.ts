import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Operand } from '../../shared/composition/expression';
import type { HttpRequestRef } from '../../shared/composition/http-request';
import { evaluateOperand } from '../evaluate';
import { useRender } from '../render-context';
import { broker } from '../../workspace2/connections/api';
import { getHttpCapture, subscribeHttpCapture, httpCaptureVersion } from '../../shared/http-preview';

export function pictureType(bytes: Uint8Array): string {
  const at = (index: number) => bytes[index];
  if (at(0) === 0x89 && at(1) === 0x50) return 'image/png';
  if (at(0) === 0xff && at(1) === 0xd8) return 'image/jpeg';
  if (at(0) === 0x47 && at(1) === 0x49) return 'image/gif';
  if (at(0) === 0x52 && at(1) === 0x49 && at(8) === 0x57) return 'image/webp';
  return 'image/svg+xml';
}
export const canonicalParams = (params: Record<string, unknown>): string => JSON.stringify(Object.keys(params).sort().map(key => [key, params[key]]));
const cache = new Map<string, string>(), inFlight = new Map<string, Promise<string | undefined>>();
const waiting: (() => void)[] = [];
let active = 0;
const drain = () => { while (active < 4 && waiting.length) waiting.shift()!(); };
function requestImage(key: string, requestId: string, params: Record<string, unknown>): Promise<string | undefined> {
  const current = inFlight.get(key);
  if (current) return current;
  const job = new Promise<string | undefined>(resolve => {
    const start = () => {
      active++;
      const request = broker<{ image?: { mimeType: string; base64: string } }>(`requests/${requestId}/test`, 'POST', { params })
        .then(result => result.image ? `data:${result.image.mimeType};base64,${result.image.base64}` : undefined)
        .catch(() => undefined);
      void request.then(value => {
        if (value) remember(key, value);
        inFlight.delete(key);
        active--;
        drain();
        resolve(value);
      });
    };
    if (active < 4) start();
    else waiting.push(start);
  });
  inFlight.set(key, job);
  return job;
}
const remember = (key: string, value: string) => { if (!cache.has(key) && cache.size >= 64) cache.delete(cache.keys().next().value!); cache.set(key, value); };
export function useEntityPicture(entityId: string | undefined, refreshSeconds?: number, revision?: string): string | undefined {
  return useEntityPictureResult(entityId, refreshSeconds, revision).url;
}
export function useEntityPictureResult(entityId: string | undefined, refreshSeconds?: number, revision?: string): { url?: string; failed: boolean } {
  const { entityPicture, mapPicture, mode } = useRender();
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const held = useRef<{ entity?: string; url?: string }>({});
  useEffect(() => {
    if (held.current.entity !== entityId) { if (held.current.url) URL.revokeObjectURL(held.current.url); held.current = { entity: entityId }; setUrl(undefined); setFailed(false); }
    const picture = entityPicture ?? mapPicture;
    if (!entityId || !picture) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (typeof document !== 'undefined' && document.hidden && held.current.url) { schedule(); return; }
      try {
        const bytes = await picture(entityId, abort.signal);
        if (abort.signal.aborted) return;
        if (!bytes) { if (!held.current.url) setFailed(true); schedule(); return; }
        const next = URL.createObjectURL(new Blob([bytes], { type: pictureType(new Uint8Array(bytes)) }));
        if (typeof Image !== 'undefined' && bytes.byteLength > 8) { try { await new Promise<void>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(); image.onerror = reject; image.src = next; }); } catch { URL.revokeObjectURL(next); if (!held.current.url) setFailed(true); schedule(); return; } }
        if (abort.signal.aborted) { URL.revokeObjectURL(next); return; }
        const old = held.current.url; held.current.url = next; setUrl(next); setFailed(false); if (old) URL.revokeObjectURL(old);
      } catch { if (!held.current.url) setFailed(true); }
      schedule();
    };
    const schedule = () => { if (mode === 'use' && refreshSeconds && !abort.signal.aborted) timer = setTimeout(() => { void load(); }, refreshSeconds * 1000); };
    void load();
    return () => { abort.abort(); if (timer) clearTimeout(timer); };
  }, [entityId, entityPicture, mapPicture, mode, refreshSeconds, revision]);
  useEffect(() => () => { if (held.current.url) URL.revokeObjectURL(held.current.url); }, []);
  return { url, failed };
}
export function useStaticPicture(path: string | undefined): string | undefined {
  const { staticPicture } = useRender();
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!path || !staticPicture) { setUrl(undefined); return; }
    const abort = new AbortController();
    let current: string | undefined;
    void staticPicture(path, abort.signal).then(bytes => {
      if (!bytes || abort.signal.aborted) return;
      current = URL.createObjectURL(new Blob([bytes], { type: pictureType(new Uint8Array(bytes)) }));
      setUrl(current);
    }).catch(() => { if (!abort.signal.aborted) setUrl(undefined); });
    return () => { abort.abort(); if (current) URL.revokeObjectURL(current); setUrl(undefined); };
  }, [path, staticPicture]);
  return url;
}
export function useHttpImage(reference: HttpRequestRef | undefined, refreshSeconds?: number): string | undefined { return useHttpImageResult(reference,refreshSeconds).url; }
export function useHttpImageResult(reference: HttpRequestRef | undefined, refreshSeconds?: number): { url?: string; failed: boolean } {
  const { env, httpConnected, mode } = useRender();
  const captureVersion = useSyncExternalStore(subscribeHttpCapture, httpCaptureVersion, () => 0);
  const params: Record<string, unknown> = {};
  let ready = true;
  for (const [key, operand] of Object.entries(reference?.params ?? {})) {
    const result = evaluateOperand(operand as Operand, env);
    if (result.status !== 'value' || result.value === null) { ready = false; continue; }
    params[key] = result.value;
  }
  const key = reference && ready ? `${reference.requestId}:${canonicalParams(params)}` : undefined;
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const held = useRef<{ key?: string; url?: string }>({});
  useEffect(() => {
    let cancelled = false;
    if (held.current.key !== key) { held.current = { key }; setFailed(false); }
    if (!reference || !key) { setUrl(undefined); return; }
    const saved = getHttpCapture(`http-request-image:${key}`) ?? (Object.keys(params).length === 0 ? getHttpCapture(`http-request-image:${reference.requestId}`) : undefined);
    if (saved) { remember(key, saved); held.current.url = saved; setUrl(saved); setFailed(false); }
    else if (cache.has(key)) { const found = cache.get(key); held.current.url = found; setUrl(found); setFailed(false); }
    else if (!held.current.url) setUrl(undefined);
    const load = () => {
      if (!httpConnected) return;
      void requestImage(key, reference.requestId, params).then(value => { if (cancelled) return; if (value) { held.current.url = value; setUrl(value); setFailed(false); } else if (!held.current.url) setFailed(true); });
    };
    if (httpConnected) load();
    const timer = mode === 'use' && refreshSeconds && httpConnected ? setInterval(load, refreshSeconds * 1000) : undefined;
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [key, httpConnected, mode, refreshSeconds, captureVersion]);
  return { url, failed };
}
