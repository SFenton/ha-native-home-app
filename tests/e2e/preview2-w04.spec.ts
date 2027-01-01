import { execFileSync } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openLibrary, openWorkspace, previewRoot, seed } from './workspace2-helpers';

const evidence = process.env.STUDIO_EVIDENCE_DIR ?? join(process.cwd(), 'test-results', 'w04');
const old = ['w04-390x844.png', 'w04-1440x900.png', 'w04-interaction.webm'];
test.use({ video: { mode: 'on', size: { width: 390, height: 844 } } });

const fixture = '/?preview2=1&panel=0&bezel=0&fixture=w04&mode=use';
const shot = (page: Page, name: string) => page.screenshot({ path: join(evidence, `studio-w04-${name}.png`), animations: 'disabled' });
const button = (page: Page, label: string) => page.getByRole('button', { name: new RegExp(`^Demo Item ${label}`) });
const detail = (page: Page) => page.getByRole('dialog', { name: 'Record detail' });
const adaptive = (page: Page) => page.getByTestId('adaptive-column');
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';

async function keyframes(video: string, references: { name: string; image: Buffer }[]) {
  const width = 78, height = 168, pixels = width * height * 3;
  const raw = (input: string | Buffer): Buffer => execFileSync(ffmpeg, ['-loglevel', 'error', '-i', typeof input === 'string' ? input : 'pipe:0', '-vf', `fps=25,scale=${width}:${height}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: typeof input === 'string' ? undefined : input, maxBuffer: 32 * 1024 * 1024 });
  const recording = raw(video);
  for (const reference of references) {
    const sample = raw(reference.image);
    let best = Infinity, index = 0;
    for (let frame = 0; frame * pixels < recording.length; frame++) {
      let distance = 0, weight = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const position = (y * width + x) * 3, at = frame * pixels + position;
        const focus = reference.name.startsWith('01') || reference.name.startsWith('02') ? y >= 24 && y <= 46 && x >= 4 && x <= 74 ? 30 : 1
          : reference.name.startsWith('03') || reference.name.startsWith('06') ? y >= 22 && y <= 48 ? 12 : 1
          : y >= 136 ? 16 : 1;
        for (let channel = 0; channel < 3; channel++) distance += Math.abs(recording[at + channel] - sample[position + channel]) * focus;
        weight += 3 * focus;
      }
      const score = distance / weight;
      if (score < best) { best = score; index = frame; }
      else if (reference.name.startsWith('02') && score <= best + 0.25) index = frame;
    }
    execFileSync(ffmpeg, ['-loglevel', 'error', '-y', '-i', video, '-vf', `select=eq(n\\,${index})`, '-fps_mode', 'passthrough', '-frames:v', '1', join(evidence, 'studio-w04-keyframes', `${reference.name}.png`)]);
  }
}

async function openA(page: Page, wide = false) {
  await button(page, 'A').click();
  const sheet = wide ? adaptive(page) : detail(page);
  await expect(sheet.getByText('Frozen argument: A')).toBeVisible();
  await expect(sheet.getByText('Scoped entity: Live A')).toBeVisible();
  await expect(sheet.getByText('Scoped flow: A')).toBeVisible();
}

async function closeA(page: Page, wide = false) {
  if (wide) await page.getByRole('button', { name: 'Close', exact: true }).click();
  else await detail(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(wide ? adaptive(page) : detail(page)).toHaveCount(0);
}

test('W04 phone record passing and cursor recovery', async ({ page }) => {
  test.setTimeout(90_000);
  await mkdir(join(evidence, 'studio-w04-keyframes'), { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const frames: { name: string; image: Buffer }[] = [];
  const frame = async (name: string) => {
    await page.waitForTimeout(name.startsWith('04') ? 90 : 400);
    frames.push({ name, image: await page.screenshot({ animations: 'allow' }) });
  };
  await page.goto(fixture);
  await expect(page.getByTestId('preview2-host')).toBeVisible();
  await expect(page.getByText('Sunday, November 1 at 1:30 AM M')).toBeVisible();
  await expect(page.getByText('2026-11-01T01:30:00-07:00')).toBeVisible();
  await expect(button(page, 'A')).toBeVisible();
  await expect(button(page, '4')).toContainText('Unavailable');
  await expect(button(page, '5')).toContainText('Beta');
  await expect(button(page, '6')).toContainText('Gamma');
  await expect(button(page, '7')).toContainText('Alpha');
  await expect(button(page, '8')).toContainText('Beta');
  await expect(button(page, '9')).toContainText('Gamma');
  await expect(button(page, '10')).toContainText('Alpha');
  await expect(button(page, '11')).toContainText('Beta');
  await expect(button(page, '12')).toContainText('Gamma');
  await expect(page.getByRole('button', { name: 'Load More' })).toBeAttached();
  await openA(page);
  await shot(page, 'phone-390x844');
  await frame('01-detail-a');
  await closeA(page);
  await button(page, 'B').click();
  await expect(detail(page).getByText('Frozen argument: B')).toBeVisible();
  await expect(detail(page).getByText('Scoped entity: Live B')).toBeVisible();
  await expect(detail(page).getByText('Scoped flow: B')).toBeVisible();
  await closeA(page);
  await openA(page);
  await detail(page).getByRole('button', { name: 'Replace with Record B' }).click();
  await expect(detail(page).getByText('Frozen argument: B')).toBeVisible();
  await expect(detail(page).getByText('Scoped entity: Live B')).toBeVisible();
  await expect(detail(page).getByText('Scoped flow: B')).toBeVisible();
  await shot(page, 'replace-b');
  await frame('02-replace-b');
  await closeA(page);
  const search = page.getByRole('textbox', { name: 'Search records' });
  await search.pressSequentially('Demo Item B', { delay: 35 });
  await expect(button(page, 'B')).toBeVisible();
  await expect(button(page, 'A')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load More' })).toHaveCount(0);
  await frame('03-search');
  await search.fill('');
  await expect(button(page, 'A')).toBeVisible();
  await page.getByRole('button', { name: 'Load More' }).click();
  await expect(page.getByRole('button', { name: 'Loading…' })).toBeVisible();
  await frame('04-load-more');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(button(page, 'A')).toBeVisible();
  await frame('05-retry');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(button(page, '21')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load More' })).toBeVisible();
  await page.getByRole('button', { name: 'Load More' }).click();
  await expect(button(page, '41')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load More' })).toHaveCount(0);
  await page.getByText('Sunday, November 1 at 1:30 AM M').scrollIntoViewIfNeeded();
  await expect(page.getByText('Sunday, November 1 at 1:30 AM M')).toBeVisible();
  await expect(page.getByText('2026-11-01T01:30:00-07:00')).toBeVisible();
  await frame('06-dst');
  await page.close();
  const video = page.video();
  if (video) await video.saveAs(join(evidence, 'studio-w04-interaction.webm'));
  await keyframes(join(evidence, 'studio-w04-interaction.webm'), frames);
});

test('W04 iPad dark adaptive sheet', async ({ browser, baseURL }, testInfo) => {
  await mkdir(evidence, { recursive: true });
  const context = await browser.newContext({ baseURL, viewport: { width: 820, height: 1180 }, recordVideo: { dir: testInfo.outputPath('video'), size: { width: 820, height: 1180 } } });
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${fixture}&window=${encodeURIComponent('iPad upright')}`);
  await expect(button(page, 'A')).toBeVisible();
  await expect(button(page, '4')).toContainText('Unavailable');
  const search = page.getByRole('textbox', { name: 'Search records' });
  await expect(search).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(search).toHaveCSS('padding-left', '0px');
  await expect(search).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.sh-wall')).toHaveCSS('background-color', 'rgb(17, 22, 34)');
  await expect(page.locator('.sh-wall')).toHaveCSS('background-image', 'none');
  await page.locator('.sh-scroll').evaluate(scroll => { scroll.scrollTop = 0; });
  await shot(page, 'ipad-820x1180');
  await openA(page);
  await shot(page, 'ipad-detail');
  await closeA(page);
  await button(page, 'B').click();
  await expect(detail(page).getByText('Frozen argument: B')).toBeVisible();
  await expect(detail(page).getByText('Scoped entity: Live B')).toBeVisible();
  await expect(detail(page).getByText('Scoped flow: B')).toBeVisible();
  await closeA(page);
  await openA(page);
  await detail(page).getByRole('button', { name: 'Replace with Record B' }).click();
  await expect(detail(page).getByText('Frozen argument: B')).toBeVisible();
  await expect(detail(page).getByText('Scoped entity: Live B')).toBeVisible();
  await expect(detail(page).getByText('Scoped flow: B')).toBeVisible();
  await page.waitForTimeout(400);
  await closeA(page);
  await search.pressSequentially('Demo Item B', { delay: 35 });
  await expect(button(page, 'B')).toBeVisible();
  await expect(button(page, 'A')).toHaveCount(0);
  await search.fill('');
  await expect(button(page, 'A')).toBeVisible();
  await page.getByRole('button', { name: 'Load More' }).click();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(button(page, '21')).toBeVisible();
  await page.getByRole('button', { name: 'Load More' }).click();
  await expect(button(page, '41')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load More' })).toHaveCount(0);
  await page.getByText('Sunday, November 1 at 1:30 AM M').scrollIntoViewIfNeeded();
  await expect(page.getByText('2026-11-01T01:30:00-07:00')).toBeVisible();
  await page.waitForTimeout(400);
  await page.close();
  const video = page.video();
  if (video) await video.saveAs(join(evidence, 'studio-w04-ipad-interaction.webm'));
  await context.close();
});
test('W04 iPad dark adaptive column', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(`${fixture}&window=${encodeURIComponent('iPad sideways')}`);
  await expect(button(page, 'A')).toBeVisible();
  await openA(page, true);
  await expect(page.getByRole('dialog', { name: 'Record detail' })).toHaveCount(0);
  await shot(page, 'ipad-adaptive-column');
});

