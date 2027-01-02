import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** Where the evidence screenshots go; override with STUDIO_EVIDENCE_DIR. */
const evidence = process.env.STUDIO_EVIDENCE_DIR ?? join(process.cwd(), 'test-results', 'preview2-evidence');
test.use({ viewport: { width: 700, height: 940 }, deviceScaleFactor: 2 });

const story = (query: string) => `/?preview2=1&panel=0&${query}`;
async function shot(page: Page, name: string) {
  await mkdir(evidence, { recursive: true });
  await page.waitForTimeout(400);
  await page.getByTestId('preview2-host').screenshot({ path: `${evidence}/${name}.png`, animations: 'disabled' });
}

/** The node types of the panels, rooms, cameras and records lane, each on a page that holds it, with no placeholder among them. */
const pages: { name: string; query: string; types: string[] }[] = [
  { name: 'security', query: 'surface=page:page-security', types: ['stack', 'state-tile'] },
  { name: 'weather-sheet', query: 'surface=modal:hc-weather-sheet', types: ['stack'] },
  { name: 'home', query: 'surface=page:page-home', types: ['stack'] },
  { name: 'rooms', query: 'fixture=family-room-chip', types: ['tile-grid', 'state-tile', 'status-pill'] },
  { name: 'room-device', query: 'fixture=family-bathroom-fan', types: ['room-device-control'] },
  { name: 'bedroom-tile', query: 'fixture=family-bed-tile', types: ['bedroom-control'] },
  { name: 'bedroom-weekdays', query: 'fixture=family-alarm-weekdays', types: ['bedroom-control'] },
  { name: 'records', query: 'fixture=family-collection&surface=page:page-echo', types: ['collection', 'form', 'pinned-actions', 'recipe-part'] },
  { name: 'row-collection', query: 'fixture=family-local-controls&surface=page:page-echo', types: ['row-collection'] },
  { name: 'bootstrap', query: 'fixture=family-bootstrap-message', types: ['bootstrap-message'] },
];
for (const item of pages) {
  test(`draws ${item.name} without a placeholder`, async ({ page }) => {
    await page.goto(story(`${item.query}&mode=use`));
    for (const type of item.types) await expect(page.locator(`[data-type="${type}"]`).first()).toBeAttached();
    await expect(page.locator('.sh-placeholder')).toHaveCount(0);
    await shot(page, item.name);
  });
}

test('draws generic dial SVGs with intrinsic height and keeps arcs inside their cards', async ({ page }) => {
  await page.goto(story('fixture=wgdial&surface=page:page-wd-card&mode=use'));
  const dial = page.locator('.sh-dial').first();
  await expect(dial).toBeAttached();
  const box = await dial.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(80);
  const svg = await dial.locator('svg').boundingBox();
  expect(svg?.height).toBeGreaterThanOrEqual(80);
  expect(svg?.width).toBeGreaterThanOrEqual(80);
  for (const selector of ['.sh-dial-ticks', '.sh-dial-needle polygon']) {
    const mark = dial.locator(selector).first();
    await expect(mark).toBeVisible();
    const bounds = await mark.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(box!.x - 1);
    expect(bounds!.y).toBeGreaterThanOrEqual(box!.y - 1);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(box!.x + box!.width + 1);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(box!.y + box!.height + 1);
  }
  const arc = page.locator('.sh-arc-track').first();
  await expect(arc).toBeVisible();
  const arcRect = await arc.boundingBox(), cardRect = await page.locator('[data-sel="node:wd-card"]').boundingBox();
  expect(arcRect!.x).toBeGreaterThanOrEqual(cardRect!.x - 1);
  expect(arcRect!.x + arcRect!.width).toBeLessThanOrEqual(cardRect!.x + cardRect!.width + 1);
  await page.goto(story('fixture=w18-weather-forecast&surface=page:page-home&mode=use'));
  const forecastDial = page.locator('[data-sel*="pressure-dial"] .sh-dial');
  await forecastDial.scrollIntoViewIfNeeded();
  await expect(forecastDial.locator('.sh-dial-ticks')).toBeVisible();
  await expect(forecastDial.locator('.sh-dial-lit')).toBeVisible();
  const forecastSvg = await forecastDial.locator('svg').boundingBox();
  expect(forecastSvg?.width).toBeGreaterThanOrEqual(80);
  expect(forecastSvg?.height).toBeGreaterThanOrEqual(80);
  const pointer = await forecastDial.locator('.sh-dial-lit').boundingBox();
  expect(pointer!.x).toBeGreaterThanOrEqual(forecastSvg!.x - 1);
  expect(pointer!.x + pointer!.width).toBeLessThanOrEqual(forecastSvg!.x + forecastSvg!.width + 1);
  const forecastArc = page.locator('.sh-arc-track').first();
  await forecastArc.scrollIntoViewIfNeeded();
  await expect(forecastArc).toBeVisible();
  const forecastRect = await forecastArc.boundingBox(), parent = await forecastArc.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " sh-stack-module ")][1]').boundingBox();
  expect(forecastRect!.x).toBeGreaterThanOrEqual(parent!.x - 1);
  expect(forecastRect!.x + forecastRect!.width).toBeLessThanOrEqual(parent!.x + parent!.width + 1);
});
