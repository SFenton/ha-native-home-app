import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { mode, press, pressOn, ready, see, select, waitUntilGone } from '../support/steps';
import { startingAt } from '../support/documents';
import { formflowStory, formflowStorySamples } from '../../src/preview2/fixtures/formflow-story';
import { keepFlowSample } from '../../src/workspace2/flow-form/sampleVariants';

/** A form with steps, from the camera to the last page. The camera is simulated and the answers are samples; no service runs. */
const meta = { title: 'App/Form flow', component: Studio, parameters: { studio: { document: () => startingAt(formflowStory().document, 'page-echo') } } } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

const PRIMARY = '[data-testid="formflow.primary"]:enabled';
async function start(): Promise<void> {
  for (const [operation, variants] of Object.entries(formflowStorySamples)) keepFlowSample('scan-item', operation, variants.slice(0, 1));
  await ready(); await mode('Use'); await see('[data-testid="formCamera.simulate"]');
}
const settled = () => waitUntilGone('[data-testid="formflow.busy"]');
async function scan(): Promise<void> { await start(); await pressOn('[data-testid="formCamera.simulate"]:enabled'); await see('input[aria-label="Product Name"]'); await settled(); }
async function photo(): Promise<void> { await scan(); await pressOn(PRIMARY); await see('.sh-flow-camera'); }

/** The camera field, looking for a value. Type one and press Simulate. */
export const Scan: Story = { play: start };

/** What the scan found. */
export const Found: Story = { play: scan };

/** The same camera field taking a photo. */
export const TakeAPhoto: Story = { play: photo };

/** In Edit: the form’s own settings. */
export const Settings: Story = {
  play: async () => { await ready(); await select('node:scan-item'); },
};

/** The flow’s steps, draft and operations. */
export const StepsAndOperations: Story = {
  play: async () => { await ready(); await select('node:scan-item'); await openFlow(); },
};

/** The camera field’s page: what it takes, the formats and what runs with the value. */
export const CameraField: Story = {
  play: async () => {
    await ready(); await select('node:scan-item'); await openFlow();
    for (const name of [/^Step 1, barcode/, /^1camera/, /^1Live barcode/]) await pressStep(name);
    await see('[aria-label=Properties] [aria-label=Takes]');
  },
};
async function pressStep(name: RegExp): Promise<void> { (await see('[aria-label=Properties] .w2-data-step-button', name)).click(); }
async function openFlow(): Promise<void> {
  await press('Advanced', '[aria-label=Properties]');
  (await see('[aria-label=Properties] button', /steps · \d+ operations/)).click();
  await see('[data-testid=form-flow-pages]');
}
