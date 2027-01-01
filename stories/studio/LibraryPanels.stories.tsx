import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { level, library, mode, press, pressOn, ready, row, see, type } from '../support/steps';
import { flowsDocument, levelsDocument, repeatedDocument, templatesDocument } from '../support/documents';

/** Every panel the library rail opens on a wide window, docked beside the rail. */
const meta = { title: 'Studio/Library panels', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The tab bar as a tree: each tab opens in place to what its page holds. */
export const Tabs: Story = {
  parameters: { covers: ['library:tabs'] },
  play: async () => { await ready(); await library('Tabs'); },
};

/** Pages that are not a tab, under the page that opens them. */
export const Pages: Story = {
  parameters: { covers: ['library:pages'] },
  play: async () => { await ready(); await library('Pages'); },
};

/** The app’s sheets, grouped by how they open, with their levels. */
export const Sheets: Story = {
  parameters: { covers: ['library:sheets'], studio: { document: levelsDocument } },
  play: async () => { await ready(); await library('Sheets'); },
};

/** Sheets that cover the whole screen. */
export const Modals: Story = {
  parameters: { covers: ['library:modals'], studio: { document: () => levelsDocument({ fullScreen: true }) } },
  play: async () => { await ready(); await library('Modals'); },
};

/** Templates, layout, tiles and content to drag or click onto the page. */
export const Components: Story = {
  parameters: { covers: ['library:components'], studio: { document: templatesDocument } },
  play: async () => { await ready(); await library('Components'); },
};

/** Toggles, commands, choices, buttons and links. */
export const Controls: Story = {
  parameters: { covers: ['library:controls'] },
  play: async () => { await ready(); await library('Controls'); },
};

/** Logic templates, data flows and the logic inside fields. */
export const Flows: Story = {
  parameters: { covers: ['library:flows'], studio: { document: flowsDocument } },
  play: async () => { await ready(); await library('Flows'); },
};

/** Entities by area, app topics and models, with what reads each. */
export const Data: Story = {
  parameters: { covers: ['library:data'] },
  play: async () => { await ready(); await library('Data'); },
};

/** Going into a level of the tree: its rows, a way back, Add Here and Settings. */
export const InsideATab: Story = {
  play: async () => { await ready(); await library('Tabs'); await row('Home'); await row('Status'); await level('Status'); },
};

/** A row’s More menu: Rename, Move and Delete. */
export const ListActions: Story = {
  play: async () => { await ready(); await library('Pages'); await press(/^More for/, '[data-testid=library-panel]'); },
};

/** A search with no result. */
export const NothingMatches: Story = {
  play: async () => { await ready(); await library('Components'); await type('Find in components', 'zzz'); },
};

/** In Use a palette explains why it cannot add, and offers Edit. */
export const PalettesInUse: Story = {
  play: async () => { await ready(); await mode('Use'); await library('Controls'); },
};

/** Where a template is used, by page. */
export const TemplateUses: Story = {
  parameters: { studio: { document: templatesDocument } },
  play: async () => { await ready(); await library('Components'); await press(/^More for/, '[data-group=saved]'); await press('Show Uses'); },
};

/** Find Repeated Pieces: what could become a template, and its proposal. */
export const RepeatedPieces: Story = {
  parameters: { covers: ['inspector:repeat'], studio: { document: repeatedDocument } },
  play: async () => { await ready(); await library('Components'); await pressOn('[data-testid=find-repeats]'); await pressOn('[data-testid=repeats-list] button'); await see('[data-testid=repeat-proposal]'); },
};

/** The panel closed: the rail alone. */
export const Closed: Story = {
  play: async () => { await ready(); await library('Tabs'); await press('Tabs', '.w2-lib-rail'); },
};
