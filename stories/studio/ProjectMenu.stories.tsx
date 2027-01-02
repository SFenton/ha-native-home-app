import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { press, pressOn, project, ready, see } from '../support/steps';
import { flowsDocument } from '../support/documents';

/** The Project menu and every dialog it opens. */
const meta = { title: 'Studio/Project menu', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The Project menu. */
export const Menu: Story = {
  play: async () => { await ready(); await project(); },
};

/** Studio Appearance: follow, light or dark. */
export const Appearance: Story = {
  play: async () => { await ready(); await project(/^Studio Appearance/); },
};

/** The project’s name. */
export const Rename: Story = {
  parameters: { covers: ['dialog:rename'] },
  play: async () => { await ready(); await press('Project'); await pressOn('.w2-menu-name'); await see('[data-dialog=rename]'); },
};

/** Links the app answers. */
export const Links: Story = {
  parameters: { covers: ['dialog:links'] },
  play: async () => { await ready(); await project('Links'); await see('[data-dialog=links]'); },
};

/** Values a scene keeps. */
export const LocalState: Story = {
  parameters: { covers: ['dialog:local-state'] },
  play: async () => { await ready(); await project('Local State'); await see('[data-dialog=local-state]'); },
};

/** What the app shows while it starts. */
export const AppLaunch: Story = {
  parameters: { covers: ['dialog:launch'] },
  play: async () => { await ready(); await project('App Launch'); await see('[data-dialog=launch]'); },
};

/** What each Live Activity shows. */
export const LiveActivities: Story = {
  parameters: { covers: ['dialog:live'] },
  play: async () => { await ready(); await project('Live Activities'); await see('[data-dialog=live]'); },
};

/** Every published revision, with Roll Back. */
export const PublishHistory: Story = {
  parameters: { covers: ['dialog:history'] },
  play: async () => { await ready(); await project('Publish History'); await see('[data-dialog=history]'); },
};

/** Replace the draft from a file. */
export const Import: Story = {
  parameters: { covers: ['dialog:import'] },
  play: async () => { await ready(); await project('Import…'); await see('[data-dialog=import]'); },
};

/** The document as text. */
export const EditAsJson: Story = {
  name: 'Edit as JSON',
  parameters: { covers: ['dialog:json'] },
  play: async () => { await ready(); await project('Edit as JSON…'); await see('[data-dialog=json]'); },
};

/** What happened in this session. */
export const Activity: Story = {
  parameters: { covers: ['dialog:activity'] },
  play: async () => { await ready(); await project('Activity'); await see('[data-dialog=activity]'); },
};

/** Versions and the address the app reads. */
export const About: Story = {
  parameters: { covers: ['dialog:about'] },
  play: async () => { await ready(); await project('About'); await see('[data-dialog=about]'); },
};

/** The shortcuts and what the preview is. */
export const Help: Story = {
  parameters: { covers: ['dialog:help'] },
  play: async () => { await ready(); await project('Help'); await see('[data-dialog=help]'); },
};

/** Replace the draft with what the app serves now. */
export const StartFromPublished: Story = {
  parameters: { covers: ['dialog:start-published'] },
  play: async () => { await ready(); await project('Start from Published'); await see('[data-dialog=start-published]'); },
};

/** Bring back the draft that was replaced. */
export const RestorePreviousDraft: Story = {
  parameters: { covers: ['dialog:restore-draft'], studio: { backup: true } },
  play: async () => { await ready(); await project('Restore Previous Draft'); await see('[data-dialog=restore-draft]'); },
};

/** Flows, a pushed page on a phone and a panel elsewhere. */
export const FlowsOnAPhone: Story = {
  globals: { viewport: { value: 'phone' } },
  parameters: { covers: ['dialog:flows'], studio: { document: flowsDocument } },
  play: async () => { await ready(); await project('Flows'); await see('[data-dialog=flows]'); },
};

/** Data, a pushed page on a phone and a panel elsewhere. */
export const DataOnAPhone: Story = {
  globals: { viewport: { value: 'phone' } },
  parameters: { covers: ['dialog:data'] },
  play: async () => { await ready(); await project('Data'); await see('[data-dialog=data]'); },
};

/** HTTP connections and their requests. */
export const Connections: Story = {
  parameters: { covers: ['dialog:connections'] },
  play: async () => { await ready(); await project('Connections & Requests'); await see('[data-dialog=connections]'); },
};

/** Rolling back asks first. */
export const RollBack: Story = {
  play: async () => { await ready(); await project('Publish History'); await press('Roll Back to Revision 11'); },
};
