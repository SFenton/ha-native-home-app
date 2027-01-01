import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { ready, select } from '../support/steps';
import { placedDocument } from '../support/documents';

/** What the Controls palette adds. Its Toggle is under Tiles. */
const meta = { title: 'Templates/Controls', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A button that calls a service. */
export const Command: Story = {
  name: 'Command',
  parameters: { covers: ['catalog:command'], studio: { document: () => placedDocument('command') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** One of two to twelve. */
export const Choice: Story = {
  name: 'Choice',
  parameters: { covers: ['catalog:choice'], studio: { document: () => placedDocument('choice') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A prominent button. */
export const PrimaryButton: Story = {
  name: 'Button',
  parameters: { covers: ['catalog:primary-button'], studio: { document: () => placedDocument('primary-button') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A row that opens a page. */
export const SettingsLink: Story = {
  name: 'Settings link',
  parameters: { covers: ['catalog:settings-link'], studio: { document: () => placedDocument('settings-link') } },
  play: async () => { await ready(); await select('node:placed'); },
};
