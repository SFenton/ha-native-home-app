import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { loadConfig } from '../server/config';
import { applyAppOptions } from '../server/launch';
import { StudioStore } from '../server/store';
import type { CompositionDraft } from '../src/shared/composition/workspace';
import { fakeHomeAssistant } from './fake-ha-publication';

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

const apiKey = 'synthetic-hass-app-api-key-24plus';
const wrongApiKey = 'synthetic-wrong-hass-api-key-9999';
const haToken = 'synthetic-ha-backend-token-0001';

async function hostedFixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hosted-studio-api-'));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const dataDir = path.join(dir, 'studio');
  const optionsPath = path.join(dir, 'options.json');
  await writeFile(optionsPath, JSON.stringify({ auth_token: apiKey, enable_live_actions: false }), 'utf8');

  const ha = await fakeHomeAssistant({ token: haToken });
  cleanup.push(() => ha.close());

  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: '4800',
    DATA_DIR: dataDir,
    HA_URL: ha.url,
    HA_TOKEN: haToken,
  };
  const loadedOptions = await applyAppOptions(env, optionsPath);
  expect(loadedOptions?.auth_token).toBe(apiKey);
  expect(env.STUDIO_AUTH_TOKEN).toBe(apiKey);

  const config = {
    ...loadConfig(env),
    // Simulate Supervisor Ingress active alongside the configured HASS app auth_token.
    ingress: { proxyAddress: '172.30.32.2', path: '/api/hassio_ingress/synthetic-studio' },
  };
  const store = await StudioStore.open(config.dataDir);
  cleanup.push(() => store.close());
  const application = createApp(store, config);
  application.app.use(application.errorHandler);
  const server = http.createServer(application.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanup.push(async () => {
    application.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (endpoint: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${endpoint}`, {
      method,
      headers: {
        ...headers,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  return { base, dataDir, store, ha, call };
}

describe('hosted Studio API updates with the Home Assistant app API key', () => {
  it('loads auth_token from Home Assistant options.json and fails closed on invalid options', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'hass-options-'));
    cleanup.push(() => rm(dir, { recursive: true, force: true }));

    const env: NodeJS.ProcessEnv = { NODE_ENV: 'production' };
    expect(await applyAppOptions(env, path.join(dir, 'missing.json'))).toBeNull();
    expect(env.STUDIO_AUTH_TOKEN).toBeUndefined();

    const nullablePath = path.join(dir, 'nullable.json');
    await writeFile(nullablePath, JSON.stringify({ auth_token: null, enable_live_actions: false }), 'utf8');
    expect(await applyAppOptions(env, nullablePath)).toEqual({ auth_token: '', enable_live_actions: false });
    expect(env.STUDIO_AUTH_TOKEN).toBeUndefined();

    const validPath = path.join(dir, 'valid.json');
    await writeFile(validPath, JSON.stringify({ auth_token: apiKey, enable_live_actions: false }), 'utf8');
    await applyAppOptions(env, validPath);
    expect(loadConfig(env).authToken).toBe(apiKey);

    const shortPath = path.join(dir, 'short.json');
    await writeFile(shortPath, JSON.stringify({ auth_token: 'too-short' }), 'utf8');
    const shortEnv: NodeJS.ProcessEnv = { NODE_ENV: 'production' };
    await applyAppOptions(shortEnv, shortPath);
    expect(() => loadConfig(shortEnv)).toThrow('at least 24 characters');

    const badPath = path.join(dir, 'bad.json');
    await writeFile(badPath, JSON.stringify({ auth_token: apiKey, unknown_option: true }), 'utf8');
    await expect(applyAppOptions({}, badPath)).rejects.toThrow('Invalid Home Assistant app options');
  });

  it('accepts draft updates, note updates, and HA publications via Bearer auth_token in hosted production mode', async () => {
    const f = await hostedFixture();
    const bearer = { Authorization: `Bearer ${apiKey}` };

    // Unauthenticated and wrong-key calls are rejected without touching the draft.
    expect((await f.call('/native/api/draft')).status).toBe(401);
    expect((await f.call('/native/api/draft', 'GET', undefined, { Authorization: `Bearer ${wrongApiKey}` })).status).toBe(401);

    const initial: CompositionDraft = await (await f.call('/native/api/draft', 'GET', undefined, bearer)).json();
    expect(initial.revision).toBe(1);

    const updatedDocument = { ...initial.document, name: 'Updated via hosted Studio API key' };
    expect((await f.call('/native/api/draft', 'PUT', { document: updatedDocument, expectedRevision: initial.revision })).status).toBe(401);
    expect((await f.call('/native/api/draft', 'PUT', { document: updatedDocument, expectedRevision: initial.revision }, { Authorization: `Bearer ${wrongApiKey}` })).status).toBe(401);
    expect(f.store.native.getDraft().revision).toBe(1);

    // Validate and send the update using the HASS app API key (no Ingress headers needed).
    const validated = await f.call('/native/api/validate', 'POST', { document: updatedDocument }, bearer);
    expect(validated.status).toBe(200);
    expect((await validated.json()).valid).toBe(true);

    const savedResponse = await f.call('/native/api/draft', 'PUT', {
      document: updatedDocument,
      expectedRevision: initial.revision,
    }, bearer);
    expect(savedResponse.status).toBe(200);
    const saved: CompositionDraft = await savedResponse.json();
    expect(saved.revision).toBe(2);
    expect(saved.document.name).toBe('Updated via hosted Studio API key');

    // Publish the updated draft to Home Assistant via the API endpoint.
    const haPublishResponse = await f.call('/native/api/ha/publish', 'POST', {
      expectedRevision: saved.revision,
    }, bearer);
    expect(haPublishResponse.status).toBe(200);
    const published = await haPublishResponse.json();
    expect(published.revision).toBe(1);
    expect(published.envelopeSha256).toMatch(/^[a-f0-9]{64}$/);

    const pubSummary = await (await f.call('/native/api/ha/publication', 'GET', undefined, bearer)).json();
    expect(pubSummary.draftIsLive).toBe(true);
    expect(pubSummary.current?.revision).toBe(1);

    // Studio notes endpoint also accepts API-key updates.
    const notesRes = await f.call('/native/api/studio-notes', 'PUT', { listIcons: { 'node:demo-row': 'house.fill' } }, bearer);
    expect(notesRes.status).toBe(200);
    expect(await (await f.call('/native/api/studio-notes', 'GET', undefined, bearer)).json()).toEqual({ listIcons: { 'node:demo-row': 'house.fill' } });

    // Stale revision, invalid document, and cross-origin browser writes are still refused.
    expect((await f.call('/native/api/draft', 'PUT', { document: initial.document, expectedRevision: 1 }, bearer)).status).toBe(409);
    expect((await f.call('/native/api/draft', 'PUT', { document: { ...updatedDocument, unknownField: true }, expectedRevision: 2 }, bearer)).status).toBe(422);
    expect((await f.call('/native/api/draft', 'PUT', { document: updatedDocument, expectedRevision: 2 }, { ...bearer, Origin: 'https://other.invalid' })).status).toBe(403);

    // Persistence across Studio store reopen.
    await f.store.close();
    const reopened = await StudioStore.open(f.dataDir);
    cleanup.push(() => reopened.close());
    expect(reopened.native.getDraft().revision).toBe(2);
    expect(reopened.native.getDraft().document.name).toBe('Updated via hosted Studio API key');
  });

  it('allows verified Supervisor Ingress and API-key updates to coexist on the same hosted instance', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'hosted-coexist-'));
    cleanup.push(() => rm(dir, { recursive: true, force: true }));
    const optionsPath = path.join(dir, 'options.json');
    await writeFile(optionsPath, JSON.stringify({ auth_token: apiKey }), 'utf8');

    const env: NodeJS.ProcessEnv = { NODE_ENV: 'production', DATA_DIR: path.join(dir, 'studio') };
    await applyAppOptions(env, optionsPath);
    const config = {
      ...loadConfig(env),
      ingress: { proxyAddress: '127.0.0.1', path: '/api/hassio_ingress/synthetic-studio' },
    };
    const store = await StudioStore.open(config.dataDir);
    cleanup.push(() => store.close());
    const application = createApp(store, config);
    application.app.use(application.errorHandler);
    const server = http.createServer(application.app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(async () => {
      application.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const bearer = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
    const ingress = {
      'X-Ingress-Path': '/api/hassio_ingress/synthetic-studio',
      'X-Remote-User-Id': 'synthetic-admin',
      'X-Remote-User-Groups': 'system-admin',
    };

    const draft: CompositionDraft = await (await fetch(`${base}/native/api/draft`, { headers: ingress })).json();
    const put = await fetch(`${base}/native/api/draft`, {
      method: 'PUT',
      headers: bearer,
      body: JSON.stringify({ document: { ...draft.document, name: 'Coexisting API update' }, expectedRevision: draft.revision }),
    });
    expect(put.status).toBe(200);

    const seenThroughIngress: CompositionDraft = await (await fetch(`${base}/native/api/draft`, { headers: ingress })).json();
    expect(seenThroughIngress.revision).toBe(2);
    expect(seenThroughIngress.document.name).toBe('Coexisting API update');
  });
});
