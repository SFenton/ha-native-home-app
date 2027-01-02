import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { ready, select } from '../support/steps';
import { placedDocument } from '../support/documents';

/** Every answer to “What should this tile do?”. */
const meta = { title: 'Templates/Tiles', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A toggle drawn as a tile. */
export const BoundControl: Story = {
  name: 'Run on and off services',
  parameters: { covers: ['catalog:bound-control'], studio: { document: () => placedDocument('bound-control') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Goes to another page. */
export const NavigationTile: Story = {
  name: 'Open a page',
  parameters: { covers: ['catalog:navigation-tile'], studio: { document: () => placedDocument('navigation-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Follows a device through its states. */
export const StateTile: Story = {
  name: 'Show a device’s state',
  parameters: { covers: ['catalog:state-tile'], studio: { document: () => placedDocument('state-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A generic sensor tile. */
export const BinarySensorTile: Story = {
  name: 'Show a binary sensor',
  parameters: { covers: ['catalog:binary-sensor-tile'], studio: { document: () => placedDocument('binary-sensor-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};
