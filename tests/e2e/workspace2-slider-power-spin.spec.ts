/**
 * The `slider-power-spin` AFTER suite: the power disc arcs only on a power-state transition, in the Studio preview on
 * desktop (1440x900) and phone (390x844), with keyframes, per-scenario timelines and one video per viewport.
 *
 * The suite runs its own Studio against the repo's fake Home Assistant (`tests/fake-ha-publication.ts`), the way the
 * live Data-tab suite does: a dedicated port, a temporary data directory, and the dev server pointed at the fake with
 * `HA_URL`/`HA_TOKEN`, so the page sees real live states and the live stream. The fake confirms the tile's gestures the
 * way a house does — the entity's state changes `ACK_DELAY_MS` after the gesture, and the fake pushes it to the server's
 * `subscribe_entities` stream, which carries it to the page as an update, so the tile's pending declaration resolves the
 * way it does against a live house (condition C3).
 *
 * Fixture: the draft-valid `home-domains` document with one tile shaped like the operator's `tpl-light-tile` — the
 * operator's `light-power` style with the spec's `request` block (`pendingStates` for turn_on/turn_off), a brightness
 * swipe whose `action` (`light.turn_on`) and `zeroAction` (`light.turn_off`) both carry an `optimistic` entry naming the
 * tile's own entity, and the operator's live commit.
 *
 * Scenarios (the operator's acceptance sequence, in order, then the tap), each asserting the arc's whole sequence —
 * a quiet rest before the gesture, the arc's window while the pending state transition is up, and a settled end:
 *  - S1 (A): drag to 0 from on — the drag itself stays quiet (its mid-drag commits declare `on`, equal to the live
 *    state), the arc plays from the release's turn-off declaration, and the drag ends as power-ON ("Turn On");
 *  - S2 (B): drag 0 -> 60 — the drag's FIRST live commit declares `on` (the live state is `off`), so the arc is up
 *    mid-drag, before the release, and stays up until the house confirms; the drag ends as power-OFF ("Turn Off");
 *  - S3 (C): a stay-on drag — one CONTINUOUS drag (60 -> 24 -> 68 -> 1 -> 90) with a short hold at the bottom: the dip
 *    lands inside the zero window, but the hold is shorter than the dwell (one live interval), so the transient dip
 *    fires no zero action — no arc, no in-progress class, the light never blinks off/on;
 *  - S4: a drag to the bottom from on, released a couple of steps short of the mapped zero — the zero window reads it as
 *    the minimum, so the turn-off fires (never a dim turn-on the house clamps); the pending `off`'s arc plays, the face
 *    says the zero word, and the drag ends power-ON;
 *  - S5: the cycle's second leg — a drag up from the bottom across turns on at the dragged brightness (the optimistic
 *    face shows the dragged value), the arc runs mid-drag in the cycle's other direction, and the drag ends power-OFF;
 *  - S6: the hold at the bottom — a sustained hold inside the zero window fires the zero action while the finger is
 *    still down (the power disc inverts to the optimistic `off` and arcs it, in-progress class; the face says the
 *    engine's zero word — once the dwell has snapped the shown to the minimum, Studio's frame draws the engine's
 *    value exactly as native's displayedValue does); the house confirms the held off, and the same gesture dragging
 *    back up resumes normally (the arc runs mid-drag, the release lands the value);
 *  - S0: a tap on the power disc — the arc plays for a second at least, with the optimistic face, and ends as the
 *    confirmed state ("Turn On").
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path, { join } from 'node:path';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { fakeHomeAssistant } from '../fake-ha-publication';
import { seed } from './workspace2-helpers';
import { lightSwipeEnabled, lightSwipeValue } from '../../src/shared/composition/light-operands';
import { addStateTile, newStateTile } from '../../src/shared/composition/state-style-library';

const FAKE_HA_TOKEN = 'fake-ha-token-for-slider-power-spin-e2e';
const STUDIO_TOKEN = 'e2e-token-for-workspace2-tests-0001';
const port = process.env.STUDIO_E2E_SLIDER_PORT ?? '4833';
const BASE = `http://127.0.0.1:${port}`;
const TILE_ID = 'demo-slider-tile';
const ENTITY = 'light.demo_slider';
const RAW = 'src-raw-slider';
/** The house's ack delay before it confirms a call: the state changes this long after the gesture. */
const ACK_DELAY_MS = 700;
/** Where the after-captures land: the tandem evidence directory, else a repo-local folder the tandem runner ignores. */
const EVIDENCE = process.env.TANDEM_EVIDENCE_DIR ?? './evidence';

const home = (JSON.parse(readFileSync(new URL('../../src/preview2/fixtures/home-domains.json', import.meta.url), 'utf8')) as { document: unknown }).document;

/** The operator's `light-power` style with the spec's `request` block (`hass/studio/published.json` plus the block the run publishes). */
const operatorLightPower = {
  actionId: 'power',
  domain: 'light',
  id: 'light-power',
  name: 'Light Power',
  rules: [
    { states: ['on'], class: 'resting', active: true, text: 'On', action: { verb: 'Turn Off', icon: 'power', service: 'turn_off' } },
    { states: ['off'], class: 'resting', active: false, text: 'Off', glyphTint: { type: 'solid-appearance', light: { type: 'solid-rgb', red: 110, green: 110, blue: 115 }, dark: { type: 'solid-rgb', red: 142, green: 142, blue: 147 } }, action: { verb: 'Turn On', icon: 'power', service: 'turn_on' } },
    { states: ['unavailable', 'unknown'], class: 'unknown', active: false, text: 'Unavailable', icon: 'lightbulb.slash' },
  ],
  fallback: { class: 'unknown', active: false, text: 'Unavailable', icon: 'lightbulb.slash' },
  request: { lockoutSeconds: 0, ackTimeoutSeconds: 10, settleTimeoutSeconds: 45, errorHoldSeconds: 4, onTimeout: 'error', pendingStates: { turn_on: 'on', turn_off: 'off' } },
};

