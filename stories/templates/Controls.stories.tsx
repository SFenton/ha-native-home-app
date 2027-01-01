import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { inApp, mode, pressOn, ready, see, select } from '../support/steps';
import { placedDocument, sceneHouse, scheduleDocument, scheduleHouse } from '../support/documents';

/** What the Controls palette adds, and the schedule editor. The palette’s Toggle is under Tiles. */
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

/** One of an entity’s own options, as a row with a menu. */
export const Dropdown: Story = {
  parameters: { covers: ['catalog:dropdown'], studio: { document: () => placedDocument('dropdown'), house: sceneHouse } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** The Dropdown’s menu, as a person uses it. */
export const DropdownOpen: Story = {
  parameters: { studio: { document: () => placedDocument('dropdown'), house: sceneHouse } },
  play: async () => { await ready(); await mode('Use'); await pressOn(`${inApp('node:placed')} button`); await see('.sh-menu [role=menuitemradio]', 'Dinner'); },
};

/** A Home Assistant schedule with the fields a maker gives its activities. */
export const ScheduleEditor: Story = {
  name: 'Schedule editor',
  parameters: { covers: ['catalog:schedule-editor'], studio: { document: scheduleDocument, house: scheduleHouse } },
  play: async () => { await ready(); await select('node:placed'); },
};
