import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { newDialControl } from '../../src/shared/composition/dial-control-edit';
import { isPhone, openWorkspace, seed, snap } from './workspace2-helpers';

const fixture = JSON.parse(readFileSync(new URL('../../src/preview2/fixtures/home-domains.json', import.meta.url), 'utf8')) as { document: { pages: { id: string; components: unknown[] }[] } };
const node = (kind: 'dial' | 'slider') => kind === 'dial' ? newDialControl('one', { id: 'commit-control', title: 'Commit control', layout: { span: 1 } }) : {
  id: 'commit-control', title: 'Commit control', type: 'bound-control', layout: { span: 1 },
  props: { kind: 'slider', value: { type: 'literal', value: 50 }, unavailableText: 'Unavailable' },
  action: { type: 'call-service', domain: 'input_number', service: 'set_value', data: { type: 'object', fields: { value: { type: 'control' } } } },
};
async function open(page: Page, request: Parameters<typeof seed>[0], kind: 'dial' | 'slider') {
  const document = structuredClone(fixture.document);
  document.pages.find(item => item.id === 'page-home')!.components = [node(kind)];
  await seed(request, document);
  await openWorkspace(page);
  const preview = page.locator('[data-preview-root]');
  if (kind === 'dial') await preview.getByTestId('dial-control').locator('svg').click({ position: { x: 20, y: 20 }, force: true });
  else await preview.getByText('Commit control', { exact: true }).click();
  const panel = page.getByLabel('Properties');
  await expect(panel.getByRole('heading', { name: 'Commit control' })).toBeVisible();
  return panel;
}
for (const kind of ['dial', 'slider'] as const) test(`${kind}: Sends, Pace and Device Delay are editable`, async ({ page, request }) => {
  const panel = await open(page, request, kind);
  const policy = panel.getByTestId('commit-policy');
  await policy.scrollIntoViewIfNeeded();
  await expect(policy.getByRole('group', { name: 'Sends' })).toBeVisible();
  await policy.getByRole('button', { name: 'While Dragging', exact: true }).first().click();
  await expect(policy.getByRole('group', { name: 'Pace' })).toBeVisible();
  await policy.getByRole('button', { name: 'Fast', exact: true }).click();
  await expect(policy.getByTestId('commit-summary')).toContainText('0.15s');
  await policy.getByRole('button', { name: 'When Paused', exact: true }).click();
  await expect(policy.getByLabel('Wait', { exact: true })).toHaveValue('800');
  await expect(policy.getByRole('group', { name: 'Pace' })).toHaveCount(0);
  await policy.getByRole('button', { name: 'While Dragging', exact: true }).first().click();
  await expect(policy.getByRole('group', { name: 'Pace' })).toBeVisible();
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-${kind}-commit`);
  if (isPhone(page)) await panel.getByRole('button', { name: 'Close', exact: true }).click();
  const delay = page.getByRole('button', { name: 'Device Delay', exact: true });
  await expect(delay).toBeVisible();
  await expect(delay).toHaveAttribute('data-delay', '0');
  await delay.click();
  await expect(delay).toHaveAttribute('data-delay', '300');
  await delay.click();
  await expect(delay).toHaveAttribute('data-delay', '1000');
});