/** The home-domains draft with the operator-shaped light tile on the home page. */
function buildDocument() {
  const doc = structuredClone(home) as { stateStyles: { styles: Record<string, unknown>[] }; dataSources: Record<string, unknown>[]; pages: unknown };
  doc.stateStyles.styles = doc.stateStyles.styles.filter(style => (style as { id?: string }).id !== 'light-power');
  doc.stateStyles.styles.push(operatorLightPower);
  doc.dataSources = [...doc.dataSources, { id: RAW, kind: 'ha-entity', entityId: { type: 'literal', value: ENTITY } }];
  const tile = newStateTile(ENTITY, 'Study Lights', undefined, doc.stateStyles as never);
  if (!tile) throw new Error('the light-power style did not resolve a tile');
  tile.id = TILE_ID;
  tile.props = {
    glyphPlacement: 'leading',
    swipe: {
      axis: 'horizontal',
      range: { min: 0, max: 100, step: 1 },
      commit: { mode: 'live', intervalMs: 500, minDelta: 5 },
      value: lightSwipeValue(RAW),
      action: { type: 'call-service', domain: 'light', service: 'turn_on', target: { entity_id: { type: 'literal', value: ENTITY } },
        data: { type: 'object', fields: { brightness_pct: { type: 'control' }, transition: { type: 'literal', value: 0.6 } } },
        optimistic: [{ sourceId: RAW, value: 'on', revertAfterSeconds: 4, failsOnTimeout: false }] },
      zeroAction: { type: 'call-service', domain: 'light', service: 'turn_off', target: { entity_id: { type: 'literal', value: ENTITY } },
        optimistic: [{ sourceId: RAW, value: 'off', revertAfterSeconds: 4, failsOnTimeout: false }] },
      enabledWhen: lightSwipeEnabled(RAW),
      label: 'brightness', format: '{value}%', zeroWord: 'Off', rest: 'grabber', detent: 10,
    },
  };
  return addStateTile(doc as never, 'page-home', tile as never) as unknown as Parameters<typeof seed>[1];
}

// MARK: The Studio against the fake house

type Fake = Awaited<ReturnType<typeof fakeHomeAssistant>>;
let fake: Fake;
let server: ChildProcess;
let data: string;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  fake = await fakeHomeAssistant({
    token: FAKE_HA_TOKEN,
    entities: { [ENTITY]: { state: 'on', attributes: { friendly_name: 'Study Lights', brightness: 128, supported_color_modes: ['brightness'] } } },
    serviceResponse: () => undefined,
  });
  data = await mkdtemp(join(os.tmpdir(), 'studio-slider-power-spin-e2e-'));
  server = spawn(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), 'server/index.ts'], {
    env: { ...process.env, PORT: port, HOST: '127.0.0.1', DATA_DIR: data, STUDIO_AUTH_TOKEN: STUDIO_TOKEN, HA_URL: fake.url, HA_TOKEN: FAKE_HA_TOKEN, NODE_ENV: 'development' },
    stdio: 'ignore',
  });
  const ready = await waitForConnectedHa();
  if (!ready) throw new Error('The slider-test Studio never connected to the fake Home Assistant');
  // Warm the first page load (Vite's transform) before the tests start their clocks, the way the global warm-up does for the shared server.
  const warm = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: { Authorization: `Bearer ${STUDIO_TOKEN}` } });
  const page = await warm.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Publish' }).waitFor({ timeout: 90_000 });
  await warm.close();
});
test.afterAll(async () => {
  const closed = new Promise<void>(resolve => { if (server.exitCode !== null) resolve(); else server.once('exit', () => resolve()); });
  server.kill('SIGTERM');
  await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 8000))]);
  if (server.exitCode === null) server.kill('SIGKILL');
  await fake.close();
  await rm(data, { recursive: true, force: true });
});

/** The dev server's health says whether its Home Assistant link (the fake HA) is up. */
async function waitForConnectedHa(): Promise<boolean> {
  for (let i = 0; i < 60; i += 1) {
    try {
      const health = await (await fetch(`${BASE}/api/health`, { headers: { Authorization: `Bearer ${STUDIO_TOKEN}` } })).json() as { haConnected?: boolean };
      if (health.haConnected === true) return true;
    } catch { /* the server is still starting */ }
    await pause(500);
  }
  return false;
}

// MARK: What the page shows

