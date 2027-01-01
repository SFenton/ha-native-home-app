import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { mode, ready, select } from '../support/steps';
import { placedDocument, templatesDocument } from '../support/documents';

/** The light templates the Studio ships, and one a person saved. */
const meta = { title: 'Templates/Library templates', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Power and a brightness swipe. */
export const LightTile: Story = {
  parameters: { covers: ['catalog:tpl-light-tile'], studio: { document: () => placedDocument('tpl-light-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Power and no swipe. */
export const PowerLightTile: Story = {
  parameters: { covers: ['catalog:tpl-power-tile'], studio: { document: () => placedDocument('tpl-power-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** The Light Tile as a person uses it. */
export const LightTileInUse: Story = {
  parameters: { studio: { document: () => placedDocument('tpl-light-tile') } },
  play: async () => { await ready(); await mode('Use'); },
};

/** A template saved from this project, in two places. */
export const SavedTemplate: Story = {
  parameters: { studio: { document: templatesDocument } },
  play: async () => { await ready(); await select('node:demo-place-a'); },
};
