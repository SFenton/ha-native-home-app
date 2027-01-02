import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { dialog, openAdd, press, pressOn, ready, see } from '../support/steps';
import { garageHouse, problemDocument } from '../support/documents';

/** From the draft to the app, and what can stand in the way. */
const meta = { title: 'Studio/Publishing', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Publish asks first and says which revision it replaces. */
export const Confirm: Story = {
  play: async () => { await ready(); await press('Publish', '.w2-topbar'); await dialog('Publish to the App?'); },
};

/** It worked: the toast, and the status tag with the revision. */
export const Published: Story = {
  play: async () => { await ready(); await press('Publish', '.w2-topbar'); await dialog('Publish to the App?'); await press('Publish', '[role=dialog]'); await see('[data-testid=status-tag]', 'Published · 13'); },
};

/** While Home Assistant has not answered. */
export const InProgress: Story = {
  parameters: { studio: { publish: 'pending' } },
  play: async () => { await ready(); await press('Publish', '.w2-topbar'); await dialog('Publish to the App?'); await press('Publish', '[role=dialog]'); await see('[data-phase=publishing]'); },
};

/** Home Assistant refused: the reason and Try Again. */
export const Failed: Story = {
  parameters: { studio: { publish: 'failed' } },
  play: async () => { await ready(); await press('Publish', '.w2-topbar'); await dialog('Publish to the App?'); await press('Publish', '[role=dialog]'); await dialog('Publishing Failed'); },
};

/** A draft with a problem cannot be published: Publish is off, and Checks says what to fix. */
export const BlockedByAProblem: Story = {
  parameters: { studio: { document: problemDocument, house: garageHouse } },
  play: async () => { await ready(); await see('.w2-topbar button:disabled', 'Publish'); await press(/Problem/, '.w2-canvas'); },
};

/** The draft changed somewhere else: keep mine, use theirs, or decide later. */
export const DraftConflict: Story = {
  parameters: { studio: { save: 'conflict' } },
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=text]'); await dialog('This Draft Changed Somewhere Else'); },
};

/** The draft could not be saved: Not Saved in the tag, the reason in Checks. */
export const SaveFailed: Story = {
  parameters: { studio: { save: 'failed' } },
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=text]'); await see('[data-testid=status-tag]', 'Not Saved'); },
};

/** Opening the Studio with unpublished edits asks where to start. */
export const UnpublishedEditsOnOpen: Story = {
  parameters: { studio: { opens: 'ask' } },
  play: async () => { await ready(); await dialog('Start from Published?'); },
};