interface Sample { t: number; cls: string; faceArc: boolean; discArc: boolean; inProgress: boolean; disc: string | null; line: string; value: number | null }
async function sample(page: Page): Promise<Sample> {
  return page.evaluate((id) => {
    const root = document.querySelector(`[data-sel="node:${id}"]`);
    const tile = root?.querySelector('.sh-state-tile') as HTMLElement | null;
    const disc = root?.querySelector('button.sh-tile-disc') as HTMLButtonElement | null;
    // The band's shown value: the swipe frame's aria-valuenow is the value the band draws (SwipeFrame binds it to `shown`), so a
    // sample's `value` is what the band reads at that instant — the proof the band follows the finger across a power transition.
    const raw = (root?.querySelector('[data-testid="swipe-frame"]') as HTMLElement | null)?.getAttribute('aria-valuenow');
    return {
      t: Date.now(),
      cls: tile ? (tile.className.match(/sh-class-\S+/)?.[0] ?? '') : '',
      faceArc: Boolean(root?.querySelector('.sh-state-arc')),
      discArc: Boolean(root?.querySelector('.sh-tile-disc-arc')),
      inProgress: Boolean(root?.querySelector('.sh-class-in-progress')),
      disc: disc ? disc.getAttribute('aria-label') : null,
      line: (root?.querySelector('.sh-tile-line') as HTMLElement | null)?.textContent ?? '',
      value: raw !== null && raw !== undefined ? Number(raw) : null,
    };
  }, TILE_ID);
}

/** Samples the tile ~10/s while `until()` is false; resolves with the samples when it stops. */
function timeline(page: Page, until: () => boolean): Promise<Sample[]> {
  const samples: Sample[] = [];
  const start = Date.now();
  let done = false;
  const poll = async () => {
    if (done) return;
    try { samples.push(await sample(page)); } catch { /* the tile is between renders */ }
    if (until() && Date.now() - start > 150) { done = true; return; }
    setTimeout(poll, 100);
  };
  void poll();
  return (async () => {
    while (!done) await new Promise(r => setTimeout(r, 50));
    await new Promise(r => setTimeout(r, 250));
    return samples;
  })();
}

/**
 * The tile's DRAWN track — the insets its band and grabber draw in, as the tile's own `--sh-track-*` variables, plus the frame's
 * layout width and the preview's render scale. The insets are the frame's LAYOUT pixels; the preview may draw it scaled (the
 * bounding box is the visual rect), so a share of the track converts through the scale — the same scale the face's press captures.
 * A tile with no drawn track has no variables: it maps across its full width, and the helper answers either way.
 */
async function trackOf(frame: Locator): Promise<{ leading: number; trailing: number; width: number; scale: number }> {
  return frame.evaluate(el => {
    const node = el as HTMLElement;
    const tile = node.querySelector('.sh-state-tile') as HTMLElement | null;
    const width = node.clientWidth || node.offsetWidth;
    const rect = node.getBoundingClientRect();
    return {
      leading: parseFloat(tile?.style.getPropertyValue('--sh-track-leading') ?? '') || 0,
      trailing: parseFloat(tile?.style.getPropertyValue('--sh-track-trailing') ?? '') || 0,
      width,
      scale: width ? rect.width / width : 1,
    };
  });
}

/** Presses at `from` (a share of the drawn track), moves to `to` over `ms`, leaves the button down. */
async function dragTo(page: Page, from: number, to: number, ms: number): Promise<void> {
  const rig = await grip(page);
  await page.mouse.move(rig.x(from), rig.y);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(rig.x(from + (to - from) * i / steps), rig.y);
    await pause(ms / steps);
  }
}
/** Grips the frame once for a multi-leg gesture: parks it mid-viewport and returns the x/y mapping across the drawn track (the button stays up). */
async function grip(page: Page): Promise<{ x: (share: number) => number; y: number }> {
  const frame = page.locator(`[data-sel="node:${TILE_ID}"]`).getByTestId('swipe-frame');
  // Park the tile mid-viewport: when it sits at the bottom, a press lands on the navigation tab bar
  // that overlaps it (a tab-label press switches pages and the frame disappears).
  await frame.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await pause(200);
  const box = (await frame.boundingBox())!;
  const track = await trackOf(frame);
  const trackWidth = track.width - track.leading - track.trailing;
  return { x: share => box.x + (track.leading + trackWidth * share) * track.scale, y: box.y + box.height / 2 };
}
/** One leg of a grip'd gesture: travels `from` -> `to` over `ms` in 8 steps (the button is already down). */
async function leg(page: Page, rig: { x: (share: number) => number; y: number }, from: number, to: number, ms: number): Promise<void> {
  const steps = 8;
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(rig.x(from + (to - from) * i / steps), rig.y);
    await pause(ms / steps);
  }
}
/** Best-effort evidence shot: a tile mid-gesture can be mid-lift or between renders, and a missing photo never fails a scenario. */
const shot = async (page: Page, name: string) => {
  try { await page.locator(`[data-sel="node:${TILE_ID}"] .sh-tile`).first().screenshot({ path: join(EVIDENCE, name), animations: 'disabled', timeout: 4000 }); }
  catch { /* the tile was unstable or detached for this frame; the timeline and samples still carry the proof */ }
};
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

/** The house's confirmation of a call: after the ack delay the entity really changes, and the fake pushes it down the live stream. */
let confirmTimer: ReturnType<typeof setTimeout> | undefined;
function confirmLight(next: { state: 'on' | 'off'; brightness: number }, delayMs = ACK_DELAY_MS): Promise<void> {
  return new Promise(resolve => {
    if (confirmTimer) clearTimeout(confirmTimer);
    confirmTimer = setTimeout(() => {
      confirmTimer = undefined;
      fake.setEntity(ENTITY, next.state, { brightness: next.brightness });
      resolve();
    }, delayMs);
  });
}

async function resultLine(viewport: string, scenario: string, ok: boolean, detail: string): Promise<void> {
  const path = join(EVIDENCE, 'after-e2e-RESULTS.md');
  let current = '';
  try { current = await readFile(path, 'utf8'); } catch { current = '# slider-power-spin: Studio e2e AFTER suite\n\n'; }
  await writeFile(path, `${current}- ${viewport} / ${scenario}: ${ok ? 'PASS' : 'FAIL'} — ${detail}\n`);
}

