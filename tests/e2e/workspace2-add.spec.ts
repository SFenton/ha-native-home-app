import { expect, test, type Page } from '@playwright/test';
import { isPhone, openChecksFromBar, openLibrary, openPagesList, openWorkspace, previewTile, seed, selectTile, snap } from './workspace2-helpers';

test.beforeEach(async ({ request }) => { await seed(request); });

/** Stubs Home Assistant's entities with a house of `count` entities, so the pickers have a live list. */
async function stubHouse(page: Page, count = 60) {
  const states = Array.from({ length: count }, (_, at) => {
    const domain = ['light', 'switch', 'sensor', 'binary_sensor', 'scene'][at % 5];
    return { entityId: `${domain}.demo_${at}`, name: `${domain === 'light' ? 'Lamp' : domain === 'switch' ? 'Plug' : domain === 'scene' ? 'Scene' : 'Sensor'} ${at}`, state: domain === 'sensor' ? '21' : 'on' };
  });
  await page.route('**/api/native-home', route => route.fulfill({ json: { mode: 'live', houseConfig: { schema: 2, hash: 'a'.repeat(64), config: {} }, states } }));
}

test('the A key opens the picker, and choosing a tile adds it after the selection, selects it and opens its properties', async ({ page }) => {
  test.skip(isPhone(page), 'The keyboard route is wide');
  await openWorkspace(page);
  await selectTile(page, 'Weather');
  await page.keyboard.press('a');
  const picker = page.getByTestId('add-picker');
  await expect(picker).toBeVisible();
  await snap(page, 'desktop-add-picker');
  await picker.getByRole('listitem').filter({ hasText: 'Row' }).first().click();
  await expect(page.getByLabel('Properties').getByRole('heading', { name: 'New row' })).toBeVisible();
});

test('add a button, set it to call a service on an entity, without typing an id', async ({ page }) => {
  await stubHouse(page);
  await openWorkspace(page);
  let steps = 0;
  const step = async <T,>(action: () => Promise<T>) => { steps += 1; return action(); };
  if (isPhone(page)) await step(() => page.locator('.w2-bottom-add').click());
  else await step(() => page.locator('.w2-add-slot').last().click());
  const picker = page.getByTestId('add-picker');
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-add-picker`);
  await step(() => picker.getByRole('listitem').filter({ hasText: 'Button' }).first().click());
  const panel = page.getByLabel('Properties');
  await expect(panel.getByRole('heading', { name: 'New button' })).toBeVisible();
  await step(() => panel.getByRole('button', { name: /When tapped/ }).click());
  const editor = page.getByTestId('action-editor');
  await expect(editor).toBeVisible();
  await step(() => editor.getByRole('button', { name: 'Call a Service' }).click());
  await step(() => editor.getByRole('button', { name: 'Service', exact: true }).click());
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-service-picker`);
  await step(() => page.getByRole('option', { name: /Light: Turn on/ }).first().click());
  await step(() => editor.getByRole('button', { name: 'Target', exact: true }).click());
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-entity-picker`);
  await step(() => page.getByRole('option', { name: /Lamp 0/ }).first().click());
  await expect(editor.locator('[data-target="light.demo_0"]')).toBeVisible();
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-action-editor`);
  // The custom-field row names its input "Field name" once and its button "Add Field" once; the row label is not the button's twin.
  await expect(editor.getByText('Add Field', { exact: true })).toHaveCount(1);
  await expect(editor.getByRole('button', { name: 'Add Field' })).toHaveCount(1);
  await expect(editor.getByText('Field name', { exact: true })).toHaveCount(1);
  await step(() => page.getByRole('button', { name: 'Done', exact: true }).click());
  await expect(panel.getByRole('button', { name: /When tapped/ })).toContainText('light.turn_on');
  console.log(`STEPS ${isPhone(page) ? 'phone' : 'desktop'}: ${steps}`);
});

/** The titles the preview draws in reading order, including primary buttons and weather panels whose visible copy is not their title. */
const order = (page: Page) => page.locator('[data-preview-root] .sh-placeholder-title, [data-preview-root] .sh-tile-title, [data-preview-root] section.sh-wx[aria-label], [data-preview-root] [data-type="primary-button"] > .sh-primary-button > span')
  .evaluateAll(nodes => nodes.map(node => (node.matches('section.sh-wx') ? node.getAttribute('aria-label') : node.textContent)?.trim() ?? ''));