test('W04 desktop Studio inspectors beside Preview2', async ({ page, request }) => {
  await mkdir(evidence, { recursive: true });
  await page.goto(fixture);
  const document = await page.evaluate(async () => {
    const url = '/src/preview2/fixtures/w04-story.ts';
    const module = await import(url);
    return module.w04Story().document;
  });
  await seed(request, document);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await openWorkspace(page);
  await openLibrary(page, 'Flows');
  const panel = page.getByTestId('flows-panel');
  const group = panel.getByRole('button', { name: /^Flows, \d+$/ });
  if (await group.getAttribute('aria-expanded') === 'false') await group.click();
  const inspector = page.getByLabel('Properties');
  const flow = (name: string) => panel.getByRole('button', { name: new RegExp(`^${name}, data flow`) });
  await flow('Demo Library').click();
  await expect(inspector.getByRole('heading', { name: 'Demo Library' })).toBeVisible();
  await expect(inspector.getByRole('region', { name: 'Parameters' })).toBeVisible();
  await expect(inspector.getByRole('region', { name: 'Request' })).toBeVisible();
  await inspector.getByText('Paging', { exact: true }).click();
  await expect(inspector.getByRole('textbox', { name: 'Cursor field' })).toHaveValue('cursor');
  await expect(previewRoot(page)).toBeVisible();
  await shot(page, 'flow-paging');
  const row = page.locator('[data-sel="node:w04-cell"]').first();
  await row.click();
  await inspector.getByRole('button', { name: /When tapped/ }).click();
  await expect(inspector.getByText('Pass to this sheet', { exact: true })).toBeVisible();
  await shot(page, 'action-editor');
  await inspector.getByRole('button', { name: 'Done', exact: true }).click();
  await openLibrary(page, 'Sheets');
  await page.getByRole('treeitem', { name: /Record detail/ }).click();
  await page.getByRole('button', { name: 'More for Record detail', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sheet Settings' }).click();
  const params = inspector.getByRole('region', { name: 'Parameters' });
  await expect(params).toBeVisible();
  await expect(params.getByRole('textbox', { name: 'Label' }).first()).toHaveValue('Record ID');
  await params.scrollIntoViewIfNeeded();
  await shot(page, 'sheet-parameters');
  await openLibrary(page, 'Flows');
  await flow('Demo Registry').click();
  await expect(inspector.getByRole('combobox', { name: 'Entity selection', exact: true })).toHaveText('Registry Selector');
  await expect(inspector.getByRole('textbox', { name: 'Domain', exact: true })).toHaveValue('sensor');
  await inspector.getByRole('region', { name: 'Request' }).scrollIntoViewIfNeeded();
  const registry = await inspector.screenshot({ animations: 'disabled' });
  await shot(page, 'registry-selector');
  await flow('Demo Library').click();
  await expect(inspector.getByRole('region', { name: 'Refresh' })).toBeVisible();
  await inspector.getByRole('button', { name: /Run again/ }).click();
  const interval = inspector.getByRole('spinbutton', { name: 'Interval seconds' });
  await expect(interval).toHaveValue('60');
  await interval.scrollIntoViewIfNeeded();
  const refresh = await inspector.screenshot({ animations: 'disabled' });
  await shot(page, 'interval-inspector');
  await inspector.getByRole('button', { name: 'Done', exact: true }).click();
  await inspector.getByRole('button', { name: 'Edit Flow in Canvas' }).click();
  const canvas = page.locator('.w2-logic-overlay');
  await expect(canvas).toBeVisible();
  await expect(canvas.locator('.w2-canvas-node').first()).toBeVisible();
  const palette = canvas.getByRole('button', { name: 'Close block palette', exact: true });
  if (await palette.isVisible()) await palette.click();
  await expect(canvas.getByRole('heading', { name: 'Demo Library', level: 1 })).toBeVisible();
  await shot(page, 'flow-canvas');
  await canvas.getByRole('button', { name: 'Close canvas', exact: true }).click();
  await inspector.getByRole('button', { name: /^Step 2, Filter/ }).click();
  await inspector.getByRole('button', { name: 'Edit in Canvas', exact: true }).click();
  await expect(canvas.getByRole('heading', { name: 'Keep items when', level: 1 })).toBeVisible();
  await expect(canvas.getByRole('button', { name: /^Select Some/ })).toBeVisible();
  await shot(page, 'logic-builder');
  const graph = await canvas.locator('.w2-canvas').screenshot({ animations: 'disabled' });
  await canvas.getByRole('button', { name: 'Close canvas', exact: true }).click();
  await inspector.getByRole('button', { name: 'Done', exact: true }).click();
  await panel.getByRole('button', { name: /w04-calendar · Value/ }).click();
  await inspector.getByRole('button', { name: /^Value:/ }).click();
  await inspector.getByRole('button', { name: 'Edit in Canvas', exact: true }).click();
  await expect(canvas.getByRole('button', { name: /^Select Format Pattern/ })).toBeVisible();
  await shot(page, 'calendar-editor');
  const calendar = await canvas.locator('.w2-canvas').screenshot({ animations: 'disabled' });
  const composite = await page.context().newPage();
  await composite.setViewportSize({ width: 1440, height: 900 });
  await composite.setContent(`<html><body style="margin:0;background:#17191d;color:#f3f4f6;font:600 21px system-ui;display:grid;grid-template-columns:344px 344px 1fr;grid-template-rows:62px 1fr;height:900px"><div style="padding:18px 20px;background:#242830">FlowEditor · Registry Selector</div><div style="padding:18px 20px;background:#242830">FlowEditor · Interval Inspector</div><div style="padding:18px 20px;background:#242830">Logic Builder · Collection & Calendar</div><div style="overflow:hidden"><img style="width:344px;display:block" src="data:image/png;base64,${registry.toString('base64')}"></div><div style="overflow:hidden"><img style="width:344px;display:block" src="data:image/png;base64,${refresh.toString('base64')}"></div><div style="overflow:hidden"><img style="width:752px;height:430px;object-fit:cover;object-position:left top;display:block" src="data:image/png;base64,${graph.toString('base64')}"><img style="width:752px;height:408px;object-fit:cover;object-position:left top;display:block" src="data:image/png;base64,${calendar.toString('base64')}"></div></body></html>`);
  await composite.locator('img').last().evaluate((image: HTMLImageElement) => image.decode());
  await shot(composite, 'desktop-1440x900');
  await composite.close();
  for (const file of old) await rm(join(evidence, file), { force: true });
});
