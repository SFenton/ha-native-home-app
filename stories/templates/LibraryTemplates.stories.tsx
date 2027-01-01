import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { mode, press, ready, see, select } from '../support/steps';
import { placedDocument, templatesDocument } from '../support/documents';

/** The templates the Studio ships, and one a person saved. */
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

/** The Ready-Made security card: a state over four buttons, all ordinary parts. */
export const SecuritySystem: Story = {
  parameters: { covers: ['catalog:tpl-security-system'], studio: { document: () => placedDocument('tpl-security-system') } },
  play: async () => { await ready(); await select('node:placed'); },
};

const armAway = async () => { await ready(); await mode('Use'); await press(/^Away/, '[data-preview-root]'); await see('[data-preview-root] .sh-text-title2', 'Armed Away'); };
/** Arming it: the card changes at the tap. */
export const SecuritySystemArmed: Story = {
  parameters: { studio: { document: () => placedDocument('tpl-security-system') } },
  play: armAway,
};

/** Disarming asks first. */
export const SecuritySystemDisarm: Story = {
  parameters: { studio: { document: () => placedDocument('tpl-security-system') } },
  play: async () => { await armAway(); await press(/^Disarm/, '[data-preview-root]'); await see('[data-testid=sim-alert]'); },
};
