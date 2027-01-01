import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { ready, select } from '../support/steps';
import { dialDocument, dialHouse } from '../support/documents';

/** What each Start From preset of the Dial Control makes. */
const meta = { title: 'Templates/Dial starts', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Start From: Blank. */
export const Blank: Story = {
  parameters: { covers: ['dial:blank'], studio: { document: () => dialDocument('blank') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Start From: One Value. */
export const One: Story = {
  name: 'One Value',
  parameters: { covers: ['dial:one'], studio: { document: () => dialDocument('one') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Start From: Range. */
export const Range: Story = {
  parameters: { covers: ['dial:range'], studio: { document: () => dialDocument('range') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Start From: Thermostat. */
export const Thermostat: Story = {
  parameters: { covers: ['dial:thermostat'], studio: { document: () => dialDocument('thermostat'), house: dialHouse } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Start From: Bed. */
export const Bed: Story = {
  parameters: { covers: ['dial:bed'], studio: { document: () => dialDocument('bed') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Start From: Humidifier Mist. */
export const HumidifierMist: Story = {
  name: 'Humidifier Mist',
  parameters: { covers: ['dial:humidifier-mist'], studio: { document: () => dialDocument('humidifier-mist'), house: dialHouse } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Start From: Humidifier Target. */
export const HumidifierTarget: Story = {
  name: 'Humidifier Target',
  parameters: { covers: ['dial:humidifier-target'], studio: { document: () => dialDocument('humidifier-target'), house: dialHouse } },
  play: async () => { await ready(); await select('node:placed'); },
};
