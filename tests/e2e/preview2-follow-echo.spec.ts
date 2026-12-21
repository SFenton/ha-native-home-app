import { expect, test, type Page } from '@playwright/test';

const controls = (page: Page) => ({
  parent: page.locator('[data-sel="node:follow-group"] [data-testid="swipe-frame"]'),
  a: page.locator('[data-sel="node:follow-a"] [data-testid="swipe-frame"]'),
  b: page.locator('[data-sel="node:follow-b"] [data-testid="swipe-frame"]'),
  c: page.locator('[data-sel="node:follow-c"] [data-testid="swipe-frame"]'),
  d: page.getByRole('slider', { name: 'Light D' }),
});
async function open(page: Page, echo: number) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?preview2=1&fixture=follow&mode=use&panel=0&bezel=0&delay=40&echo=${echo}&echoMode=ramp`);
  await expect(controls(page).parent).toHaveAttribute('aria-valuenow', '40');
  await expect(controls(page).d).toHaveValue('40');
  await page.waitForTimeout(700);
}
async function release(page: Page) {
  const parent = controls(page).parent;
  await parent.scrollIntoViewIfNeeded();
  const box = (await parent.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * .40, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .52, y, { steps: 3 });
  await page.waitForTimeout(60);
  await page.mouse.move(box.x + box.width * .68, y, { steps: 3 });
  await page.waitForTimeout(520);
  await page.mouse.move(box.x + box.width * .80, y, { steps: 3 });
  await page.mouse.up();
  return Date.now();
}
async function values(page: Page) {
  const list = controls(page);
  return [Number(await list.parent.getAttribute('aria-valuenow')), Number(await list.a.getAttribute('aria-valuenow')),
    Number(await list.b.getAttribute('aria-valuenow')), Number(await list.c.getAttribute('aria-valuenow')), Number(await list.d.inputValue())];
}

test('All Lights and children stay at the released target through staggered ramp echoes', async ({ page }) => {
  await open(page, 900);
  await release(page);
  await expect.poll(() => values(page)).toEqual([80, 80, 80, 80, 80]);
  await page.waitForTimeout(200);
  expect(await values(page)).toEqual([80, 80, 80, 80, 80]);
  await page.waitForTimeout(200);
  expect(await values(page)).toEqual([80, 80, 80, 80, 80]);
  await page.waitForTimeout(650);
  expect(await values(page)).toEqual([80, 80, 80, 80, 80]);
});

test('the group and children revert together to the latest ramp echo in the 4.5–5.5 second window', async ({ page }) => {
  await open(page, 6000);
  const released = await release(page);
  await expect.poll(() => values(page)).toEqual([80, 80, 80, 80, 80]);
  await page.waitForTimeout(500);
  expect(await values(page)).toEqual([80, 80, 80, 80, 80]);
  await page.waitForTimeout(2800);
  expect(await values(page)).toEqual([80, 80, 80, 80, 80]);
  await page.waitForTimeout(Math.max(0, 4500 - (Date.now() - released)));
  await expect.poll(async () => {
    const current = await values(page);
    return current.every(value => value === current[0] && value >= 60 && value < 80) ? current : null;
  }, { timeout: 1400, intervals: [25] }).not.toBeNull();
  expect(Date.now() - released).toBeGreaterThanOrEqual(4500);
  expect(Date.now() - released).toBeLessThanOrEqual(5500);
  const after = await values(page);
  expect(after).toEqual([after[0], after[0], after[0], after[0], after[0]]);
  await page.waitForTimeout(700);
  expect(await values(page)).toEqual(after);
});
