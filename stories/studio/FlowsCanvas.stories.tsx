import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { library, press, project, ready, see } from '../support/steps';
import { flowsDocument } from '../support/documents';

/** The full-screen canvas for logic: blocks, wires and simulation. */
const meta = { title: 'Studio/Flows canvas', component: Studio, parameters: { studio: { document: flowsDocument } } } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openCanvas(): Promise<void> {
  await ready(); await library('Flows'); await press(/^Templates, /, '[data-testid=flows-panel]'); await press(/^Count or All, logic template/);
  await press('Edit in Canvas'); await see('[aria-label="Flow canvas"]');
}

/** A logic template as a graph. */
export const Graph: Story = {
  play: async () => { await openCanvas(); },
};

/** The same logic as a list, for the keyboard and screen readers. */
export const Outline: Story = {
  play: async () => { await openCanvas(); await press('Outline'); },
};

/** The block palette, open on one group. */
export const AddBlock: Story = {
  play: async () => { await openCanvas(); await press(/^Math/, '[aria-label="Block palette"]'); },
};

/** Undo, fit, pan and keyboard help. */
export const MoreControls: Story = {
  play: async () => { await openCanvas(); await press('More canvas controls'); },
};

/** The canvas’s keys. */
export const KeyboardHelp: Story = {
  play: async () => { await openCanvas(); await press('More canvas controls'); await press('Keyboard help'); },
};

/** The canvas on a phone. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'phone' } },
  play: async () => { await ready(); await project('Flows'); await press(/^Count or All/); await press('Edit in Canvas'); await see('[aria-label="Flow canvas"]'); },
};
