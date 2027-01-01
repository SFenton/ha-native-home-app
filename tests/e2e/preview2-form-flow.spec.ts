import { expect, test } from '@playwright/test';

test('walks the form-flow story on iPhone, Duo and iPad', async ({ page }, info) => {
  for (const [window, file] of [['iPhone', 'iphone'], ['Duo open, upright', 'duo'], ['iPad upright', 'ipad']] as const) {
    await page.goto(`/?preview2=1&fixture=formflow&mode=use&surface=page:page-echo&panel=0&window=${encodeURIComponent(window)}`);
    await expect(page.getByTestId('formCamera.simulate')).toBeVisible();
    await page.getByTestId('formCamera.simulate').click();
    await expect(page.getByTestId('formflow.busy')).toContainText('Looking Up Product');
    await expect(page.getByTestId('formflow.busy')).toHaveCount(0, { timeout: 5_000 });
    await page.getByTestId('formflow.primary').click();
    await expect(page.getByRole('button', { name: 'Read Expiration Date' })).toBeVisible();
    await page.getByRole('button', { name: 'Read Expiration Date' }).click();
    await expect(page.getByTestId('formflow.busy')).toContainText('Reading Expiration Date');
    await expect(page.getByTestId('formflow.busy')).toHaveCount(0, { timeout: 5_000 });
    await page.getByTestId('formflow.primary').click();
    await expect(page.getByRole('textbox', { name: 'Product Name' })).toBeVisible();
    await page.getByTestId('formflow.primary').click();
    await expect(page.getByTestId('formflow.busy')).toContainText('Adding Item');
    await expect(page.getByTestId('formflow.completion')).toContainText('Item Added', { timeout: 5_000 });
    await expect(page.getByTestId('formflow.done')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`formflow-${file}.png`), animations: 'disabled' });
  }
});

test('the barcode-used variant blocks Add with its server message', async ({ page }) => {
  await page.goto('/?preview2=1&fixture=formflow&mode=use&surface=page:page-echo&panel=0&window=iPhone');
  await page.getByLabel('Form flow response variant').selectOption('Barcode used');
  await page.getByTestId('formCamera.simulate').click();
  await expect(page.getByTestId('formflow.busy')).toHaveCount(0, { timeout: 5_000 });
  await page.getByTestId('formflow.primary').click();
  await page.getByTestId('formflow.primary').click();
  await expect(page.getByRole('textbox', { name: 'Product Name' })).toBeVisible();
  await page.getByTestId('formflow.primary').click();
  await expect(page.getByTestId('formflow.status')).toContainText('barcode is already used');
  await expect(page.getByTestId('formflow.done')).toHaveCount(0);
});
