import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const evidence = process.env.STUDIO_EVIDENCE_DIR ?? join(process.cwd(), 'test-results', 'w04');
test.use({ video: 'on' });
for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`W04 record presentation ${size.width}x${size.height}`, async ({ page }) => {
    await mkdir(evidence, { recursive: true });
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/?preview2=1&panel=0&bezel=0&fixture=w04&mode=use');
    const host = page.getByTestId('preview2-host');
    await expect(host).toBeVisible();
    await expect(page.getByText('Alpha', { exact: true })).toBeVisible();
    await host.screenshot({ path: join(evidence, `w04-${size.width}x${size.height}.png`) });
    if (size.width === 390) {
      await page.getByRole('button', { name: 'Open A' }).click();
      await expect(page.getByRole('dialog')).toContainText('A');
      await page.getByRole('button', { name: 'Close' }).click();
      await expect(page.getByRole('button', { name: 'Open B' })).toBeVisible();
    }
  });
}
test.afterEach(async ({ page }, info) => {
  if (info.title.includes('390x844')) {
    await page.close();
    const video = page.video();
    if (video) await video.saveAs(join(evidence, 'w04-interaction.webm'));
  }
});
