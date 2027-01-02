import { expect, test } from '@playwright/test';
test('rich surface taps, draws, moves, resizes, nudges, deletes, zooms and opens overflow', async ({ page }) => {
  await page.goto('/?preview2=1&fixture=picture-surface&scenario=more&mode=use&panel=1&bezel=1');
  const surface=page.getByTestId('picture-surface');await expect(surface).toBeVisible();
  await expect(surface.locator('img')).toBeVisible();await expect(surface.locator('[data-hatch]')).toHaveCount(2);await expect(surface.locator('[data-badge]')).toHaveCount(3);await expect(surface.locator('[data-pin]')).toHaveCount(2);
  const entry=surface.getByRole('button',{name:'Entry'});await expect(entry).toHaveAttribute('aria-pressed','false');await entry.click();await expect(entry).toHaveAttribute('aria-pressed','true');await expect(surface.locator('[data-badge="room-0"]')).toHaveText('4');await entry.click();await expect(entry).toHaveAttribute('aria-pressed','false');
  const box=(await surface.boundingBox())!;await page.mouse.move(box.x+box.width*.3,box.y+box.height*.4);await page.mouse.wheel(0,-200);await expect(surface.getByRole('button',{name:'Reset View'})).toBeEnabled();await surface.getByRole('button',{name:'Reset View'}).click();await expect(surface.getByRole('button',{name:'Reset View'})).toBeDisabled();
  await surface.getByRole('button',{name:'Clear Zones'}).click();await expect(surface.locator('[data-zone]')).toHaveCount(0);
  const x=box.x+box.width*.15,y=box.y+box.height*.58;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+75,y+45,{steps:8});await page.mouse.up();await expect(surface.locator('[data-zone]')).toHaveCount(1);await expect(surface.locator('[data-handle]')).toHaveCount(4);
  const first=await surface.locator('[data-zone]').getAttribute('data-zone');await page.mouse.move(x+30,y+20);await page.mouse.down();await page.mouse.move(x+42,y+30,{steps:5});await page.mouse.up();await expect(surface.locator('[data-zone]')).not.toHaveAttribute('data-zone',first!);
  const handle=await surface.locator('[data-handle]').nth(2).boundingBox();await page.mouse.move(handle!.x+handle!.width/2,handle!.y+handle!.height/2);await page.mouse.down();await page.mouse.move(handle!.x+handle!.width/2+12,handle!.y+handle!.height/2+10,{steps:5});await page.mouse.up();
  await surface.focus();const before=await surface.locator('[data-zone]').getAttribute('data-zone');await page.keyboard.press('ArrowRight');await expect(surface.locator('[data-zone]')).not.toHaveAttribute('data-zone',before!);await page.keyboard.press('Delete');await expect(surface.locator('[data-zone]')).toHaveCount(0);
  await surface.getByRole('button',{name:'More Surface Controls'}).first().click();await expect(page.getByRole('menu')).toBeVisible();await page.keyboard.press('Escape');
});

test('selected and unselected region labels keep exact computed inks in dark and light', async ({ page }) => {
  for (const appearance of ['dark', 'light']) {
    await page.goto(`/?preview2=1&fixture=picture-surface&scenario=more&mode=use&panel=1&bezel=1&appearance=${appearance}`);
    const surface=page.getByTestId('picture-surface');
    await expect(surface.locator('img')).toBeVisible();
    const selected=surface.locator('[data-label="room-1"]'), unselected=surface.locator('[data-label="room-0"]');
    await expect.poll(() => selected.evaluate(el => getComputedStyle(el).fill)).toBe('rgb(20, 20, 20)');
    await expect.poll(() => unselected.evaluate(el => getComputedStyle(el).fill)).toBe('rgb(255, 255, 255)');
  }
});

test('the map controls fixture supplies its floorplan without a fake picture override', async ({ page }) => {
  await page.goto('/?preview2=1&fixture=mapctl&scenario=more&mode=use&panel=0&bezel=0');
  const image=page.getByTestId('picture-surface').locator('img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(el => el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [])).toEqual([640, 360]);
});
