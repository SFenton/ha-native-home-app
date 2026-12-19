import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { chromium } from '@playwright/test';

const image = process.argv[2] ?? 'native-home-studio:check';
const token = randomBytes(32).toString('hex');
let container;
let volume;
let proxy;
let browser;
const docker = (...args) => execFileSync('docker', args, {
  encoding: 'utf8',
  env: { ...process.env, STUDIO_AUTH_TOKEN: token },
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim();

async function waitUntilReady(base) {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const response = await fetch(`${base}/api/health`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) return;
    } catch (error) {
      if (!(error instanceof TypeError) && error.name !== 'TimeoutError') throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('Production container did not become ready within 10 seconds.');
}

try {
  volume = docker('volume', 'create');
  container = docker('run', '--detach', '--publish', '127.0.0.1::4800',
    '--mount', `type=volume,source=${volume},target=/data`,
    '--env', 'STUDIO_AUTH_TOKEN', '--env', 'PORT=4800', image);
  const bindings = JSON.parse(docker('inspect', '--format', '{{json .NetworkSettings.Ports}}', container));
  let base = `http://127.0.0.1:${bindings['4800/tcp'][0].HostPort}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  await waitUntilReady(base);

  assert.equal((await fetch(`${base}/native/api/draft`)).status, 401, 'Direct API access must require authentication');
  const signIn = await fetch(base);
  assert.equal(signIn.status, 401);
  assert.match(await signIn.text(), /Sign in/i);
  const page = await fetch(base, { headers });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /S\+H Studio/);
  const asset = html.match(/src="(\.\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset, 'Built HTML must use relative asset paths for Ingress');
  assert.equal((await fetch(new URL(asset, `${base}/`), { headers })).status, 200);

  const nativeDraft = await (await fetch(`${base}/native/api/draft`, { headers })).json();
  assert.equal(nativeDraft.document.schemaVersion, '2.0');
  nativeDraft.document.name = 'Native container persistence check';
  const nativeValidation = await fetch(`${base}/native/api/validate`, {
    method: 'POST', headers, body: JSON.stringify({ document: nativeDraft.document }),
  });
  assert.equal(nativeValidation.status, 200);
  assert.equal((await nativeValidation.json()).valid, true);
  const nativeSavedResponse = await fetch(`${base}/native/api/draft`, {
    method: 'PUT', headers,
    body: JSON.stringify({ document: nativeDraft.document, expectedRevision: nativeDraft.revision }),
  });
  assert.equal(nativeSavedResponse.status, 200);
  const nativeSaved = await nativeSavedResponse.json();
  const nativePublishedResponse = await fetch(`${base}/native/api/publish`, {
    method: 'POST', headers, body: JSON.stringify({ expectedRevision: nativeSaved.revision }),
  });
  assert.equal(nativePublishedResponse.status, 200);
  const nativePublished = await nativePublishedResponse.json();
  assert.deepEqual(nativePublished.document, nativeDraft.document);

  docker('restart', container);
  const restartedBindings = JSON.parse(docker('inspect', '--format', '{{json .NetworkSettings.Ports}}', container));
  base = `http://127.0.0.1:${restartedBindings['4800/tcp'][0].HostPort}`;
  await waitUntilReady(base);
  const restored = await (await fetch(`${base}/native/api/draft`, { headers })).json();
  assert.equal(restored.revision, nativeSaved.revision);
  assert.equal(restored.document.name, 'Native container persistence check');

  docker('stop', '--time', '10', container);
  docker('rm', container);
  container = undefined;
  // Verify the Home Assistant app path: auth_token comes solely from /data/options.json (no STUDIO_AUTH_TOKEN env var).
  docker('run', '--rm', '--mount', `type=volume,source=${volume},target=/data`,
    '--env', 'STUDIO_AUTH_TOKEN', image,
    'node', '-e', 'require("node:fs").writeFileSync("/data/options.json", JSON.stringify({ auth_token: process.env.STUDIO_AUTH_TOKEN, enable_live_actions: false }))');
  container = docker('run', '--detach', '--publish', '127.0.0.1::4800',
    '--mount', `type=volume,source=${volume},target=/data`,
    '--env', 'PORT=4800', image);
  const replacementBindings = JSON.parse(docker('inspect', '--format', '{{json .NetworkSettings.Ports}}', container));
  base = `http://127.0.0.1:${replacementBindings['4800/tcp'][0].HostPort}`;
  await waitUntilReady(base);
  const draftAfterReplacement = await (await fetch(`${base}/native/api/draft`, { headers })).json();
  assert.equal(draftAfterReplacement.revision, nativeSaved.revision);
  assert.deepEqual(draftAfterReplacement.document, nativeSaved.document);
  assert.equal((await fetch(`${base}/native/api/draft`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document: draftAfterReplacement.document, expectedRevision: draftAfterReplacement.revision }),
  })).status, 401, 'Unauthenticated API update must be rejected when auth_token is loaded from options.json');
  assert.equal((await fetch(`${base}/native/api/draft`, {
    method: 'PUT', headers: { Authorization: 'Bearer wrong-token-0000000000000000', 'Content-Type': 'application/json' },
    body: JSON.stringify({ document: draftAfterReplacement.document, expectedRevision: draftAfterReplacement.revision }),
  })).status, 401, 'Wrong API key must be rejected when auth_token is loaded from options.json');
  const updatedDoc = { ...draftAfterReplacement.document, name: 'Hosted options.json API update' };
  const apiUpdateResponse = await fetch(`${base}/native/api/draft`, {
    method: 'PUT', headers,
    body: JSON.stringify({ document: updatedDoc, expectedRevision: draftAfterReplacement.revision }),
  });
  assert.equal(apiUpdateResponse.status, 200, 'API update with HASS options.json auth_token must succeed');
  const apiUpdated = await apiUpdateResponse.json();
  assert.equal(apiUpdated.revision, draftAfterReplacement.revision + 1);
  assert.equal(apiUpdated.document.name, 'Hosted options.json API update');
  const nativeAfterReplacement = await (await fetch(`${base}/native/api/published`, { headers })).json();
  assert.deepEqual(nativeAfterReplacement, nativePublished, 'The publication must survive container replacement');

  const mount = '/api/hassio_ingress/studio-test/';
  const escapedRequests = [];
  proxy = http.createServer((request, response) => {
    if (!request.url?.startsWith(mount)) {
      escapedRequests.push(request.url);
      response.writeHead(404).end();
      return;
    }
    const upstream = http.request(new URL(request.url.slice(mount.length), `${base}/`), {
      method: request.method,
      headers: { ...request.headers, authorization: `Bearer ${token}` },
    }, result => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    });
    upstream.on('error', () => { response.writeHead(502).end(); });
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  const address = proxy.address();
  assert.ok(address && typeof address !== 'string');
  browser = await chromium.launch();
  const tab = await browser.newPage();
  const browserErrors = [];
  tab.on('pageerror', error => browserErrors.push(error.message));
  await tab.goto(`http://127.0.0.1:${address.port}${mount}`);
  await tab.getByRole('button', { name: 'Publish' }).waitFor();
  await tab.locator('[data-preview-root]').first().waitFor();
  const mountedNative = await fetch(`http://127.0.0.1:${address.port}${mount}native/api/published`);
  assert.equal(mountedNative.status, 200);
  assert.deepEqual(await mountedNative.json(), nativePublished);
  assert.deepEqual(browserErrors, []);
  assert.deepEqual(escapedRequests.filter(url => url?.startsWith('/api/') || url?.startsWith('/native/')), []);
} finally {
  await browser?.close();
  if (proxy) {
    proxy.closeAllConnections();
    await new Promise(resolve => proxy.close(resolve));
  }
  if (container) {
    docker('stop', '--time', '10', container);
    docker('rm', container);
  }
  if (volume) docker('volume', 'rm', volume);
}
console.log('Production container: auth, save/publish, restart/replacement persistence, mounted-path routing, and cleanup passed.');
