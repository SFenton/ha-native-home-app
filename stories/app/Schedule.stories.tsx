import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { mode, press, pressOn, ready, see } from '../support/steps';
import { scheduleDocument, scheduleHouse } from '../support/documents';

/** A schedule in the simulated app: the list, one activity’s editor, and what it asks. */
const meta = { title: 'App/Schedule', component: Studio, parameters: { studio: { document: scheduleDocument, house: scheduleHouse } } } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

const EDITOR = '[data-testid="schedule-editor.editor"]';
async function openMorning(): Promise<void> { await ready(); await mode('Use'); await press(/^Morning/, '[data-testid="schedule-editor.list"]'); await see(EDITOR); }

/** The activities, with the one running now. */
export const Activities: Story = {
  play: async () => { await ready(); await mode('Use'); await see('[data-testid="schedule-editor.rule"]'); },
};

/** A new activity starts from the maker’s defaults. */
export const AddActivity: Story = {
  play: async () => { await ready(); await mode('Use'); await pressOn('[data-testid="schedule-editor.add"]'); await see(EDITOR); },
};

/** Name, days, Start and End in line, then the maker’s own fields. */
export const EditActivity: Story = { play: openMorning };

/** Mode is a pull-down menu. */
export const ModeMenu: Story = {
  play: async () => { await openMorning(); await pressOn(`${EDITOR} .sh-dropdown button`); await see('.sh-menu [role=menuitemradio]', 'Cool'); },
};

/** A change saved: back to the list with the new day. */
export const SaveActivity: Story = {
  play: async () => { await openMorning(); await press('saturday', EDITOR); await pressOn('[data-testid="schedule-editor.save"]'); await see('[data-testid="schedule-editor.list"]'); },
};

/** Delete names the activity and asks first. */
export const DeleteActivity: Story = {
  play: async () => { await openMorning(); await pressOn('[data-testid="schedule-editor.delete"]'); await see('[data-testid=sim-alert]'); },
};
