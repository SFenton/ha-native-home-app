import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { CompositionDocument, CompositionNode } from '../../src/shared/composition/schema';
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

const simpleFlowDocument = (requires: boolean): CompositionDocument => {
  const document = formDocument();
  const service = ['script', 'save'].join('.');
  const form = document.pages[0].components[0] as Extract<CompositionNode, { type: 'form' }>;
  form.props = { flow: {
    draft: [{ key: 'title', kind: 'text' }],
    steps: [{ id: 'details', groups: [{ id: 'main', fields: [{ key: 'title', label: 'Title', control: 'text', required: true }] }],
      primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] } }],
    operations: [{ id: 'save', kind: 'fire', service, data: [], timeoutSeconds: 5, mode: 'blocking',
      failureText: { type: 'literal', value: 'Unable to save.' } }],
    submit: { operation: 'save', ...(requires ? {
      requires: { type: 'exists', value: { type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable' } },
      requiresText: { type: 'literal', value: 'Enter a title.' },
    } : {}), done: { mode: 'confirm', title: { type: 'literal', value: 'Saved' } } },
  } };
  return document;
};

const panel = (page: Page) => page.getByLabel('Properties');
const back = async (page: Page, name: string) => {
  await page.locator('.w2-pushed-head .w2-back').filter({ hasText: name }).click();
};

test.beforeEach(async ({ request }) => { await seed(request, formDocument()); });

test('converts, authors and publishes a two-step flow while simulating a scan', async ({ page }) => {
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
  await page.getByRole('option', { name: 'camera' }).click();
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
  await expect(preview.getByTestId('formCamera.simulate')).toBeVisible();
  await preview.getByTestId('formCamera.simulate').click();
  await expect(preview.getByText('Step 2 of 2')).toHaveCount(0);
  await expect(preview.getByTestId('formflow.back')).toBeVisible({ timeout: 5_000 });

  await page.route('**/native/api/ha/publish', route => route.fulfill({
    json: { epoch: 'e2e', revision: 1, envelopeSha256: 'b'.repeat(64) },
  }));
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish to the App?' });
  await expect(publish.getByRole('alert')).toHaveCount(0);
  await publish.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  await expect(publish).toHaveCount(0);
});


test('refuses a failed requirement, completes and restarts the preview after an edit', async ({ page, request }) => {
  test.skip((page.viewportSize()?.width ?? 1440) < 700, 'The flow editor inspection is covered on the desktop authoring canvas.');
  await seed(request, simpleFlowDocument(true));
  await openWorkspace(page);
  const preview = previewRoot(page);
  await preview.getByRole('textbox', { name: 'Title' }).click();
  const properties = panel(page);
  await expect(properties.getByRole('heading', { name: 'Add Entry' })).toBeVisible();

  await page.getByRole('button', { name: 'Use', exact: true }).click();
  const primary = preview.getByTestId('formflow.primary');
  await expect(primary).toBeEnabled();
  await primary.click();
  await expect(preview.getByTestId('formflow.status')).toContainText('Enter a title.');
  await expect(primary).toBeEnabled();
  await preview.getByRole('textbox', { name: 'Title' }).fill('Ready');
  await primary.click();
  await expect(preview.getByTestId('formflow.completion')).toContainText('Saved');
  await preview.getByTestId('formflow.done').click();
  await expect(preview.getByTestId('formflow.completion')).toHaveCount(0);

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const advanced = properties.getByRole('button', { name: 'Advanced', exact: true });
  if (await advanced.count()) await advanced.click();
  await properties.getByText('1 steps · 1 operations', { exact: true }).click();
  await properties.getByRole('button', { name: 'Add Draft Key' }).click();
  await properties.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(preview.getByRole('textbox', { name: 'Title' })).toBeVisible();
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await expect(preview.getByRole('textbox', { name: 'Title' })).toBeVisible();
});

test('uses the engine copy for a missing required field without an authored requirement', async ({ page, request }) => {
  await seed(request, simpleFlowDocument(false));
  await openWorkspace(page);
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  const preview = previewRoot(page);
  const primary = preview.getByTestId('formflow.primary');
  await expect(primary).toBeEnabled();
  await primary.click();
  await expect(preview.getByTestId('formflow.status')).toContainText('Title is required.');
  await expect(primary).toBeEnabled();
});
