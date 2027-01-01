import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { openAdd, press, pressOn, ready, see, type } from '../support/steps';
import { devicesDocument, templatesDocument } from '../support/documents';

/** The picker behind A, Add Here and the phone’s Add button. */
const meta = { title: 'Studio/Add picker', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What can be added here. */
export const Tiles: Story = {
  play: async () => { await ready(); await openAdd(); },
};

/** Pick an entity and get the tile that fits it. */
export const Entities: Story = {
  play: async () => { await ready(); await openAdd(); await press('Entities', '[data-testid=add-picker]'); },
};

/** A tile is not one thing, so the picker asks. */
export const WhatShouldThisTileDo: Story = {
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=tile]'); },
};

/** A status overview asks which Home Status model it shows. */
export const ChooseAStatusSource: Story = {
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=tile]'); await pressOn('[data-type=overview-state-tile]'); },
};

/** A camera preview asks which viewer it opens. */
export const ChooseACamera: Story = {
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=tile]'); await pressOn('[data-type=camera-preview-tile]'); },
};

/** An app launch tile asks for a remote and one of its apps. */
export const ChooseAnApp: Story = {
  parameters: { studio: { document: devicesDocument } },
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=tile]'); await pressOn('[data-type=app-launch-tile]'); },
};

/** A video asks for a camera stream. */
export const ChooseAVideo: Story = {
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=video]'); },
};

/** An inline alert asks whose warning it shows. */
export const ChooseAnAlertSource: Story = {
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=inline-alert]'); },
};

/** Choosing a type adds it, selects it and opens its properties. */
export const AddAText: Story = {
  play: async () => { await ready(); await openAdd(); await pressOn('[data-testid=add-picker] [data-type=text]'); await see('[aria-label=Properties] h2', 'New text'); },
};

/** On a phone the picker also holds the templates. */
export const Templates: Story = {
  globals: { viewport: { value: 'phone' } },
  parameters: { studio: { document: templatesDocument } },
  play: async () => { await ready(); await pressOn('.w2-bottom-add'); await press('Templates', '[data-testid=add-picker]'); },
};
