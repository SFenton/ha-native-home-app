import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { ready, select } from '../support/steps';
import { placedDocument } from '../support/documents';

/** Containers, exactly as the Add picker makes them. */
const meta = { title: 'Templates/Layout', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A titled group. */
export const Section: Story = {
  name: 'Section',
  parameters: { covers: ['catalog:section'], studio: { document: () => placedDocument('section') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Tiles in columns. */
export const TileGrid: Story = {
  name: 'Tile grid',
  parameters: { covers: ['catalog:tile-grid'], studio: { document: () => placedDocument('tile-grid') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A row of chips that scrolls sideways. */
export const StatusRail: Story = {
  name: 'Status rail',
  parameters: { covers: ['catalog:status-rail'], studio: { document: () => placedDocument('status-rail') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Areas that swap in place. */
export const LocalTabs: Story = {
  name: 'Tabs',
  parameters: { covers: ['catalog:local-tabs'], studio: { document: () => placedDocument('local-tabs') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A base with up to four things on top. */
export const Overlay: Story = {
  name: 'Overlay',
  parameters: { covers: ['catalog:overlay'], studio: { document: () => placedDocument('overlay') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A row or a column. */
export const Stack: Story = {
  name: 'Stack',
  parameters: { covers: ['catalog:stack'], studio: { document: () => placedDocument('stack') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Cards that scroll sideways. */
export const Carousel: Story = {
  name: 'Carousel',
  parameters: { covers: ['catalog:carousel'], studio: { document: () => placedDocument('carousel') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** One cell for each record of a data flow. */
export const Repeat: Story = {
  name: 'Repeat',
  parameters: { covers: ['catalog:repeat'], studio: { document: () => placedDocument('repeat') } },
  play: async () => { await ready(); await select('node:placed'); },
};
