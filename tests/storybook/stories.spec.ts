import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * Every story renders and plays to its end: each press finds its control and nothing throws. The list is the built Storybook's own index, so a new story is covered
 * as soon as it exists. `STUDIO_EVIDENCE_DIR` keeps a picture of each story's last frame.
 */
const index = JSON.parse(readFileSync('storybook-static/index.json', 'utf8')) as { entries: Record<string, { id: string; type: string; title: string; name: string }> };
const evidence = process.env.STUDIO_EVIDENCE_DIR;
type Channel = { last(event: string): unknown[] | undefined };
/** Storybook ends a failed story in the phase `finished` like any other, so a failure is read from the events it sends. */
const FAILURES = ['storyThrewException', 'storyErrored', 'storyMissing', 'playFunctionThrewException', 'unhandledErrorsWhilePlaying'];

for (const story of Object.values(index.entries).filter(entry => entry.type === 'story')) {
  test(`${story.title} / ${story.name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.text().includes('Storybook server has no answer')) errors.push(message.text()); });
    await page.goto(`/iframe.html?id=${story.id}&viewMode=story`);
    // The story says how big its window is; Storybook's own frame would size it.
    const size = await page.waitForFunction(() => document.documentElement.dataset.storyWindow).then(handle => handle.jsonValue()) as string;
    const [width, height] = size.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await page.waitForFunction(names => {
      const channel = (window as unknown as { __STORYBOOK_ADDONS_CHANNEL__?: Channel }).__STORYBOOK_ADDONS_CHANNEL__;
      return ['storyFinished', ...names].some(name => channel?.last(name));
    }, FAILURES, { timeout: 45_000 });
    const failures = await page.evaluate(names => {
      const channel = (window as unknown as { __STORYBOOK_ADDONS_CHANNEL__: Channel }).__STORYBOOK_ADDONS_CHANNEL__;
      const said = names.map(name => channel.last(name)?.[0]).filter(Boolean).flat() as { message?: string; title?: string }[];
      const status = (channel.last('storyFinished')?.[0] as { status?: string } | undefined)?.status;
      return said.length ? said.map(item => item.message ?? item.title ?? JSON.stringify(item)) : status === 'error' ? ['The story failed'] : [];
    }, FAILURES);
    if (evidence) await page.screenshot({ path: `${evidence}/${story.id}.png`, animations: 'disabled' });
    expect([...failures, ...errors]).toEqual([]);
  });
}
