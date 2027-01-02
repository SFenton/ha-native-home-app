import { userEvent, waitFor } from 'storybook/test';

/**
 * What a person does in a story, one press at a time; each shows as a line in Storybook's Interactions panel. A control is found by its accessible name among those
 * on screen now, so a renamed or missing control fails the story.
 */
type Name = string | RegExp;
const CONTROLS = 'button, a[href], summary, input, textarea, select, [role=button], [role=menuitem], [role=menuitemradio], [role=option], [role=switch], [role=tab], [role=combobox], [role=treeitem], [role=slider]';
const nameOf = (element: Element) => (element.getAttribute('aria-label') ?? (element as HTMLInputElement).labels?.[0]?.textContent ?? element.textContent ?? '').replace(/\s+/g, ' ').trim();
const matches = (element: Element, name: Name) => typeof name === 'string' ? nameOf(element) === name : name.test(nameOf(element));
const onScreen = (element: Element) => { const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0 && !element.closest('[inert], [hidden]') && getComputedStyle(element).visibility !== 'hidden'; };
const soon = { timeout: 10_000, interval: 50 };

/** Waits for an element on screen. */
export function see(selector: string, name?: Name): Promise<HTMLElement> {
  return waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>(selector)].find(element => (name === undefined || matches(element, name)) && onScreen(element));
    if (!found) throw new Error(`Nothing on screen matches ${selector}${name === undefined ? '' : ` named ${name}`}`);
    return found;
  }, soon);
}
/** Presses the control with this name; `within` is a selector it is inside. */
export async function press(name: Name, within = ''): Promise<void> {
  await userEvent.click(await see(CONTROLS.split(', ').map(item => `${within} ${item}`.trim()).join(', '), name));
}
/** Presses whatever a selector finds. */
export async function pressOn(selector: string): Promise<void> { await userEvent.click(await see(selector)); }
/** Types into the field with this name. */
export async function type(name: Name, text: string): Promise<void> {
  const field = await see('input, textarea', name);
  await userEvent.clear(field);
  await userEvent.type(field, text);
}

/** Waits until the window has the story's size and the Studio has drawn its draft. */
export async function ready(): Promise<void> {
  const [width, height] = (document.documentElement.dataset.storyWindow ?? '').split('x').map(Number);
  // A window that never gets there (the story opened on its own in a tab) still plays.
  await waitFor(() => { if (innerWidth !== width || innerHeight !== height) throw new Error('resizing'); }, { timeout: 3000, interval: 50 }).catch(() => undefined);
  await see('button', 'Publish');
  await see('[data-preview-root] .sh-page');
}
const PREVIEW = '[data-preview-root]';
/** An element of the simulated app, by its selection key (`node:…`, `page:…`). */
export const inApp = (key: string) => `${PREVIEW} [data-sel="${key}"]`;
/** Opens the library on a category. */
export async function library(category: string): Promise<void> {
  const button = await see('.w2-lib-rail button', category);
  if (button.getAttribute('aria-pressed') !== 'true') await userEvent.click(button);
  await see('[data-testid=library-panel]', category);
}
/** Presses a row of the library's tree by its title: a page or sheet opens in place, a container inside it is gone into. */
export async function row(title: string): Promise<void> {
  const text = await see('[data-testid=library-panel] [role=treeitem] .w2-tree-title', title);
  await userEvent.click(text.closest<HTMLElement>('[role=treeitem]')!);
}
/** Waits for the library to show this level. */
export const level = (title: Name) => see('[data-testid=library-panel] h2', title);
/** Opens the More menu of a row in the library's tree and presses an item. */
export async function rowMenu(title: string, item: Name): Promise<void> { await press(`More for ${title}`, '[data-testid=library-panel]'); await press(item, '.w2-menu'); }
/** Opens the Project menu (a sheet on a phone) and one of its rows. */
export async function project(row?: Name): Promise<void> {
  await press('Project');
  if (row !== undefined) await press(row, '.w2-project-menu, .w2-project-sheet'.split(', ').find(item => document.querySelector(item)) ?? '');
}
/** Switches between editing the app and using it. */
export const mode = (name: 'Edit' | 'Use') => press(name);
/** Selects something in the simulator, which opens its properties. */
export async function select(key: string): Promise<void> { await pressOn(inApp(key)); await see('[aria-label=Properties]'); }
/** Taps something in the simulated app, in Use. */
export async function tap(key: string): Promise<void> {
  const host = await see(inApp(key));
  await userEvent.click(host.querySelector<HTMLElement>('button, [role=button], [role=switch]') ?? host);
}
/** Picks a device for the simulator. */
export async function device(name: string): Promise<void> { await press(/^Window(,|$)/); await press(name); }
/** Opens the context menu of something in the simulator. */
export async function contextMenu(key: string): Promise<void> {
  await userEvent.pointer({ keys: '[MouseRight]', target: await see(inApp(key)) });
  await see('[data-testid=element-menu]');
}
/** Waits for a dialog by its title. */
export const dialog = (title: Name) => see('[role=dialog] h2, [role=alertdialog] h2, .w2-pushed-head h2, .w2-pushed-head h3', title);
/** Opens the Add picker with its key. */
export async function openAdd(): Promise<void> { await userEvent.keyboard('a'); await see('[data-testid=add-picker]'); }
/** Waits until nothing on screen matches. */
export const waitUntilGone = (selector: string) => waitFor(() => { if ([...document.querySelectorAll(selector)].some(onScreen)) throw new Error(`${selector} is still on screen`); }, soon);
/** Presses Back or Close in the simulated app. */
export const appButton = (name: 'Back' | 'Close') => press(name === 'Back' ? /^Back/ : /^Close/, `${PREVIEW} .sh-screen`);
/** Waits for the simulated app's sheet to show the page with this title. */
export const sheetTitled = (title: string) => see(`${PREVIEW} .sh-sheet :is(h1, h2, .sh-title, .sh-nav-title)`, title);
