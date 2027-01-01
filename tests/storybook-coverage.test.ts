import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import deviceControls from '../src/preview2/fixtures/device-controls.json';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import { dialStarts } from '../src/shared/composition/dial-control-edit';
import { tileTypes } from '../src/workspace2/add/catalog';
import { categories } from '../src/workspace2/layout';
import type { NavigationRequest } from '../src/workspace2/navigation/controller';
import { dialogTitles } from '../src/workspace2/projectDialogs';
import type { PropertiesTarget } from '../src/workspace2/useWorkspace2';

/**
 * The Storybook shows every panel, flyout, dialog, sheet, control page and template the Studio has. Each story says what it covers (`parameters.covers`); this
 * compares that with the lists the Studio itself is built from, so adding to the Studio without a story fails here.
 */
// These two are types only, so a new kind fails the typecheck until it is listed, and then fails here until it has a story.
const inspectors: Record<PropertiesTarget['kind'], true> = {
  node: true, page: true, modal: true, level: true, area: true, flow: true, template: true, source: true, repeat: true, logic: true, tabs: true, header: true, wallpaper: true, styles: true,
};
const creations: Record<NavigationRequest['kind'], true> = { page: true, sheet: true, tab: true, rename: true, delete: true, level: true, 'first-level': true, 'rename-level': true, 'delete-level': true };

const wanted: Record<string, readonly string[]> = {
  library: categories,
  flyout: categories,
  inspector: Object.keys(inspectors),
  create: Object.keys(creations),
  dialog: Object.keys(dialogTitles),
  catalog: tileTypes.map(type => type.key),
  dial: dialStarts.map(start => start.value),
  sheet: homeDomains.document.modals.map(modal => modal.id),
  // A page with nothing on it is only a place for the others to link to.
  controls: deviceControls.document.pages.filter(page => page.components.length > 0).map(page => page.id),
};

const files = readdirSync('stories', { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.stories.tsx'));
const covered = files.flatMap(file => [...readFileSync(join('stories', file), 'utf8').matchAll(/covers: \[([^\]]*)\]/g)]
  .flatMap(([, list]) => [...list.matchAll(/'([^']+)'/g)].map(([, name]) => name)));

describe('the Storybook', () => {
  it.each(Object.entries(wanted))('has a story for every %s', (kind, names) => {
    expect(names.length).toBeGreaterThan(0);
    expect(names.map(name => `${kind}:${name}`).filter(name => !covered.includes(name))).toEqual([]);
  });

  it('covers nothing the Studio no longer has', () => {
    const known = Object.entries(wanted).flatMap(([kind, names]) => names.map(name => `${kind}:${name}`));
    expect(covered.filter(name => !known.includes(name))).toEqual([]);
  });
});