// MARK: The suite

interface ScenarioResult { name: string; ok: boolean; detail: string; end: Sample }
function scenarioSamples(samples: Sample[], mark: number | undefined): Sample[] {
  return mark === undefined ? samples : samples.filter(item => item.t >= mark);
}

async function runSuite(page: Page, request: APIRequestContext, viewport: string): Promise<void> {
  // The light starts on (50%): reset the house before this viewport's run, then the draft.
  fake.setEntity(ENTITY, 'on', { brightness: 128 });
  await seed(request, buildDocument());
  await page.goto('/');
  await page.getByRole('button', { name: 'Publish' }).waitFor({ timeout: 30_000 });
  await page.locator('[data-preview-root]').waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  const tile = page.locator(`[data-sel="node:${TILE_ID}"] .sh-tile`);
  await tile.waitFor({ timeout: 15_000 });
  await tile.scrollIntoViewIfNeeded();
  await pause(400);
  const results: ScenarioResult[] = [];

  // S1 (operator A): drag to 0 — the light starts on (50%); the disc arcs while the turn-off is pending and ends power-ON.
  {
    let stop = false;
    const tl = timeline(page, () => stop);
    await shot(page, `after-${viewport}-s1-01-before.png`);
    const preDrag = await sample(page);
    const dragBegin = Date.now();
    // The final 5% enters the zero window; leave 50 ms clear of its 500 ms dwell before release, even with timer jitter.
    await dragTo(page, 0.5, 0.0, 2000);
    const dragEnd = Date.now();
    await pause(250); await shot(page, `after-${viewport}-s1-02-mid-drag.png`);
    await page.mouse.up();
    const releasedAt = Date.now();
    const confirm = confirmLight({ state: 'off', brightness: 0 });
    await pause(300); await shot(page, `after-${viewport}-s1-03-release.png`);
    await pause(1600); await shot(page, `after-${viewport}-s1-04-settled.png`);
    stop = true;
    const samples = await tl;
    await confirm;
    await pause(300); // the confirmation's push lands on the live stream; the tile settles one beat later
    const end = await sample(page);
    const before = samples.filter(item => item.t < dragBegin);
    const during = samples.filter(item => item.t >= dragBegin && item.t <= dragEnd);
    const after = samples.filter(item => item.t > dragEnd);
    const arcs = after.filter(item => item.discArc).length;
    // The sequence: the tile rests quiet, the drag itself stays quiet (its mid-drag commits declare `on`, equal to the
    // live state — the no-op rule), the arc plays from the release's turn-off declaration until the house confirms, and
    // the tile ends power-ON with no arc and no in-progress class.
    const quiet = (items: Sample[]) => items.every(item => !item.discArc && !item.inProgress);
    const ok = preDrag.disc === 'Turn Off' && !preDrag.discArc && !preDrag.inProgress
      && quiet(before) && quiet(during)
      && arcs > 0 && end.disc === 'Turn On' && !end.discArc && !end.inProgress;
    results.push({ name: 'S1 drag to zero', ok, detail: `arc samples after release=${arcs}, quiet before=${quiet(before)}, quiet during drag=${quiet(during)}, end disc="${end.disc}" class=${end.cls}`, end });
    await writeFile(join(EVIDENCE, `after-${viewport}-s1-drag-to-zero.timeline.json`), JSON.stringify(samples, null, 1));
    await resultLine(viewport, 'S1 drag to zero', ok, `arc samples after release=${arcs}, end disc="${end.disc}"`);
  }

  // S2 (operator B): drag 0 -> 60 — the light is off now; the disc arcs while the turn-on is pending and ends power-OFF.
  {
    let stop = false;
    const tl = timeline(page, () => stop);
    const preDrag = await sample(page);
    const dragBegin = Date.now();
    await dragTo(page, 0.03, 0.6, 2000);
    const dragEnd = Date.now();
    await pause(700); await shot(page, `after-${viewport}-s2-02-mid-drag.png`);
    const midDrag = await sample(page);
    await page.mouse.up();
    const confirm = confirmLight({ state: 'on', brightness: 153 });
    await pause(1800); await shot(page, `after-${viewport}-s2-03-settled.png`);
    stop = true;
    const samples = await tl;
    await confirm;
    await pause(300); // the confirmation's push lands on the live stream; the tile settles one beat later
    const end = await sample(page);
    const before = samples.filter(item => item.t < dragBegin);
    const during = samples.filter(item => item.t >= dragBegin && item.t <= dragEnd);
    const arcs = during.filter(item => item.discArc).length;
    // The band follows the finger across the boundary — the mechanism the native render-level fix restores on the device. With the
    // turn-on in flight, the band's shown value (the frame's aria-valuenow) tracks the finger up the drag: it advances across a wide
    // range and ends at the finger, instead of freezing at the boundary. A frozen band (native's pre-fix cross-dissolve snapshot)
    // would sit near the boundary value for the whole drag.
    const bandDuring = during.map(item => item.value).filter((v): v is number => v !== null);
    const bandAdvanced = bandDuring.length > 1 && Math.max(...bandDuring) - Math.min(...bandDuring) >= 30;
    const bandAtFinger = midDrag.value !== null && midDrag.value >= 55;
    // The sequence: the tile rests quiet ("Turn On"), then the drag's FIRST live commit declares `on` — different from
    // the live `off` — so the arc is up mid-drag (before the release) and stays up until the house confirms; the tile
    // ends power-OFF ("Turn Off") with no arc and no in-progress class.
    const quiet = (items: Sample[]) => items.every(item => !item.discArc && !item.inProgress);
    const ok = preDrag.disc === 'Turn On' && !preDrag.discArc && !preDrag.inProgress
      && quiet(before)
      && midDrag.discArc && midDrag.inProgress
      && bandAdvanced && bandAtFinger
      && arcs > 0 && end.disc === 'Turn Off' && !end.discArc && !end.inProgress;
    results.push({ name: 'S2 drag off to on', ok, detail: `arc samples during drag=${arcs}, mid-drag arc=${midDrag.discArc} in-progress=${midDrag.inProgress}, band advanced=${bandAdvanced} (range=${bandDuring.length ? Math.max(...bandDuring) - Math.min(...bandDuring) : 0}) at finger=${midDrag.value}, end disc="${end.disc}" class=${end.cls}`, end });
    await writeFile(join(EVIDENCE, `after-${viewport}-s2-drag-off-to-on.timeline.json`), JSON.stringify(samples, null, 1));
    await resultLine(viewport, 'S2 drag off to on', ok, `arc samples=${arcs}, band advanced=${bandAdvanced} at finger=${midDrag.value}, end disc="${end.disc}"`);
  }

  // S3 (operator C): a stay-on drag — ONE CONTINUOUS drag (the button never lifts): 60 -> 24 -> 68 -> 1 -> 90, with a
  // short hold at the bottom. The dip lands inside the zero window (value 1), but the hold is shorter than the dwell
  // (one live interval, 500 ms): the transient dip fires no zero action — no off call, no arc, the light never blinks
  // off/on. The dip's proof is the absence: no pending off arcs the disc anywhere, and the face reads the dragged
  // values throughout (1% at the bottom, never the zero word).
  {
    let stop = false;
    const tl = timeline(page, () => stop);
    await shot(page, `after-${viewport}-s3-01-before.png`);
    const preDrag = await sample(page);
    const rig = await grip(page);
    const dragBegin = Date.now();
    await page.mouse.move(rig.x(0.6), rig.y);
    await page.mouse.down();
    await leg(page, rig, 0.6, 0.24, 500);
    await leg(page, rig, 0.24, 0.68, 500);
    await leg(page, rig, 0.68, 0.01, 500); // dips to value 1 — inside the zero window (5 on this range)
    await pause(150); // the hold at the bottom: 150 ms inside the window, less than the 500 ms dwell — no zero fires
    const held = await sample(page);
    await shot(page, `after-${viewport}-s3-02-held-at-bottom.png`);
    await leg(page, rig, 0.01, 0.9, 500);
    const dragEnd = Date.now();
    await page.mouse.up();
    await pause(1500); await shot(page, `after-${viewport}-s3-final.png`);
    stop = true;
    const samples = await tl;
    const end = await sample(page);
    const offending = samples.filter(item => item.discArc || item.inProgress || item.faceArc).length;
    // The sequence: the drag never leaves the on state — every commit declares `on`, equal to the live state — the
    // bottom hold is too short for the dwell, so no zero fires: no arc, no in-progress class anywhere, the face reads
    // the dragged value at the bottom ("1%"), and the drag ends power-OFF ("Turn Off") quiet.
    const quiet = (items: Sample[]) => items.every(item => !item.discArc && !item.inProgress);
    const ok = preDrag.disc === 'Turn Off' && !preDrag.discArc && !preDrag.inProgress
      && quiet(samples.filter(item => item.t < dragBegin))
      && held.line === '1%' && !held.discArc && !held.inProgress
      && offending === 0 && end.disc === 'Turn Off' && !end.discArc && !end.inProgress;
    results.push({ name: 'S3 stay-on drag', ok, detail: `offending samples (arc/in-progress)=${offending}, held line="${held.line}" arc=${held.discArc} in-progress=${held.inProgress}, end disc="${end.disc}"`, end });
    await writeFile(join(EVIDENCE, `after-${viewport}-s3-stay-on-drag.timeline.json`), JSON.stringify(samples, null, 1));
    await resultLine(viewport, 'S3 stay-on drag', ok, `offending samples (arc/in-progress)=${offending}, held line="${held.line}"`);
  }

  // S4: a drag to the bottom from on, released a couple of steps short of the mapped zero — the zero window reads the
  // release as the minimum, so the turn-off fires (the light does not stay on, dim); the pending `off`'s arc plays until
  // the house confirms, the optimistic face says the zero word, and the drag ends power-ON. Use-mode calls never reach the
  // house (the preview simulates them), so the proof is on the tile: a dim turn-on release would declare `on`, equal to the
  // live state — no arc, no in-progress, and before the fix that is exactly what happened (the light never turned off).
  // The release follows the step into the zero window at once: the hold's dwell (one live interval) never gets its hold,
  // so the turn-off here is the release's, not the dwell's (the dwell is S6's proof).
  {
    let stop = false;
    const tl = timeline(page, () => stop);
    await shot(page, `after-${viewport}-s4-01-before.png`);
    const preDrag = await sample(page);
    const rig = await grip(page);
    const dragBegin = Date.now();
    await page.mouse.move(rig.x(0.5), rig.y);
    await page.mouse.down();
    await leg(page, rig, 0.5, 0.06, 1800); // value 6 — one step above the zero window, where a finger at the band's edge waits
    const dragEnd = Date.now();
    const midDrag = await sample(page);
    await shot(page, `after-${viewport}-s4-02-mid-drag.png`);
    await page.mouse.move(rig.x(0.02), rig.y); // 0.02 is value 2 — two steps short of the mapped zero: step into the window...
    await page.mouse.up(); // ...and release at once, well inside the dwell
    const releasedAt = Date.now();
    const confirm = confirmLight({ state: 'off', brightness: 0 });
    await pause(300); await shot(page, `after-${viewport}-s4-03-release.png`);
    const afterRelease = await sample(page);
    await pause(1600); await shot(page, `after-${viewport}-s4-04-settled.png`);
    stop = true;
    const samples = await tl;
    await confirm;
    await pause(300); // the confirmation's push lands on the live stream; the tile settles one beat later
    const end = await sample(page);
    const before = samples.filter(item => item.t < dragBegin);
    const during = samples.filter(item => item.t >= dragBegin && item.t <= dragEnd);
    const after = samples.filter(item => item.t > releasedAt);
    const arcs = after.filter(item => item.discArc).length;
    const quiet = (items: Sample[]) => items.every(item => !item.discArc && !item.inProgress);
    // The sequence: the tile rests quiet ("Turn Off"), the drag stays quiet (its mid-drag commits declare `on`, equal to
    // the live state), the release's zero window fires the turn-off — the pending `off` arcs the disc and the face reads
    // the zero word ("Off") — and the tile ends power-ON ("Turn On") with no arc and no in-progress class.
    const ok = preDrag.disc === 'Turn Off'
      && quiet(before) && quiet(during) && !midDrag.discArc && !midDrag.inProgress
      && afterRelease.discArc && afterRelease.inProgress && afterRelease.line === 'Off'
      && arcs > 0 && end.disc === 'Turn On' && !end.discArc && !end.inProgress;
    results.push({ name: 'S4 release near zero turns off', ok, detail: `release arc=${afterRelease.discArc} in-progress=${afterRelease.inProgress} line="${afterRelease.line}", arc samples after release=${arcs}, end disc="${end.disc}"`, end });
    await writeFile(join(EVIDENCE, `after-${viewport}-s4-release-near-zero.timeline.json`), JSON.stringify(samples, null, 1));
    await resultLine(viewport, 'S4 release near zero turns off', ok, `release line="${afterRelease.line}", arc samples after release=${arcs}, end disc="${end.disc}"`);
  }

  // S5: the cycle's second leg — from off, a drag up from the bottom across turns on at the dragged brightness: the
  // FIRST live commit declares `on` (the live state is `off`), so the arc is up mid-drag in the cycle's other direction;
  // the optimistic face shows the dragged brightness (60%) while the house is still off, and the drag ends power-OFF.
  {
    let stop = false;
    const tl = timeline(page, () => stop);
    const preDrag = await sample(page);
    const dragBegin = Date.now();
    await dragTo(page, 0.02, 0.6, 2000);
    const dragEnd = Date.now();
    await pause(700); await shot(page, `after-${viewport}-s5-02-mid-drag.png`);
    const midDrag = await sample(page);
    await page.mouse.up();
    const confirm = confirmLight({ state: 'on', brightness: 153 });
    await pause(300); await shot(page, `after-${viewport}-s5-03-released.png`);
    const afterRelease = await sample(page);
    await pause(1500); await shot(page, `after-${viewport}-s5-04-settled.png`);
    stop = true;
    const samples = await tl;
    await confirm;
    await pause(300); // the confirmation's push lands on the live stream; the tile settles one beat later
    const end = await sample(page);
    const before = samples.filter(item => item.t < dragBegin);
    const during = samples.filter(item => item.t >= dragBegin && item.t <= dragEnd);
    const arcs = during.filter(item => item.discArc).length;
    const quiet = (items: Sample[]) => items.every(item => !item.discArc && !item.inProgress);
    // The sequence: the tile rests quiet ("Turn On"), the drag's first commit declares `on` — different from the live
    // `off` — so the arc is up mid-drag; after the release the face reads the dragged brightness ("60%") while the house
    // is still off; the tile ends power-OFF ("Turn Off") with no arc and no in-progress class.
    const ok = preDrag.disc === 'Turn On' && !preDrag.discArc && !preDrag.inProgress
      && quiet(before)
      && midDrag.discArc && midDrag.inProgress
      && arcs > 0 && afterRelease.line === '60%'
      && end.disc === 'Turn Off' && !end.discArc && !end.inProgress;
    results.push({ name: 'S5 up-drag lands the brightness', ok, detail: `arc samples during drag=${arcs}, mid-drag arc=${midDrag.discArc}, release line="${afterRelease.line}", end disc="${end.disc}" class=${end.cls}`, end });
    await writeFile(join(EVIDENCE, `after-${viewport}-s5-up-drag.timeline.json`), JSON.stringify(samples, null, 1));
    await resultLine(viewport, 'S5 up-drag lands the brightness', ok, `release line="${afterRelease.line}", end disc="${end.disc}"`);
  }

  // S6: the hold at the bottom — the operator's complaint. ONE continuous gesture: down into the zero window, a
  // sustained hold (the finger never lifts) — the dwell fires the zero action while the finger is still down: the
  // pending `off` inverts the power disc ("Turn On") and arcs it, the in-progress class marks the held zero, and the
  // face says the zero word: the engine's shown snapped to the minimum and the frame draws the engine's value there,
  // exactly as native's displayedValue does (before the face fix Studio drew the dragged "2%" through the hold while
  // native said "Off"). The house confirms the held off, then the SAME gesture drags back up: the first up-flush
  // declares `on` against the confirmed `off` — the arc runs mid-drag — and the release lands the dragged brightness.
  // (Before the dwell fix the hold only ever sent the clamped dim turn-on: the house sat at the light's minimum for
  // the whole hold and the light never turned off.) Use-mode calls never reach the house (the preview simulates
  // them), so the proof is on the tile: the inverted disc + arc and the zero-word face while held, the mid-drag arc
  // on the way back up, and the released face.
  {
    let stop = false;
    const tl = timeline(page, () => stop);
    await shot(page, `after-${viewport}-s6-01-before.png`);
    const preDrag = await sample(page);
    const rig = await grip(page);
    const dragBegin = Date.now();
    await page.mouse.move(rig.x(0.5), rig.y);
    await page.mouse.down();
    await leg(page, rig, 0.5, 0.02, 1000); // value 2 — inside the zero window; the mid-drag flushes send the dim turn_on
    const heldAt = Date.now();
    await pause(1300); // the hold: past the 500 ms dwell, the zero action fires while the finger is still down
    const held = await sample(page);
    await shot(page, `after-${viewport}-s6-02-held-off.png`);
    const confirmOff = confirmLight({ state: 'off', brightness: 0 });
    await pause(1400); // the house's ack + push and the one-second flap guard settle the confirmed off
    await leg(page, rig, 0.02, 0.6, 1000); // the same gesture drags back up: the first up-flush declares `on`
    const afterUp = await sample(page);
    await shot(page, `after-${viewport}-s6-03-dragged-back-up.png`);
    const dragEnd = Date.now();
    // The finger rests at 60% before the lift (S5's idiom) so the commit cadence's pending flush of the final value
    // lands while the drag is still open — the release then reads the value the cadence already sent.
    await pause(700);
    await page.mouse.up();
    const confirmOn = confirmLight({ state: 'on', brightness: 153 });
    await pause(300); await shot(page, `after-${viewport}-s6-04-released.png`);
    const afterRelease = await sample(page);
    await pause(1500); await shot(page, `after-${viewport}-s6-05-settled.png`);
    stop = true;
    const samples = await tl;
    await confirmOff;
    await pause(300);
    await confirmOn;
    await pause(300); // the confirmation's push lands on the live stream; the tile settles one beat later
    const end = await sample(page);
    const holdArcs = samples.filter(item => item.t >= heldAt && item.t <= heldAt + 1300 && item.discArc).length;
    const quiet = (items: Sample[]) => items.every(item => !item.discArc && !item.inProgress);
    // The sequence: the tile rests quiet ("Turn Off"), the drag down stays quiet (its commits declare `on`, equal to
    // the live state), the held dwell fires the zero — the power disc inverts to the optimistic `off` ("Turn On") and
    // arcs WHILE THE FINGER IS DOWN, the in-progress class marks it — the house's off confirms it, the up-drag's first
    // flush declares `on` against the confirmed off (the arc runs mid-drag, the cycle's other direction), the release
    // lands the dragged brightness, and the tile ends power-OFF ("Turn Off") quiet. The held face says the
    // zero word on both — the engine's shown snapped to the minimum and the frame draws it, exactly as native's
    // displayedValue does; the face and the power state are what the two share.
    // The released face legitimately reads one of two words. "60%": the cadence's last flush already sent the dragged
    // value, so the release only sets the engine's hold and the face draws the held value while the hold outlives the
    // sample. "On": the release itself sends the value — the simulated call writes the brightness into the preview's
    // overlay, the engine's confirms() reads that echo as the house's confirmation, clears the hold, and the resting
    // face falls to the power rule's text. Which branch runs depends on whether the 500 ms cadence flushed the final
    // value before the lift (a flush landing within minDelta of 60 blocks the last one and the release sends it
    // instead) — a pre-existing timing of the live-commit policy in the simulated preview, untouched by the
    // held-face fix. The deterministic "60%" release face is pinned by the unit harness's full-cycle test under its
    // pinned overlay.
    const ok = preDrag.disc === 'Turn Off' && !preDrag.discArc && !preDrag.inProgress
      && quiet(samples.filter(item => item.t < dragBegin))
      && held.disc === 'Turn On' && held.inProgress && held.discArc && held.line === 'Off'
      && holdArcs > 0
      && afterUp.discArc && afterUp.inProgress
      && (afterRelease.line === '60%' || afterRelease.line === 'On')
      && end.disc === 'Turn Off' && !end.discArc && !end.inProgress;
    results.push({ name: 'S6 hold at bottom turns off', ok, detail: `held disc="${held.disc}" line="${held.line}" arc=${held.discArc} in-progress=${held.inProgress}, arc samples during hold=${holdArcs}, up-drag arc=${afterUp.discArc}, release line="${afterRelease.line}", end disc="${end.disc}"`, end });
    await writeFile(join(EVIDENCE, `after-${viewport}-s6-hold-at-bottom.timeline.json`), JSON.stringify(samples, null, 1));
    await resultLine(viewport, 'S6 hold at bottom turns off', ok, `held disc="${held.disc}" arc=${held.discArc}, arc samples during hold=${holdArcs}, release line="${afterRelease.line}", end disc="${end.disc}"`);
  }

  // S0: the tap on the power disc (the light is on again): the arc plays for a second at least, with the optimistic face.
  {
    let stop = false;
    const tl = timeline(page, () => stop);
    await page.locator(`[data-sel="node:${TILE_ID}"]`).getByTestId('swipe-frame').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await pause(200);
    await shot(page, `after-${viewport}-s0-tap-01.png`);
    await page.locator(`[data-sel="node:${TILE_ID}"] button.sh-tile-disc`).click();
    const tappedAt = Date.now();
    await pause(250); await shot(page, `after-${viewport}-s0-tap-02-sending.png`);
    const sending = await sample(page);
    const confirm = confirmLight({ state: 'off', brightness: 0 });
    await pause(1400); await shot(page, `after-${viewport}-s0-tap-03-settled.png`);
    stop = true;
    const samples = await tl;
    await confirm;
    const end = await sample(page);
    const arcs = scenarioSamples(samples, tappedAt).filter(item => item.discArc).length;
    const ok = arcs > 0 && sending.discArc && sending.inProgress && end.disc === 'Turn On' && !end.discArc && !end.inProgress;
    results.push({ name: 'S0 tap', ok, detail: `arc samples after tap=${arcs}, sending arc=${sending.discArc} in-progress=${sending.inProgress}, end disc="${end.disc}"`, end });
    await writeFile(join(EVIDENCE, `after-${viewport}-s0-tap.timeline.json`), JSON.stringify(samples, null, 1));
    await resultLine(viewport, 'S0 tap', ok, `arc samples after tap=${arcs}, end disc="${end.disc}"`);
  }

  await writeFile(join(EVIDENCE, `after-${viewport}-e2e-RESULTS.json`), JSON.stringify({ viewport, ackDelayMs: ACK_DELAY_MS, scenarios: results }, null, 1));
  const failed = results.filter(item => !item.ok);
  if (failed.length) throw new Error(`${viewport}: ${failed.map(item => `${item.name} (${item.detail})`).join('; ')}`);
}