const centre = async (locator: ReturnType<Page['locator']>) => { const box = (await locator.boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }; };
/** A control's box once two reads a frame apart agree. */
const stable = async (locator: ReturnType<Page['locator']>) => {
  let last = '';
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const now = JSON.stringify(await locator.boundingBox());
    if (now === last) return JSON.parse(now) as { x: number; y: number; width: number; height: number };
    last = now;
    await locator.page().evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  }
  throw new Error('The control kept moving');
};
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' }).click();

test('a mouse drag moves a tile into a grid with the cue at the pointer, selects it, and is one undo step', async ({ page }) => {
  test.skip(isPhone(page), 'The mouse route is wide');
  await openWorkspace(page);
  const before = await order(page);
  expect(before).toContain('Weather');
  expect(before.indexOf('Weather')).toBeLessThan(before.indexOf('Demo Guests 1'));
  const from = await centre(previewTile(page, 'Weather')), to = await centre(previewTile(page, 'Demo Guests 2'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 10, { steps: 3 });
  await page.mouse.move(to.x, to.y + 8, { steps: 8 });
  const cue = page.getByTestId('drop-cue');
  await expect(cue).toBeVisible();
  const bar = (await cue.boundingBox())!;
  expect(Math.abs(bar.y - (to.y + 8))).toBeLessThan(200);
  expect(bar.x).toBeGreaterThan(to.box.x - 400);
  await expect(page.getByTestId('drop-container')).toContainText('Guests');
  await snap(page, 'desktop-drag-in-progress');
  await page.mouse.up();
  await expect(page.getByLabel('Properties').getByRole('heading', { name: 'Weather', exact: true })).toBeVisible();
  const after = await order(page);
  expect(after).not.toEqual(before);
  expect(after.indexOf('Weather')).toBeGreaterThan(after.indexOf('Demo Guests 2'));
  // The drag layer swallows the click a release would fire for 80 ms; a drop now shows at once, so the test waits that out.
  await page.waitForTimeout(120);
  await undo(page);
  expect(await order(page)).toEqual(before);
});

test('a drop reflows by the next frame and settles with an animation, not a hang', async ({ page }) => {
  test.skip(isPhone(page), 'The mouse route is wide');
  await openWorkspace(page);
  const before = await order(page);
  const from = await centre(previewTile(page, 'Weather')), to = await centre(previewTile(page, 'Demo Guests 2'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 10, { steps: 3 });
  await page.mouse.move(to.x, to.y + 8, { steps: 8 });
  await expect(page.getByTestId('drop-cue')).toBeVisible();
  // Count what the drop lays out, not how long it takes: a millisecond budget measures the runner's CPU, a count measures the Studio.
  // The preview root is watched for size changes; the observer's first callback (the initial size) is let through before the drop.
  await page.evaluate(() => new Promise<void>(resolve => {
    const w = window as unknown as { __drop?: { frames: number; animations: number; resizes: number } };
    w.__drop = { frames: 0, animations: 0, resizes: 0 };
    let armed = false;
    new ResizeObserver(() => { if (armed) w.__drop!.resizes++; }).observe(document.querySelector('[data-preview-root]')!);
    requestAnimationFrame(() => requestAnimationFrame(() => { armed = true; resolve(); }));
    window.addEventListener('pointerup', () => {
      const count = () => { w.__drop!.frames++; w.__drop!.animations = Math.max(w.__drop!.animations, document.getAnimations().length); if (w.__drop!.frames < 30) requestAnimationFrame(count); };
      requestAnimationFrame(count);
    }, { capture: true, once: true });
  }));
  // LayoutCount comes from the browser's own counter over CDP: layouts, not milliseconds, so a slow runner cannot move it.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const layouts = async () => ((await cdp.send('Performance.getMetrics')).metrics.find(metric => metric.name === 'LayoutCount')?.value ?? 0);
  const layoutsBefore = await layouts();
  await page.mouse.up();
  // Two frames later the tiles are in their new order and the settle is playing.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const after = await order(page);
  expect(after).not.toEqual(before);
  expect(after.indexOf('Weather')).toBeGreaterThan(after.indexOf('Demo Guests 2'));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __drop: { frames: number } }).__drop.frames)).toBeGreaterThanOrEqual(30);
  const seen = await page.evaluate(() => (window as unknown as { __drop: { animations: number; resizes: number } }).__drop);
  expect(seen.animations).toBeGreaterThan(0);
  // The drop selects the tile, so the inspector column opens and the canvas takes its new width once (one layout of the preview, spec L-wide):
  // at most one size change of the preview, never a layout per frame.
  expect(seen.resizes).toBeLessThanOrEqual(1);
  // Thirty frames passed after the drop. The drop needs layouts while the order changes, the inspector opens and the settle plays (about one a
  // frame for the animation's length, 17 on a laptop); a layout on every frame that never stops would pass the frame count, so the bound sits under it.
  // Frames are counted, not timed, so a slow runner stretches both alike.
  // The hang itself is guarded by tests/workspace2-drop-budget.test.ts: a drop does not wait for a whole-document compile.
  expect(await layouts() - layoutsBefore).toBeLessThan(28);
  // Once the settle is over the page is still: thirty more frames add at most one layout, so nothing relays out every frame at rest.
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  const resting = await layouts();
  await page.evaluate(() => new Promise<void>(resolve => { let n = 0; const tick = () => { if (++n >= 30) resolve(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
  expect(await layouts() - resting).toBeLessThanOrEqual(1);
  await page.waitForTimeout(120);
  await undo(page);
  expect(await order(page)).toEqual(before);
});

test('Escape cancels a mouse drag and changes nothing', async ({ page }) => {
  test.skip(isPhone(page), 'The mouse route is wide');
  await openWorkspace(page);
  const before = await order(page);
  const from = await centre(previewTile(page, 'Weather')), to = await centre(previewTile(page, 'Demo Guests 2'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y + 8, { steps: 8 });
  await expect(page.getByTestId('drop-cue')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await order(page)).toEqual(before);
  await expect(page.getByTestId('drop-cue')).toHaveCount(0);
});

test('a touch long press picks a tile up and moves it', async ({ page }) => {
  test.skip(!isPhone(page), 'The touch route is the phone');
  await openWorkspace(page);
  const before = await order(page);
  const from = await centre(previewTile(page, 'Weather'));
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', from.x, from.y);
  // The hold is a timer in the page (TOUCH_DELAY); a fixed wait raced it on a slow runner, so wait for the pick-up itself.
  await expect(page.getByTestId('drag-announcement')).toContainText('Picked up Weather');
  // Picking the tile up can reflow the page (its slot closes), so aim at where Demo Guests 2 is once it has stopped moving, not where it was.
  const tile = previewTile(page, 'Demo Guests 2');
  const picked = await stable(tile);
  // Keep the target away from the phone's 56 px auto-scroll edge; this test drops in place, it does not test scrolling.
  await tile.evaluate((element, box) => {
    const scroller = element.closest<HTMLElement>('.sh-scroll')!;
    const bottom = scroller.getBoundingClientRect().bottom;
    scroller.scrollTop += Math.max(0, box.y + box.height / 2 - (bottom - 120));
  }, picked);
  const target = await stable(tile);
  // The trailing half drops after it; the middle lets the cue settle without scrolling the canvas.
  const aim = { x: target.x + target.width * 0.85, y: target.y + target.height * 0.5 };
  for (let step = 1; step <= 8; step += 1) await touch('touchMove', from.x + (aim.x - from.x) * step / 8, from.y + (aim.y - from.y) * step / 8);
  await expect(page.getByTestId('drop-cue')).toBeVisible();
  // The cue follows the last move a frame later: drop only once it has stopped moving, so the drop lands where the finger is.
  let cue = '';
  await expect.poll(async () => { const was = cue; cue = JSON.stringify(await page.getByTestId('drop-cue').boundingBox()); return was === cue; }, { intervals: [150] }).toBe(true);
  await expect(page.getByTestId('drop-container')).toContainText('Guests');
  await snap(page, 'phone-drag-in-progress');
  await touch('touchEnd', aim.x, aim.y);
  await expect.poll(() => order(page)).not.toEqual(before);
  expect((await order(page)).indexOf('Weather')).toBeGreaterThan((await order(page)).indexOf('Demo Guests 2'));
});

test('the keyboard picks a tile up, steps it through the slots, and drops it', async ({ page }) => {
  test.skip(isPhone(page), 'The handle is wide');
  await openWorkspace(page);
  await selectTile(page, 'Weather');
  const before = await order(page);
  await page.getByRole('button', { name: 'Move', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('drag-announcement')).toContainText('Picked up Weather');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('drag-announcement')).toContainText(/Over|Position|position/);
  await expect(page.getByTestId('drop-cue')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await order(page)).toEqual(before);
  await page.getByRole('button', { name: 'Move', exact: true }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('drag-announcement')).toContainText('Moved');
  expect(await order(page)).not.toEqual(before);
  await undo(page);
  expect(await order(page)).toEqual(before);
});

test('Move Up and Move Down each make one undo step', async ({ page }) => {
  await openWorkspace(page);
  const panel = await selectTile(page, 'Weather');
  const before = await order(page);
  await panel.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Move Down' }).click();
  const moved = await order(page);
  expect(moved).not.toEqual(before);
  await undo(page);
  expect(await order(page)).toEqual(before);
});

test('This Page lists the page in order, selects a row on the canvas, and reorders by keyboard', async ({ page }) => {
  await openWorkspace(page);
  // A phone opens This Page from the bottom bar, one level at a time; wider windows show it as the tree under the page on show in the library's Pages panel.
  if (isPhone(page)) await page.getByRole('button', { name: 'This Page', exact: true }).click(); else await openPagesList(page);
  const list = isPhone(page) ? page.getByTestId('level-list') : page.locator('.w2-pages');
  await expect(list).toBeVisible();
  if (!isPhone(page)) {
    // The tree lists the page on show under its tab; its row opens in place to the first-level children.
    await list.locator('[role=treeitem][aria-level="1"][aria-current=page]').first().click();
  }
  await expect(list.getByRole('button', { name: /^Weather/ }).or(list.getByText('Weather', { exact: true })).first()).toBeVisible();
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-this-page`);
  const before = await order(page);
  const grip = list.getByRole('button', { name: 'Move Weather' });
  await grip.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect.poll(() => order(page)).not.toEqual(before);
});

/** Every Studio control on screen, outside the preview, with a side under 44 px. */
const smallControls = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  for (const element of document.querySelectorAll<HTMLElement>('[data-testid=workspace2] button, [data-testid=workspace2] [role=switch], [data-testid=workspace2] [role=menuitem], [data-testid=workspace2] input:not([type=hidden]), [data-testid=workspace2] select, [role=dialog] button, [role=option], .w2-pages button')) {
    if (element.closest('[data-preview-root]') || element.closest('[hidden]') || element.closest('[inert]')) continue;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    if (box.height < 43.5 || box.width < 43.5) out.push(`${element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 20)} ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  return out;
});

test('under a coarse pointer no Studio control is under 44 px', async ({ page }) => {
  test.skip(!isPhone(page), 'The measure is the touch family');
  await stubHouse(page);
  await openWorkspace(page);
  const small = () => smallControls(page);
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  expect(await small()).toEqual([]);
  await previewTile(page, 'Weather').click();
  await expect(page.getByLabel('Properties')).toBeVisible();
  expect(await small()).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('w2:sheet-snap', { detail: 'full' })));
  await page.getByLabel('Properties').getByRole('button', { name: /^Only show when/ }).click();
  await expect(page.getByTestId('condition-editor')).toBeVisible();
  expect(await small()).toEqual([]);
});

/** The heights of every row in the menu that is open now, with the row's name. */
const menuRows = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.w2-menu [role^=menuitem]')].map(row => ({ name: row.textContent?.trim() ?? '', height: row.getBoundingClientRect().height })));
/** Opens a menu, expects it to have rows, and expects every row to be 44 px tall. */
async function expectTallRows(page: Page, open: () => Promise<void>, label: string) {
  await open();
  await expect(page.locator('.w2-menu [role^=menuitem]').first()).toBeVisible();
  const rows = await menuRows(page);
  expect(rows.length, `${label} has rows`).toBeGreaterThan(0);
  expect(rows.filter(row => row.height < 43.5).map(row => `${row.name} ${row.height}`), `${label} rows under 44 px`).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.locator('.w2-menu')).toHaveCount(0);
}

