import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { press, pressOn, project, ready, see, select } from '../support/steps';
import { repeatedDocument, templatesDocument } from '../support/documents';

/** On a phone every panel is a sheet over the simulator. */
const meta = { title: 'Studio/Phone sheets', component: Studio, globals: { viewport: { value: 'phone' } } } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The Pages sheet: Tabs, Pages, Sheets and Modals. */
export const Pages: Story = {
  play: async () => { await ready(); await press(/^Pages/); await see('.w2-pages-scope'); },
};

/** This Page: the page as a list to go into and reorder. */
export const ThisPage: Story = {
  play: async () => { await ready(); await press('This Page'); await see('[data-testid=level-sheet]'); },
};

/** Down two levels and back. */
export const IntoALevelAndBack: Story = {
  play: async () => { await ready(); await press('This Page'); await press(/^Conditional content/, '[data-testid=level-sheet]'); await press(/^Guests Staying Over/, '[data-testid=level-sheet]'); await press(/^Back to/, '[data-testid=level-sheet]'); },
};

/** The Add picker. */
export const Add: Story = {
  play: async () => { await ready(); await pressOn('.w2-bottom-add'); await see('[data-testid=add-picker]'); },
};

/** Properties open at half height with the tile still in view. */
export const Properties: Story = {
  play: async () => { await ready(); await select('node:hc-home-guest-0'); },
};

/** The Project sheet. */
export const Project: Story = {
  play: async () => { await ready(); await project(); await see('.w2-project-sheet'); },
};

/** Checks, a page of the Project sheet. */
export const Checks: Story = {
  play: async () => { await ready(); await project('Checks'); },
};

/** The device list, a page of the Project sheet. */
export const Window: Story = {
  play: async () => { await ready(); await project('Window'); },
};

/** Templates, a page of the Project sheet. */
export const Templates: Story = {
  parameters: { studio: { document: templatesDocument } },
  play: async () => { await ready(); await project('Templates'); },
};

/** Repeated pieces with the page above them. */
export const RepeatedPieces: Story = {
  parameters: { studio: { document: repeatedDocument } },
  play: async () => { await ready(); await project('Templates'); await press(/^Find Repeated Pieces/); await see('[data-testid=repeats-sheet]'); },
};
