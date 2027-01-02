import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/** Where the evidence screenshots go; override with STUDIO_EVIDENCE_DIR. */
const evidence = process.env.STUDIO_EVIDENCE_DIR ?? join(process.cwd(), 'test-results', 'preview2-devices');
/** A phone-width window, tall enough to show a whole fixture page without scrolling. */
test.use({ viewport: { width: 402, height: 3400 }, deviceScaleFactor: 2 });
// The tall window is slow to draw when the machine is busy.
test.beforeEach(() => { test.slow(); });
const patient = { timeout: 20_000 };

const pages = [
  ['settings', 'page-settings', 'Settings'], ['vacuum', 'page-vacuum', 'Vacuum'],
  ['climate', 'page-climate', 'Climate'], ['sprinkler', 'page-sprinklers', 'Sprinklers'], ['remote', 'page-remote', 'Remote'],
] as const;

for (const [name, page, title] of pages) {
  test(`the ${name} controls draw from the device fixture, are selectable in Edit and never show the placeholder`, async ({ page: browser }) => {
    await mkdir(evidence, { recursive: true });
    await browser.goto(`/?preview2=1&fixture=devices&panel=0&bezel=0&surface=page:${page}`);
    await expect(browser.locator('.sh-page[data-current] .sh-large-title')).toHaveText(title, patient);
    await expect(browser.locator('.sh-placeholder')).toHaveCount(0, patient);
    const first = browser.locator(name === 'remote' ? '.sh-page[data-current] [data-sel="node:demo-open-sheet"]' : `.sh-page[data-current] [data-type=${name}-control]`).first();
    await first.click();
    await expect(first).toHaveAttribute('data-selected', '', patient);
    await browser.waitForTimeout(400);
    await browser.getByTestId('preview2-host').screenshot({ path: `${evidence}/${name}-edit.png`, animations: 'disabled' });
  });
}

test('the generic remote spreads its keys across the card and gives text the full dark row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/?preview2=1&fixture=devices&panel=0&bezel=0&surface=page:page-remote&mode=use&picture=fake');
  const frame = (id: string) => page.locator(`[data-sel="node:${id}"]`);
  const spread = async (id: string, parent: string) => {
    const row = frame(id).locator(':scope > .sh-stack > .sh-stack-body');
    const outer = frame(parent).locator(':scope > .sh-stack > .sh-stack-body');
    const box = (await row.boundingBox())!, parentBox = (await outer.boundingBox())!;
    expect(Math.abs(box.width - parentBox.width)).toBeLessThan(2);
    const keys = row.locator(':scope > .sh-node');
    const first = (await keys.first().boundingBox())!, last = (await keys.last().boundingBox())!;
    expect(Math.abs(first.x - box.x)).toBeLessThan(2);
    expect(Math.abs(last.x + last.width - box.x - box.width)).toBeLessThan(2);
    await expect(row).toHaveCSS('justify-content', 'space-between');
  };
  await spread('demo-media-card~media-keys', 'demo-media-card');
  await spread('demo-remote-pad~remote-head', 'demo-remote-pad');
  await spread('demo-remote-pad~remote-nav', 'demo-remote-pad');
  const keyShape = async (id: string, diameter: number, glyph: number) => {
    const key = frame(id).locator('.sh-control-key');
    await expect(key).toHaveCSS('padding', '0px');
    await expect(key).toHaveCSS('width', `${diameter}px`);
    await expect(key).toHaveCSS('height', `${diameter}px`);
    const radius = await key.evaluate(node => parseFloat(getComputedStyle(node).borderRadius));
    expect(radius).toBeGreaterThanOrEqual(diameter / 2);
    const svg = key.locator('svg');
    await expect(svg).toHaveCSS('flex-shrink', '0');
    const size = await svg.evaluate(node => { const css = getComputedStyle(node); return [parseFloat(css.width), parseFloat(css.height)]; });
    expect(size[0]).toBeGreaterThanOrEqual(glyph);
    expect(size[1]).toBeGreaterThanOrEqual(glyph);
  };
  await keyShape('demo-media-card~media-play', 44, 18);
  await keyShape('demo-remote-pad~remote-up', 56, 24);
  const keyboard = frame('demo-remote-pad~remote-keyboard').getByRole('switch');
  await expect(keyboard).toBeEnabled();
  await expect(keyboard).toHaveAttribute('aria-checked', 'false');
  await expect(keyboard).toHaveCSS('background-color', 'rgba(118, 118, 128, 0.24)');
  await expect(frame('demo-remote-pad~remote-text')).toHaveCount(0);
  await keyboard.click();
  const text = frame('demo-remote-pad~remote-text');
  await expect(text).toBeVisible();
  await expect(text.locator('.sh-row-primary')).toHaveCount(0);
  const input = text.getByRole('textbox', { name: 'Text' });
  await expect(input).toHaveAttribute('placeholder', 'Text or command');
  await expect(input).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(input).toHaveCSS('color', 'rgb(255, 255, 255)');
  expect((await input.boundingBox())!.width).toBeGreaterThan(200);
  await frame('demo-open-sheet').getByRole('button').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toHaveCSS('color-scheme', 'light');
  const tabs = sheet.locator('[data-sel="node:demo-remote-tabs"]');
  expect((await tabs.boundingBox())!.width).toBeGreaterThanOrEqual(330);
  expect((await tabs.getByRole('tablist').boundingBox())!.width).toBeGreaterThanOrEqual(330);
  await sheet.getByRole('tab', { name: 'Apps' }).click();
  const grid = sheet.locator('[data-sel="node:demo-app-grid"]');
  expect((await grid.boundingBox())!.width).toBeGreaterThanOrEqual(330);
  const app = sheet.locator('[data-sel="node:demo-app-one"]');
  await expect(app.locator('.sh-tile-artwork-fill')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(app.locator('.sh-tile-artwork-image')).toBeVisible();
  await expect(app.locator('.sh-tile-artwork-image')).toHaveCSS('object-fit', 'contain');
  await expect(app.getByRole('button', { name: 'Launch Movies' })).toBeVisible();
  await expect(app.locator('.sh-tile-title')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(app.locator('.sh-tile-disc')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(app.locator('.sh-tile-disc [data-icon="play.fill"]')).toHaveAttribute('fill', 'currentColor');
});
