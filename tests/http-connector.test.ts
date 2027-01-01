import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { httpRequestAction, httpRequestRef, httpBindingTarget } from '../src/shared/composition/http-request';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { brokerRequest, mapBrokerError } from '../server/http-connections';
import { pictureType } from '../server/ha';
import { fakeHomeAssistant } from './fake-ha-publication';
import { operationSchema } from '../src/shared/composition/form-flow';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { registerHttpConnections } from '../server/http-connections';
import { HttpError } from '../server/store';

const ref = { type: 'http-request', requestId: 'demo-items', params: {} };
const conn = { id: 'demo-api', name: 'Demo', baseUrl: 'https://api.example.invalid', authType: 'none', headers: [], hasSecret: false, allowPrivateNetwork: false, timeoutMs: 10000, maxResponseBytes: 1048576 };
const request = { id: 'demo-items', connectionId: 'demo-api', name: 'Demo', method: 'GET', params: [], pathTemplate: '/', queryTemplate: [], headersTemplate: [], bodyTemplate: { type: 'none' }, responseType: 'json', access: 'authenticated', allowWrite: false, cacheSeconds: 0 };
const cases = JSON.parse(readFileSync('contract/corpus/index.json', 'utf8')).cases.filter((entry: { file: string }) => entry.file.includes('http-'));
describe('HTTP connector', () => {
  it('keeps reference and action schemas strict and literal', () => {
    expect(httpRequestRef.safeParse(ref).success).toBe(true);
    expect(httpRequestRef.safeParse({ ...ref, requestId: 'Demo' }).success).toBe(false);
    expect(httpRequestRef.safeParse({ ...ref, params: undefined }).success).toBe(false);
    expect(httpRequestAction.safeParse({ ...ref, refresh: ['flow'], confirmation: { type: 'policy' } }).success).toBe(true);
    expect(httpRequestAction.safeParse({ ...ref, headers: {} }).success).toBe(false);
    expect(httpBindingTarget({ props: { image: ref } }, 'props/image/requestId')).toBe(true);
    expect(httpBindingTarget({ props: { image: ref } }, 'props/image/type')).toBe(true);
    expect(httpBindingTarget({ props: { image: ref } }, 'props/image/params/value')).toBe(false);
  });
  it('has canonical accepted and rejected HTTP corpus cases', () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
    for (const entry of cases) {
      const envelope = JSON.parse(readFileSync(`contract/corpus/${entry.file}`, 'utf8'));
      try { compileCompositionDocument(envelope.document, { tileInkDefault: false }); expect(entry.outcome).toBe('accept'); }
      catch (error) { expect(entry.outcome).toBe('reject'); expect((error as { issues: unknown[] }).issues[0]).toEqual(entry.issue); }
    }
  });
  it('guards HTTP operation target, body/upload, timeout and URL in body', () => {
    const base = { id: 'demo', kind: 'response', http: { type: 'http-request', requestId: 'demo-items' }, data: [], timeoutSeconds: 30, mode: 'blocking', failureText: { type: 'literal', value: 'Failed' } };
    expect(operationSchema.safeParse(base).success).toBe(true);
    expect(operationSchema.safeParse({ ...base, timeoutSeconds: 31 }).success).toBe(false);
    expect(operationSchema.safeParse({ ...base, target: { type: 'literal', value: 'demo' } }).success).toBe(false);
    expect(operationSchema.safeParse({ ...base, http: { ...base.http, body: { type: 'literal', value: {} }, upload: true } }).success).toBe(false);
    const envelope = JSON.parse(readFileSync('contract/corpus/accept/http-request-valid.json', 'utf8'));
    const document = structuredClone(envelope.document);
    const action = document.pages.flatMap((page: { components: { action?: { type?: string } }[] }) => page.components).find((node: { action?: { type?: string } }) => node.action?.type === 'http-request').action;
    action.body = { type: 'literal', value: '//api.example.invalid' };
    try { compileCompositionDocument(document, { tileInkDefault: false }); expect.unreachable(); }
    catch (error) { expect((error as { issues: { code: string; pointer: string }[] }).issues).toContainEqual({ code: 'invalid_value', pointer: '/document/pages/2/components/2/action/body' }); }
  });
  it('maps every broker code without exposing upstream text', () => {
    const table = { invalid_format: 400, invalid_param: 400, body_invalid: 400, write_not_allowed: 400, confirm_write_required: 400, forbidden: 403, unauthorized: 403, not_found: 404, request_unavailable: 404, conflict: 409, in_use: 409, response_too_large: 413, upload_too_large: 413, unsupported_media_type: 415, rate_limited: 429, upstream_status: 502, upstream_unreachable: 502, address_blocked: 502, insecure_transport: 502, redirect_blocked: 502, unsupported_content: 502, secret_required: 502, storage_unavailable: 503, broker_unavailable: 503, upstream_timeout: 504 };
    for (const [code, status] of Object.entries(table)) expect(mapBrokerError('test', code)).toMatchObject({ status, details: { reason: code } });
    expect(mapBrokerError('test', 'private raw value').status).toBe(503);
    expect(pictureType(Buffer.from([0xff, 0xd8, 0xff]))).toBe('image/jpeg');
  });
  it('normalizes omitted broker body limits and preserves explicit limits', () => {
    expect(brokerRequest.parse({ ...request, bodyTemplate: { type: 'client-json' } }).bodyTemplate).toEqual({ type: 'client-json', maxBytes: 262144 });
    expect(brokerRequest.parse({ ...request, bodyTemplate: { type: 'client-json', maxBytes: 2048 } }).bodyTemplate).toEqual({ type: 'client-json', maxBytes: 2048 });
    expect(brokerRequest.parse({ ...request, bodyTemplate: { type: 'upload', encoding: 'binary', contentTypes: ['image/png'] } }).bodyTemplate).toEqual({ type: 'upload', encoding: 'binary', contentTypes: ['image/png'], maxBytes: 15728640 });
    expect(brokerRequest.parse({ ...request, bodyTemplate: { type: 'upload', encoding: 'binary', contentTypes: ['image/png'], maxBytes: 2048 } }).bodyTemplate).toEqual({ type: 'upload', encoding: 'binary', contentTypes: ['image/png'], maxBytes: 2048 });
  });
  it('routes JSON, mismatched IDs, response validation and secret refusal', async () => {
    const fake = await fakeHomeAssistant({ token: 'demo-token', broker: message => {
      if (message.type === 'fenton_home/connections/list') return { revision: 1, connections: [conn] };
      if (message.type === 'fenton_home/requests/list') return { revision: 1, requests: [{ ...request, published: true }] };
      if (message.type === 'fenton_home/connections/put') return { revision: 1, connection: { ...conn, secret: 'never-return' }, secretCleared: false };
      if (message.type === 'fenton_home/requests/put') return { revision: 1, request };
      if (message.type === 'fenton_home/request/test') return { ok: true, status: 200, durationMs: 1, contentType: 'application/json', bytes: 2, body: {} };
      return new Error('forbidden');
    } });
    const app = express(); app.use(express.json()); registerHttpConnections(app, { websocketUrl: fake.url.replace(/^http/, 'ws') + '/api/websocket', token: 'demo-token' });
    app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { if (error instanceof HttpError) res.status(error.status).json({ error: error.message, ...(error.details as object) }); else res.status(400).json({ error: 'invalid' }); });
    const server = http.createServer(app); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/native/api/http`;
    const call = (path: string, method = 'GET', body?: unknown) => fetch(`${base}${path}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    try {
      const list = await call('/connections'); expect(list.status).toBe(200); expect(list.headers.get('cache-control')).toBe('no-store');
      expect((await call('/connections/other', 'PUT', { connection: conn })).status).toBe(400);
      expect((await call('/requests/other', 'PUT', { request })).status).toBe(400);
      const { hasSecret: _secret, ...writable } = conn;
      const leaked = await call('/connections/demo-api', 'PUT', { connection: writable }); expect(leaked.status).toBe(502); expect(await leaked.text()).not.toContain('never-return');
      expect((await call('/requests/demo-items', 'PUT', { request })).status).toBe(200);
      expect((await call('/requests/demo-items/test', 'POST', { params: {} })).status).toBe(200);
    } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await fake.close(); }
  });
});
