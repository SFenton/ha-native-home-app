import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { contextMenu, dialog, library, press, ready, rowMenu, see } from '../support/steps';
import { levelsDocument, templatesDocument } from '../support/documents';

/** The dialogs that add, rename, move and remove surfaces and templates. */
const meta = { title: 'Studio/Creating and deleting', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A page and the tile that opens it, in one step. */
export const NewPage: Story = {
  parameters: { covers: ['create:page'] },
  play: async () => { await ready(); await library('Pages'); await press('Page', '[data-testid=library-panel] footer'); await dialog('New Page'); },
};

/** A sheet, fitted or full height. */
export const NewSheet: Story = {
  parameters: { covers: ['create:sheet'] },
  play: async () => { await ready(); await library('Sheets'); await press('Sheet', '[data-testid=library-panel] footer'); await dialog('New Sheet'); },
};

/** A sheet that covers the screen. */
export const NewModal: Story = {
  play: async () => { await ready(); await library('Modals'); await press('Modal', '[data-testid=library-panel] footer'); await dialog('New Modal'); },
};

/** A tab for a new or an existing page. */
export const NewTab: Story = {
  parameters: { covers: ['create:tab'] },
  play: async () => { await ready(); await library('Tabs'); await press('Tab', '[data-testid=library-panel] footer'); await dialog('New Tab'); },
};

/** A page inside the sheet on show. */
export const NewLevel: Story = {
  parameters: { covers: ['create:level'], studio: { document: levelsDocument } },
  play: async () => { await ready(); await library('Sheets'); await press(/^Demo Sheet/, '[data-testid=library-panel]'); await press('Level', '[data-testid=library-panel] footer'); await dialog('New Level'); },
};

/** Rename a page or sheet. */
export const RenameSurface: Story = {
  parameters: { covers: ['create:rename'] },
  play: async () => { await ready(); await library('Pages'); await press(/^More for/, '[data-testid=library-panel]'); await press('Rename', '.w2-menu'); await dialog('Rename'); },
};

/** Delete says what goes with it. */
export const DeleteSurface: Story = {
  parameters: { covers: ['create:delete'] },
  play: async () => { await ready(); await library('Pages'); await press(/^More for/, '[data-testid=library-panel]'); await press(/^Delete/, '.w2-menu'); await dialog(/^Delete/); },
};

/** The document’s first level: what it changes, asked once. */
export const MoveToSheets: Story = {
  parameters: { covers: ['create:first-level'] },
  play: async () => { await ready(); await library('Pages'); await rowMenu('Demo Room 1 Climate', 'Move to Sheets'); await see('[role=dialog], [role=alertdialog]'); },
};

/** Rename a level. */
export const RenameLevel: Story = {
  parameters: { covers: ['create:rename-level'], studio: { document: levelsDocument } },
  play: async () => { await ready(); await library('Sheets'); await press(/^Demo Sheet/, '[data-testid=library-panel]'); await press('More for Demo Level A'); await press('Rename', '.w2-menu'); await dialog('Rename'); },
};

/** Delete a level. */
export const DeleteLevel: Story = {
  parameters: { covers: ['create:delete-level'], studio: { document: levelsDocument } },
  play: async () => { await ready(); await library('Sheets'); await press(/^Demo Sheet/, '[data-testid=library-panel]'); await press('More for Demo Level A'); await press(/^Delete/, '.w2-menu'); await dialog(/^Delete/); },
};

/** Turn a component into a template other places can use. */
export const SaveAsTemplate: Story = {
  play: async () => { await ready(); await contextMenu('node:hc-home-guest-0'); await press('Save as Template…'); await dialog('Save as Template'); },
};

/** Deleting a used template leaves each place its own copy. */
export const DeleteTemplate: Story = {
  parameters: { studio: { document: templatesDocument } },
  play: async () => { await ready(); await library('Components'); await press(/^More for/, '[data-group=saved]'); await press('Delete', '.w2-menu'); await dialog(/^Delete/); },
};
