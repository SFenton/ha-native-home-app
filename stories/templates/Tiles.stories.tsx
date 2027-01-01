import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { ready, select } from '../support/steps';
import { placedDocument } from '../support/documents';

/** Every answer to “What should this tile do?”. */
const meta = { title: 'Templates/Tiles', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Turns a switch on or off. */
export const ActionTile: Story = {
  name: 'Switch an entity',
  parameters: { covers: ['catalog:action-tile'], studio: { document: () => placedDocument('action-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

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

/** A room’s colors and state labels. */
export const RoomStateTile: Story = {
  name: 'Show a room face',
  parameters: { covers: ['catalog:room-state-tile'], studio: { document: () => placedDocument('room-state-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Combined state for a set of entities. */
export const OverviewStateTile: Story = {
  name: 'Show a status overview',
  parameters: { covers: ['catalog:overview-state-tile'], studio: { document: () => placedDocument('overview-state-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A still that opens its viewer. */
export const CameraPreviewTile: Story = {
  name: 'Show a camera preview',
  parameters: { covers: ['catalog:camera-preview-tile'], studio: { document: () => placedDocument('camera-preview-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** One of a media remote’s apps. */
export const AppLaunchTile: Story = {
  name: 'Launch an app',
  parameters: { covers: ['catalog:app-launch-tile'], studio: { document: () => placedDocument('app-launch-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};
