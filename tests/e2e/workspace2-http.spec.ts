import { expect, test } from '@playwright/test';
import { isPhone, openWorkspace, seed, snap } from './workspace2-helpers';

test('Connections & Requests is responsive and confirms writes before running', async ({ page, request }) => {
  await seed(request);
  let requests: Record<string, unknown>[] = [];
  await page.route('**/native/api/http/connections', route => route.fulfill({ json: { revision: 1, connections: [] } }));
  await page.route('**/native/api/http/requests', route => route.fulfill({ json: { revision: 1, requests } }));
  await page.route('**/native/api/http/requests/demo-items', async route => {
    const { request } = route.request().postDataJSON();
    requests = [request]; await route.fulfill({ json: { request } });
  });
  await page.route('**/native/api/http/requests/demo-items/test', route => route.fulfill({ json: { ok: true, status: 200, durationMs: 1, contentType: 'application/json', bytes: 2, body: {} } }));
  await openWorkspace(page);
  await page.getByTestId('workspace2').getByRole('button', { name: 'Project' }).click();
  await page.getByRole(isPhone(page) ? 'button' : 'menuitem', { name: 'Connections & Requests', exact: true }).click();
  await expect(page.getByText('No requests yet.')).toBeVisible();
  await page.getByRole('button', { name: 'New Request' }).click();
  await page.getByLabel('Method').selectOption('POST');
  await expect(page.getByLabel('Access')).toHaveValue('admin');
  await expect(page.getByLabel('Allow writes')).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Confirm POST/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save Request' }).click();
  await expect(page.getByRole('button', { name: 'Demo Items · POST' })).toBeVisible();
  await page.getByRole('button', { name: 'Run Test' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Demo Items');
  await expect(page.getByRole('alertdialog')).toContainText('POST');
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-http-connections`);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Run Test' }).click();
  await page.getByRole('button', { name: 'Confirm POST' }).click();
  await expect(page.getByRole('button', { name: 'Use as response shape' })).toBeVisible();
  await page.getByRole('button', { name: 'Run Test' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm POST' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});
