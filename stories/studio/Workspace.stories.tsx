import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { ready, press, see, device, mode } from '../support/steps';
import { garageHouse, problemDocument } from '../support/documents';

/** The whole Studio at rest, at each size, and what it says when there is no draft to show. */
const meta = { title: 'Studio/Workspace', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Rail, docked library, simulator and the top bar. */
export const Desktop: Story = {
  play: async () => { await ready(); },
};

/** The library is a flyout over the rail, closed until asked for. */
export const Tablet: Story = {
  globals: { viewport: { value: 'tablet' } },
  play: async () => { await ready(); },
};

/** No rail: a top bar, the simulator and a bottom bar. */
export const Phone: Story = {
  globals: { viewport: { value: 'phone' } },
  play: async () => { await ready(); },
};

/** The dark chrome. The simulated app keeps its own look. */
export const Dark: Story = {
  parameters: { studio: { appearance: 'dark' } },
  play: async () => { await ready(); },
};

/** Use turns the simulator into the app: taps run, and nothing is selected. */
export const UseMode: Story = {
  play: async () => { await ready(); await mode('Use'); },
};

/** The Window menu: the devices the simulator can be. */
export const DevicePicker: Story = {
  play: async () => { await ready(); await press('Window'); },
};

/** The simulator as an iPad. */
export const OnIPad: Story = {
  name: 'On iPad',
  play: async () => { await ready(); await device('iPad'); },
};

/** The simulator as an iPhone Duo, with its fold and turn controls in the rail. */
export const OnIPhoneDuo: Story = {
  name: 'On iPhone Duo',
  play: async () => { await ready(); await device('iPhone Duo'); },
};

/** The simulator rail: how long a simulated device takes to answer. */
export const DeviceDelay: Story = {
  play: async () => { await ready(); await press('Device Delay', '[data-testid=simulator-rail]'); await see('[data-testid=simulator-rail] [data-delay="300"]'); },
};

/** A problem names itself in the status tag, and Checks lists it. */
export const WithAProblem: Story = {
  parameters: { studio: { document: problemDocument, house: garageHouse } },
  play: async () => { await ready(); await press(/Problem/, '.w2-canvas'); },
};

/** Before the draft arrives. */
export const Loading: Story = {
  parameters: { studio: { draft: 'loading' } },
  play: async () => { await see('.w2-state'); },
};

/** The server does not know who is asking. */
export const NotSignedIn: Story = {
  parameters: { studio: { draft: 'unauthorized' } },
  play: async () => { await see('.w2-state h2', 'Not signed in.'); },
};

/** The draft could not be read; Try Again asks once more. */
export const DraftFailed: Story = {
  parameters: { studio: { draft: 'failed' } },
  play: async () => { await see('.w2-state h2', 'Couldn’t load the draft.'); },
};

/** No Home Assistant: entities have no state and Publish History is empty. */
export const WithoutHomeAssistant: Story = {
  parameters: { studio: { homeAssistant: 'offline' } },
  play: async () => { await ready(); },
};