test.describe('the power disc arcs only on a power-state transition', () => {
  test.use({ baseURL: BASE, actionTimeout: 15_000 });
  test.describe.configure({ mode: 'serial' });

  test('desktop 1440x900', async ({ browser, request }, testInfo) => {
    if (testInfo.project.name !== 'desktop') testInfo.skip(true, 'desktop viewport only');
    test.setTimeout(150_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }, colorScheme: 'dark', baseURL: BASE, extraHTTPHeaders: { Authorization: `Bearer ${STUDIO_TOKEN}` },
      recordVideo: { dir: join(EVIDENCE, 'video'), size: { width: 1440, height: 900 } },
    });
    const page = await context.newPage();
    await runSuite(page, request, 'desktop');
    const video = page.video();
    await context.close();
    if (video) await video.saveAs(join(EVIDENCE, 'video', 'after-desktop-all-scenarios.webm'));
  });

  test('phone 390x844', async ({ browser, request }, testInfo) => {
    if (testInfo.project.name !== 'phone') testInfo.skip(true, 'phone viewport only');
    test.setTimeout(150_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, colorScheme: 'dark', baseURL: BASE, extraHTTPHeaders: { Authorization: `Bearer ${STUDIO_TOKEN}` },
      recordVideo: { dir: join(EVIDENCE, 'video'), size: { width: 390, height: 844 } },
    });
    const page = await context.newPage();
    await runSuite(page, request, 'phone');
    const video = page.video();
    await context.close();
    if (video) await video.saveAs(join(EVIDENCE, 'video', 'after-phone-all-scenarios.webm'));
  });
});

