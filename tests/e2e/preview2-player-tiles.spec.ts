import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`player tile controls stay vertical glass tiles at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/?preview2=1&panel=0&bezel=0');
    await expect(page.locator('.sh-preview2')).toBeVisible();
    await page.locator('.sh-preview2').evaluate(host => {
      const holder = document.createElement('div');
      holder.innerHTML = '<button class="sh-control sh-control-tile sh-player-tile" data-kind="button"><svg width="24" height="24"></svg><span>Snapshot</span><small>Idle</small></button><button class="sh-control sh-control-tile sh-player-tile" data-kind="toggle"><svg width="24" height="24"></svg><span>Sound</span><small>Muted</small></button>';
      holder.style.cssText = 'position:absolute;top:0;left:0;width:160px;z-index:999';
      host.append(holder);
    });
    for (const kind of ['button', 'toggle']) {
      const control = page.locator(`.sh-player-tile[data-kind=${kind}]`);
      await expect(control).toHaveCSS('display', 'flex');
      await expect(control).toHaveCSS('flex-direction', 'column');
      await expect(control).toHaveCSS('border-radius', '22px');
      await expect(control).toHaveCSS('min-height', '82px');
      await expect(control).toHaveCSS('text-align', 'center');
      expect(await control.evaluate(node => getComputedStyle(node).backdropFilter)).toContain('blur');
      const boxes = await control.evaluate(node => [...node.children].map(child => child.getBoundingClientRect().y));
      expect(boxes[0]).toBeLessThan(boxes[1]);
      expect(boxes[1]).toBeLessThan(boxes[2]);
    }
  });
}
