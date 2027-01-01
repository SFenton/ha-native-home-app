import { expect, test } from '@playwright/test';

test('preview2 action engine shows a simulated optimistic tile and reverts it', async ({ page }) => {
  await page.goto('/?preview2=1&fixture=tilecontract&surface=page:page-tc-body&mode=use&bezel=0&panel=0');
  const tile = page.locator('[data-sel="node:tc-body-idle"]');
  await expect(tile).toBeVisible();
  await tile.locator('.sh-state-tile').click();
  await expect(tile.locator('.sh-tile-line')).toHaveText('Starting…');
  await expect(tile.locator('[data-testid=disc-arc]')).toBeVisible();
  await expect(tile.locator('.sh-tile-line')).toHaveText('Idle', { timeout: 18_000 });
});
