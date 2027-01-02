import { expect, test } from '@playwright/test';
test('generic picture surface renders and supports corner controls', async ({ page }) => {
  await page.goto('/?preview2=1&fixture=picture-surface&mode=use&panel=0&bezel=0');
  await expect(page.getByTestId('picture-surface')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset View' })).toBeVisible();
  const surface = page.getByTestId('picture-surface'), box = (await surface.boundingBox())!;
  await page.mouse.move(box.x + box.width * .3, box.y + box.height * .3);
  await page.mouse.wheel(0, -200);
  await expect(page.getByRole('button', { name: 'Reset View' })).toBeEnabled();
  await page.getByRole('button', { name: 'Reset View' }).click();
  await expect(page.getByRole('button', { name: 'Reset View' })).toBeDisabled();
  await page.mouse.move(box.x + box.width * .2, box.y + box.height * .6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .6, box.y + box.height * .8, { steps: 8 });
  await page.mouse.up();
  await expect(surface.locator('rect[stroke="#8FD6FF"]')).toHaveCount(1);
});