test.describe('every menu row is 44 px under a coarse pointer', () => {
  test('the tile More menu, the Pages More menu and the action value-source menu', async ({ page }) => {
    test.skip(!isPhone(page), 'The measure is the touch family');
    await stubHouse(page);
    await openWorkspace(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const panel = await selectTile(page, 'Weather');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('w2:sheet-snap', { detail: 'full' })));
    await expectTallRows(page, () => panel.getByRole('button', { name: 'More' }).click(), 'the tile More menu');
    await panel.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByLabel('Properties')).toHaveCount(0);
    await page.getByRole('button', { name: 'Pages' }).first().click();
    const pages = page.locator('.w2-pages');
    await expect(pages).toBeVisible();
    await expectTallRows(page, () => pages.getByRole('button', { name: /^More for / }).first().click(), 'the Pages More menu');
    await page.keyboard.press('Escape');
    await expect(pages).toHaveCount(0);
    // The value-source menu of an action's data field.
    await page.locator('.w2-bottom-add').click();
    await page.getByTestId('add-picker').getByRole('listitem').filter({ hasText: 'Button' }).first().click();
    await page.getByLabel('Properties').getByRole('button', { name: /When tapped/ }).click();
    const editor = page.getByTestId('action-editor');
    await editor.getByRole('button', { name: 'Call a Service' }).click();
    await editor.getByRole('button', { name: 'Service', exact: true }).click();
    await page.getByRole('option', { name: /Light: Turn on/ }).first().click();
    await expectTallRows(page, () => editor.getByRole('button', { name: /^Value source for / }).first().click(), 'the value-source menu');
  });

  test.describe('at iPad width', () => {
    test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    test('the Project menu and the Window menu', async ({ page }) => {
      test.skip(test.info().project.name === 'phone', 'The wide touch family runs once');
      await openWorkspace(page);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      await expectTallRows(page, () => page.getByRole('button', { name: 'Project', exact: true }).click(), 'the Project menu');
      await expectTallRows(page, () => page.getByRole('button', { name: 'Window' }).click(), 'the Window menu');
    });
  });
});