// MARK: The drawn track

/**
 * The finger maps across the tile's DRAWN track, not the tile's full width: the face draws its band and grabber inside a track
 * inset from the tile's edges by whatever the tile reserves (here the power disc's strip), so the track's visual ends are the
 * range's ends. Before the fix the map ran across the full width: a finger at the visual max read below the max — the band's
 * edge lagged the finger by the reserve, the lag the operator saw on the Duo.
 */
test.describe('the swipe maps across the drawn track', () => {
  test.use({ baseURL: BASE, actionTimeout: 15_000 });

  test('a finger at the track\'s visual max reads the range\'s max', async ({ browser, request }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: { Authorization: `Bearer ${STUDIO_TOKEN}` } });
    const page = await context.newPage();
    fake.setEntity(ENTITY, 'on', { brightness: 128 });
    await seed(request, buildDocument());
    await page.goto('/');
    await page.getByRole('button', { name: 'Publish' }).waitFor({ timeout: 30_000 });
    await page.locator('[data-preview-root]').waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Use', exact: true }).click();
    const frame = page.locator(`[data-sel="node:${TILE_ID}"]`).getByTestId('swipe-frame');
    await frame.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await pause(200);
    const box = (await frame.boundingBox())!;
    // The drawn track — the same insets the face's band and grabber draw in, as the tile's --sh-track-* variables, and the
    // preview's render scale: the insets are layout pixels, the box is the visual rect, so the track converts through the scale.
    const track = await trackOf(frame);
    expect(track.trailing, 'the fixture tile draws a bounded track (a tile with none draws no track variables)').toBeGreaterThanOrEqual(3);
    const y = box.y + box.height / 2;
    // The visual max — the track's trailing edge in viewport pixels.
    const xMax = box.x + (track.width - track.trailing) * track.scale;
    // Press at the visual max, jiggle past the swipe threshold and back: the face reads the max.
    await page.mouse.move(xMax, y);
    await page.mouse.down();
    await page.mouse.move(xMax - 10, y);
    await page.mouse.move(xMax, y);
    expect(await frame.getAttribute('data-swiping')).toBe('true');
    await pause(100);
    expect(await frame.getAttribute('aria-valuenow')).toBe('100');
    await page.keyboard.press('Escape'); // drop the drag without committing
    await context.close();
  });
});
