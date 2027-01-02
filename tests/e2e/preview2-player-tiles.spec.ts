import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 1440, height: 900, window: 'iPad sideways', axis: 'horizontal' }, { width: 390, height: 844, window: 'iPhone', axis: 'vertical' }]) {
  test(`W02 camera viewer fills its grouped tile grid at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(`/?preview2=1&panel=0&bezel=0&fixture=camera-viewer&mode=use&window=${encodeURIComponent(viewport.window)}`);
    const stack = page.locator('[data-sel="node:viewer"] > .sh-stack > .sh-stack-body');
    const grid = page.locator('[data-sel="node:viewer~controls"] > .sh-grid');
    await expect(stack).toHaveAttribute('data-axis', viewport.axis);
    await expect(grid).toBeVisible();
    const group = grid.locator('xpath=../..');
    await expect.poll(async () => {
      const bounds = await grid.boundingBox(), parent = await group.boundingBox();
      return bounds && parent ? { wide: bounds.width > 200, difference: Math.abs(bounds.width - parent.width) } : undefined;
    }).toEqual({ wide: true, difference: expect.any(Number) });
    await expect.poll(async () => {
      const bounds = await grid.boundingBox(), parent = await group.boundingBox();
      return bounds && parent ? Math.abs(bounds.width - parent.width) : Infinity;
    }).toBeLessThan(2);
    if (viewport.width === 1440) expect(Number(await grid.getAttribute('data-columns'))).toBe(2);
    for (const title of ['Snapshot', 'Sound', 'PiP', 'Record']) {
      const control = grid.getByRole(title === 'Sound' || title === 'PiP' || title === 'Record' ? 'switch' : 'button', { name: title === 'Snapshot' ? /^Snapshot/ : title, exact: title !== 'Snapshot' });
      await expect(control).toHaveCSS('display', 'flex');
      await expect(control).toHaveCSS('flex-direction', 'column');
      await expect(control).toHaveCSS('border-radius', '22px');
      await expect(control).toHaveCSS('min-height', '82px');
      expect(await control.evaluate(node => getComputedStyle(node).backdropFilter)).toContain('blur');
    }
    const pip = grid.getByRole('switch', { name: 'PiP', exact: true });
    await expect(pip.locator('svg[data-icon="pip"]')).toBeVisible();
    expect(await pip.locator('svg[data-icon="pip"] path, svg[data-icon="pip"] rect').count()).toBeGreaterThan(0);
    const columns = await grid.locator('.sh-player-tile').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().x));
    expect(columns[0]).toBeLessThan(columns[1]);
  });
}

test('W02 Camera Tile stretches its ungrouped overlay and loads its owned stream poster', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?preview2=1&panel=0&bezel=0&fixture=camera-tile&mode=use&window=iPhone&picture=fake');
  const stack = page.locator('[data-sel="node:tile"] > .sh-stack > .sh-stack-body');
  const overlay = page.locator('[data-sel="node:tile~overlay"]');
  await expect(overlay).toBeVisible();
  await expect.poll(async () => {
    const outer = await stack.boundingBox(), inner = await overlay.boundingBox();
    return outer && inner ? Math.abs(outer.width - inner.width) : Infinity;
  }).toBeLessThan(2);
  await expect(overlay.locator('.sh-video img')).toBeVisible();
});