test('an emptied title reads as empty, and tapping its Checks row selects the tile and focuses its Title', async ({ page }) => {
  await openWorkspace(page);
  const panel = await selectTile(page, 'Weather');
  const title = panel.getByLabel('Title', { exact: true });
  await title.fill('');
  await title.blur();
  await expect(page.getByTestId('status-tag')).toHaveText('Not Saved', { timeout: 8000 });
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByLabel('Properties')).toHaveCount(0);
  await openChecksFromBar(page);
  const row = page.getByRole('button', { name: /^Untitled .+ in Home: Title is empty\. Add a title\.$/ });
  await expect(row).toBeVisible();
  await expect(page.getByText('is not allowed')).toHaveCount(0);
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-checks-empty-title`);
  await row.click();
  const opened = page.getByLabel('Properties');
  await expect(opened).toBeVisible();
  await expect(opened.getByLabel('Title', { exact: true })).toBeFocused();
  await expect(opened.getByLabel('Title', { exact: true })).toBeInViewport();
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-checks-empty-title-focused`);
});

test('the entity list stays smooth with 5,000 entities: frame times while scrolling and while typing', async ({ page }) => {
  await stubHouse(page, 5000);
  await openWorkspace(page);
  if (isPhone(page)) await page.locator('.w2-bottom-add').click(); else await page.locator('.w2-add-slot').last().click();
  await page.getByTestId('add-picker').getByRole('button', { name: 'Entities' }).click();
  const list = page.getByRole('listbox', { name: /entities/i }).first();
  await expect(list).toBeVisible();
  await expect(list).toHaveAttribute('data-total', '5000');
  expect(await list.getByRole('option').count()).toBeLessThan(80);
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-entity-list-5000`);
  const frames = await page.evaluate(async () => {
    const box = document.querySelector<HTMLElement>('.w2-vlist')!;
    const times: number[] = [];
    let last = performance.now();
    await new Promise<void>(resolve => {
      let count = 0;
      const tick = (now: number) => { times.push(now - last); last = now; box.scrollTop += 600; count += 1; if (count < 90) requestAnimationFrame(tick); else resolve(); };
      requestAnimationFrame(tick);
    });
    return times.slice(2).sort((a, b) => a - b);
  });
  const median = frames[Math.floor(frames.length / 2)], p95 = frames[Math.floor(frames.length * 0.95)];
  console.log(`FRAMES ${isPhone(page) ? 'phone' : 'desktop'} median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${frames.at(-1)!.toFixed(1)} ms`);
  expect(p95).toBeLessThan(50);
  expect(await list.getByRole('option').count()).toBeLessThan(80);
  const typed = Date.now();
  await page.getByRole('searchbox', { name: /Search/ }).first().fill('lamp 42');
  await expect(list.getByRole('option').first()).toContainText(/42/);
  console.log(`FILTER ${isPhone(page) ? 'phone' : 'desktop'} ${Date.now() - typed} ms`);
});

test('the action editor makes a page and a sheet through the one New Page and New Sheet dialogs, and Done keeps both with the action', async ({ page }) => {
  await openWorkspace(page);
  await selectTile(page, 'Weather');
  const panel = page.getByLabel('Properties');
  await panel.getByRole('button', { name: /When tapped/ }).click();
  const editor = page.getByTestId('action-editor');
  await editor.getByRole('button', { name: kindLabel.push, exact: true }).click();
  await editor.getByRole('button', { name: 'Goes to', exact: true }).click();
  await page.getByRole('option', { name: /New Page/ }).click();
  const dialog = page.getByRole('dialog', { name: 'New Page' });
  await expect(dialog.getByText('Link from')).toHaveCount(0);
  await dialog.getByLabel('Name').fill('Garage');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(editor.getByRole('button', { name: 'Goes to', exact: true })).toContainText('Garage');
  await editor.getByRole('button', { name: kindLabel.present, exact: true }).click();
  await editor.getByRole('button', { name: 'Goes to', exact: true }).click();
  await page.getByRole('option', { name: /New Sheet/ }).click();
  await page.getByRole('dialog', { name: 'New Sheet' }).getByLabel('Name').fill('Quick controls');
  await page.getByRole('dialog', { name: 'New Sheet' }).getByRole('button', { name: 'Create' }).click();
  await expect(editor.getByRole('button', { name: 'Goes to', exact: true })).toContainText('Quick controls');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(panel.getByRole('button', { name: /When tapped/ })).toContainText('Quick controls');
  // The preview stayed on its page, and the sheet is in the document.
  // The library and the phone's Pages sheet keep a page in Pages and a sheet in Sheets.
  await openPagesList(page, 'Pages');
  await expect(page.locator('.w2-pages').getByText('Garage', { exact: true }).first()).toBeVisible();
  if (isPhone(page)) await page.locator('.w2-pages-scope').getByRole('button', { name: 'Sheets', exact: true }).click(); else await openLibrary(page, 'Sheets');
  await expect(page.locator('.w2-pages').getByText('Quick controls', { exact: true }).first()).toBeVisible();
});

const kindLabel = { push: 'Open Page', present: 'Open Sheet' };

test.describe('an iPad-width window with a touch pointer', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  test('the selection handle keeps every button at 44 px', async ({ page }) => {
    test.skip(test.info().project.name === 'phone', 'The wide touch family runs once');
    await openWorkspace(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    expect(isPhone(page)).toBe(false);
    await selectTile(page, 'Weather');
    const handle = page.getByTestId('node-handle');
    await expect(handle).toBeVisible();
    const sizes = await handle.getByRole('button').evaluateAll(buttons => buttons.map(button => { const box = button.getBoundingClientRect(); return `${button.getAttribute('aria-label')} ${Math.round(box.width)}x${Math.round(box.height)}`; }));
    expect(sizes.length).toBeGreaterThanOrEqual(3);
    expect(sizes.filter(size => { const [w, h] = size.split(' ').at(-1)!.split('x').map(Number); return w < 44 || h < 44; })).toEqual([]);
  });
});

test('a Toggle offers turn on and turn off, never When tapped, and the draft stays saveable', async ({ page }) => {
  await stubHouse(page);
  await openWorkspace(page);
  if (isPhone(page)) await page.locator('.w2-bottom-add').click(); else await page.locator('.w2-add-slot').last().click();
  const picker = page.getByTestId('add-picker');
  await picker.getByRole('listitem').filter({ hasText: /^Tile$/ }).click();
  await picker.getByRole('listitem').filter({ hasText: 'Run On and Off Services' }).click();
  await page.getByRole('option', { name: /Lamp 0/ }).first().click();
  const panel = page.getByLabel('Properties');
  await expect(panel.getByRole('heading', { name: /Lamp 0/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: /When turned on/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: /When tapped/ })).toHaveCount(0);
  await expect(page.getByTestId('status-tag')).not.toHaveText('Not Saved');
  // Changing the kind swaps the rows with it and keeps the draft free of clashes.
  await panel.getByRole('combobox', { name: 'Kind' }).click();
  await page.getByRole('option', { name: 'Button', exact: true }).click();
  await expect(panel.getByRole('button', { name: /When turned on/ })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: /When tapped/ }).or(panel.getByRole('button', { name: 'Add When tapped' }))).toBeVisible();
  // The kind change left no clash: the only problem is the action the Button still needs, and Checks says so.
  await expect(page.getByTestId('status-tag')).toHaveText('Not Saved', { timeout: 8000 });
  await openChecksFromBar(page);
  await expect(page.getByText('Lamp 0: When tapped is needed.')).toBeVisible();
  await expect(page.getByText('does not work with this kind')).toHaveCount(0);
});

test('under a coarse pointer the Not Saved tag, the Tabs heading and a target chip remove are 44 px too', async ({ page }) => {
  test.skip(!isPhone(page), 'The measure is the touch family');
  await stubHouse(page);
  await openWorkspace(page);
  // The Tabs heading in Pages.
  await page.getByRole('button', { name: 'Pages' }).first().click();
  await expect(page.getByRole('button', { name: /^Tabs · \d+ of \d+$/ })).toBeVisible();
  expect(await smallControls(page)).toEqual([]);
  await page.keyboard.press('Escape');
  // A target chip's remove, in the action editor.
  await page.locator('.w2-bottom-add').click();
  await page.getByTestId('add-picker').getByRole('listitem').filter({ hasText: 'Button' }).first().click();
  const panel = page.getByLabel('Properties');
  await panel.getByRole('button', { name: /When tapped/ }).click();
  const editor = page.getByTestId('action-editor');
  await editor.getByRole('button', { name: 'Call a Service' }).click();
  await editor.getByRole('button', { name: 'Service', exact: true }).click();
  await page.getByRole('option', { name: /Light: Turn on/ }).first().click();
  await editor.getByRole('button', { name: 'Target', exact: true }).click();
  await page.getByRole('option', { name: /Lamp 0/ }).first().click();
  await expect(editor.locator('[data-target="light.demo_0"]')).toBeVisible();
  expect(await smallControls(page)).toEqual([]);
  const remove = await editor.locator('.w2-chip-remove').first().boundingBox();
  expect(remove!.width).toBeGreaterThanOrEqual(43.5);
  expect(remove!.height).toBeGreaterThanOrEqual(43.5);
});

// A page and a sheet may share a title too; the group heading ("Demo · Page", "Demo · Sheet") tells those apart.
test('Move To… tells apart places that share a title by their page and containers', async ({ page }) => {
  await openWorkspace(page);
  const panel = await selectTile(page, 'Weather');
  if (isPhone(page)) await page.evaluate(() => window.dispatchEvent(new CustomEvent('w2:sheet-snap', { detail: 'full' })));
  await panel.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Move To…' }).click();
  const rows = await page.locator('.w2-move .w2-link-row').evaluateAll(list => list.map(row => ({ title: row.querySelector('span')?.textContent ?? '', via: row.querySelector('.w2-page-via')?.textContent ?? '', group: row.closest('section')?.getAttribute('aria-label') ?? '' })));
  const titles = new Map<string, string[]>();
  for (const row of rows) titles.set(row.title, [...(titles.get(row.title) ?? []), row.via && `${row.group}: ${row.via}`]);
  const shared = [...titles].filter(([, vias]) => vias.length > 1);
  expect(shared.length).toBeGreaterThan(0);
  for (const [title, vias] of shared) { expect(vias.every(Boolean), title).toBe(true); expect(new Set(vias).size, title).toBe(vias.length); }
});

test('under a coarse pointer the Remove beside Shown as and On when is 44 px tall', async ({ page }) => {
  test.skip(!isPhone(page), 'The measure is the touch family');
  await stubHouse(page);
  await openWorkspace(page);
  await page.locator('.w2-bottom-add').click();
  await page.getByTestId('add-picker').getByRole('button', { name: 'Entities' }).click();
  await page.getByRole('option', { name: /Lamp 0/ }).first().click();
  const panel = page.getByLabel('Properties');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('w2:sheet-snap', { detail: 'full' })));
  const removes = panel.locator('.w2-remove');
  expect(await removes.count()).toBeGreaterThan(0);
  for (const box of await removes.evaluateAll(list => list.map(item => { const r = item.getBoundingClientRect(); return { label: item.getAttribute('aria-label'), h: r.height, w: r.width }; }))) {
    expect(box.h, `${box.label} ${box.w}x${box.h}`).toBeGreaterThanOrEqual(43.5);
  }
});

test('under a coarse pointer the Not Saved tag is 44 px', async ({ page }) => {
  test.skip(!isPhone(page), 'The measure is the touch family');
  await openWorkspace(page);
  await page.route('**/native/api/draft', route => route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { error: 'The disk is full.' } }) : route.continue());
  await selectTile(page, 'Lights');
  await page.getByLabel('Title', { exact: true }).first().fill('Lamps');
  await expect(page.getByTestId('status-tag')).toHaveText('Not Saved', { timeout: 8000 });
  expect(await smallControls(page)).toEqual([]);
});

test('Move To… groups the places by page, searches them and moves the tile', async ({ page }) => {
  await openWorkspace(page);
  const panel = await selectTile(page, 'Weather');
  if (isPhone(page)) await page.evaluate(() => window.dispatchEvent(new CustomEvent('w2:sheet-snap', { detail: 'full' })));
  await panel.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Move To…' }).click();
  const search = page.getByRole('searchbox', { name: 'Search places' });
  await expect(search).toBeVisible();
  const all = await page.locator('.w2-move .w2-link-row').count();
  expect(all).toBeGreaterThan(5);
  expect(await page.locator('.w2-move h3').count()).toBeGreaterThan(1);
  await search.fill('cameras');
  const found = await page.locator('.w2-move .w2-link-row').count();
  expect(found).toBeGreaterThan(0);
  expect(found).toBeLessThan(all);
  // The search box sits inside its sheet, with its margin on both sides.
  const box = (await search.boundingBox())!, host = (await page.locator('.w2-move').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(host.x);
  expect(box.x + box.width).toBeLessThanOrEqual(host.x + host.width);
  await snap(page, `${isPhone(page) ? 'phone' : 'desktop'}-move-to`);
  await page.locator('.w2-move .w2-link-row').first().click();
  await expect(page.locator('.w2-move')).toHaveCount(0);
});

test('the Add picker has Tiles, Templates and Entities at every width', async ({ page }) => {
  await openWorkspace(page);
  if (isPhone(page)) await page.locator('.w2-bottom-add').click(); else await page.locator('.w2-add-slot').last().click();
  const picker = page.getByTestId('add-picker');
  await expect(picker.getByRole('group', { name: 'Kind' }).getByRole('button')).toHaveText(['Tiles', 'Templates', 'Entities']);
  await expect(picker.getByRole('searchbox', { name: 'Search tiles, templates and entities' })).toBeVisible();
  await picker.getByRole('button', { name: 'Templates' }).click();
  const ready = picker.getByRole('list', { name: 'Ready-Made' });
  await expect(ready.getByRole('listitem')).toHaveCount(18);
  await expect(ready.locator('.w2-add-choice-name')).toHaveText(['Light Tile', 'Switch / Power Tile', 'Security System', 'Binary Sensor Tile', 'Light Detail Sheet', 'Lock Tile', 'Garage Door Tile', 'Blind / Cover Tile', 'Camera Tile', 'Camera Viewer', 'Room Overview', 'Weather Summary', 'Weather Forecast Sheet', 'Media Player Card', 'Remote D-Pad', 'Vacuum / Robot Card', 'Robot Sheet', 'To-Do / Checklist']);

  await expect(picker.getByTestId('saved-empty')).toHaveText('No templates yet. Choose Save as Template from a component’s More menu.');
});
