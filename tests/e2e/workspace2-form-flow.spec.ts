import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { CompositionDocument } from '../../src/shared/composition/schema';
import { openWorkspace, previewRoot, seed } from './workspace2-helpers';

const home = JSON.parse(readFileSync(new URL('../../src/preview2/fixtures/home-domains.json', import.meta.url), 'utf8'))
  .document as CompositionDocument;
const formDocument = (): CompositionDocument => {
  const document = structuredClone(home);
  const page = document.pages[0];
  page.components = [{
    id: 'entry-form', title: 'Add Entry', type: 'form', layout: { span: 1 },
    props: {
      providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [{ key: 'barcode', label: 'Barcode', control: 'text' }],
    },
  }];
  return { ...document, navigation: { ...document.navigation, tabs: [], initialTabId: null, initialPageId: page.id }, pages: [page], modals: [] };
};

const panel = (page: Page) => page.getByLabel('Properties');
const back = async (page: Page, name: string) => {
  await page.locator('.w2-pushed-head .w2-back').filter({ hasText: name }).click();
};

test.beforeEach(async ({ request }) => { await seed(request, formDocument()); });

test('converts, authors a two-step flow and fires a simulated scan; publish needs fallback while pending', async ({ page }) => {
  await openWorkspace(page);
  await previewRoot(page).getByText('Barcode', { exact: true }).click();
  const properties = panel(page);
  await expect(properties.getByRole('heading', { name: 'Add Entry' })).toBeVisible();
  const advanced = properties.getByRole('button', { name: 'Advanced', exact: true });
  if (await advanced.count()) await advanced.click();
  await properties.getByRole('button', { name: /Make It a Flow/ }).click();
  await properties.getByText('1 steps · 1 operations', { exact: true }).click();
  await expect(properties.getByTestId('form-flow-pages')).toBeVisible();

  await properties.getByRole('button', { name: 'Add Draft Key' }).click();
  await properties.getByRole('button', { name: 'Add Step' }).click();
  await back(page, 'Flow');
  await properties.getByRole('button', { name: 'Add Operation' }).click();
  await page.getByLabel('Operation kind').click();
  await page.getByRole('option', { name: 'Fire' }).click();
  await back(page, 'Flow');

  await properties.locator('.w2-data-step-button').filter({ hasText: /^1details/ }).click();
  await properties.locator('.w2-data-step-button').filter({ hasText: /main/ }).click();
  await properties.locator('.w2-data-step-button').filter({ hasText: /^1Barcode/ }).click();
  await page.getByLabel('Control').click();
  await page.getByRole('option', { name: 'barcode-scanner' }).click();
  await properties.getByRole('button', { name: 'Add Action' }).click();
  await page.getByRole('menuitem', { name: 'Go to Next Step' }).click();
  await back(page, 'main');
  await back(page, 'details');
  await back(page, 'Flow');
  await properties.getByRole('button', { name: 'Done', exact: true }).click();
  await properties.getByRole('button', { name: 'Remove Fallback' }).click();
  if ((page.viewportSize()?.width ?? 1440) < 700) await properties.getByRole('button', { name: 'Close', exact: true }).click();

  const preview = previewRoot(page);
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await expect(preview.getByTestId('scan.simulate')).toBeVisible();
  await preview.getByTestId('scan.simulate').click();
  await expect(preview.getByText('Step 2 of 2')).toHaveCount(0);
  await expect(preview.getByTestId('formflow.back')).toBeVisible({ timeout: 5_000 });

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish to the App?' });
  await expect(publish.getByRole('alert')).toContainText('app refuses a publication');
  await publish.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Add a fallback form, or wait until the app supports form flows.')).toBeVisible();
});
