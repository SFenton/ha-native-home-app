import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { level, library, press, pressOn, ready, row, see, select, waitUntilGone } from '../support/steps';
import { flowsDocument, levelsDocument, templatesDocument } from '../support/documents';

/** The same library on a tablet-sized window: a flyout over the rail, and how a person moves through it. */
const meta = { title: 'Studio/Library flyout', component: Studio, globals: { viewport: { value: 'tablet' } } } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The Tabs flyout. The tab bar as a tree: each tab opens in place to what its page holds. */
export const Tabs: Story = {
  parameters: { covers: ['flyout:tabs'] },
  play: async () => { await ready(); await library('Tabs'); },
};

/** The Pages flyout. Pages that are not a tab, under the page that opens them. */
export const Pages: Story = {
  parameters: { covers: ['flyout:pages'] },
  play: async () => { await ready(); await library('Pages'); },
};

/** The Sheets flyout. The app’s sheets, grouped by how they open, with their levels. */
export const Sheets: Story = {
  parameters: { covers: ['flyout:sheets'], studio: { document: levelsDocument } },
  play: async () => { await ready(); await library('Sheets'); },
};

/** The Modals flyout. Sheets that cover the whole screen. */
export const Modals: Story = {
  parameters: { covers: ['flyout:modals'], studio: { document: () => levelsDocument({ fullScreen: true }) } },
  play: async () => { await ready(); await library('Modals'); },
};

/** The Components flyout. Templates, layout, tiles and content to drag or click onto the page. */
export const Components: Story = {
  parameters: { covers: ['flyout:components'], studio: { document: templatesDocument } },
  play: async () => { await ready(); await library('Components'); },
};

/** The Controls flyout. Toggles, commands, choices, buttons and links. */
export const Controls: Story = {
  parameters: { covers: ['flyout:controls'] },
  play: async () => { await ready(); await library('Controls'); },
};

/** The Flows flyout. Logic templates, data flows and the logic inside fields. */
export const Flows: Story = {
  parameters: { covers: ['flyout:flows'], studio: { document: flowsDocument } },
  play: async () => { await ready(); await library('Flows'); },
};

/** The Data flyout. Entities by area, app topics and models, with what reads each. */
export const Data: Story = {
  parameters: { covers: ['flyout:data'] },
  play: async () => { await ready(); await library('Data'); },
};

/** The first row is a pop-up button that goes from one flyout to another without closing. */
export const SwitchCategory: Story = {
  play: async () => { await ready(); await library('Tabs'); await pressOn('.w2-lib-picker'); await press('Data', '.w2-menu'); await see('[data-testid=library-panel]', 'Data'); },
};

/** Into a level and back out by Back. */
export const DrillInAndBack: Story = {
  play: async () => { await ready(); await library('Tabs'); await row('Home'); await row('Status'); await level('Status'); await press(/^Back to/, '[data-testid=library-panel]'); await level('Tabs'); },
};

/** Selecting a tile opens the inspector and closes the flyout: the two never show together. */
export const SelectionReplacesTheFlyout: Story = {
  play: async () => { await ready(); await library('Tabs'); await select('node:hc-home-guest-0'); await waitUntilGone('[data-testid=library-panel]'); },
};

/** Close slides the flyout away and focus goes back to its rail button. */
export const CloseReturnsToTheRail: Story = {
  play: async () => { await ready(); await library('Controls'); await press('Close', '[data-testid=library-panel]'); await waitUntilGone('[data-testid=library-panel]'); },
};
