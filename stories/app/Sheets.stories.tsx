import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { device, mode, ready, see, tap } from '../support/steps';
import { homeDocument, levelsDocument, startingAt } from '../support/documents';

/** The sheets, flyouts and modals of the simulated app. A browser preview, not iOS. */
const meta = { title: 'App/Sheets and flyouts', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Lights as a person reaches it: tap it on Home. */
export const Lights: Story = {
  parameters: { covers: ['sheet:hc-overview-lights'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-chip-0'); await see('.sh-sheet'); },
};

/** Security as a person reaches it: tap it on Home. */
export const Security: Story = {
  parameters: { covers: ['sheet:modal-security-system'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-chip-1'); await see('.sh-sheet'); },
};

/** Climate as a person reaches it: tap it on Home. */
export const Climate: Story = {
  parameters: { covers: ['sheet:hc-overview-climate'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-chip-2'); await see('.sh-sheet'); },
};

/** Occupancy as a person reaches it: tap it on Home. */
export const Occupancy: Story = {
  parameters: { covers: ['sheet:hc-overview-occupancy'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-chip-3'); await see('.sh-sheet'); },
};

/** Contact sensors as a person reaches it: tap it on Home. */
export const ContactSensors: Story = {
  parameters: { covers: ['sheet:hc-overview-contacts'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-chip-4'); await see('.sh-sheet'); },
};

/** Energy as a person reaches it: tap it on Home. */
export const Energy: Story = {
  parameters: { covers: ['sheet:hc-overview-energy'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-chip-5'); await see('.sh-sheet'); },
};

/** Weather as a person reaches it: tap it on Home. */
export const Weather: Story = {
  parameters: { covers: ['sheet:hc-weather-sheet'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-weather-summary'); await see('.sh-sheet'); },
};

/** Camera as a person reaches it: tap it on Home. */
export const Camera: Story = {
  parameters: { covers: ['sheet:hc-camera-0-modal'] },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-camera-0-tile'); await see('.sh-sheet'); },
};

/** A sheet with its own tabs, opened from the Climate page. */
export const AdvancedControls: Story = {
  parameters: { covers: ['sheet:hc-climate-sheet'], studio: { document: () => startingAt(homeDocument(), 'page-climate') } },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-open-rooms'); await see('.sh-sheet'); },
};

/** A sheet as tall as what it holds. */
export const Fitted: Story = {
  parameters: { studio: { document: () => levelsDocument({ height: { type: 'fitted', follows: 'root', firstOpen: 'canonical@1' } }) } },
  play: async () => { await ready(); await mode('Use'); await tap('node:demo_open_sheet'); await see('.sh-sheet'); },
};

/** A sheet at form width on an iPad. */
export const FormWidth: Story = {
  parameters: { studio: { document: () => levelsDocument({ width: 'form' }) } },
  play: async () => { await ready(); await device('iPad'); await mode('Use'); await tap('node:demo_open_sheet'); await see('.sh-sheet'); },
};

/** A modal that covers the whole screen. */
export const FullScreen: Story = {
  parameters: { studio: { document: () => levelsDocument({ fullScreen: true }) } },
  play: async () => { await ready(); await mode('Use'); await tap('node:demo_open_sheet'); await see('.sh-sheet'); },
};

/** A sheet that follows the system’s light or dark. */
export const Light: Story = {
  parameters: { studio: { document: () => levelsDocument({ appearance: 'system' }) } },
  play: async () => { await ready(); await mode('Use'); await tap('node:demo_open_sheet'); await see('.sh-sheet'); },
};

/** A page-width flyout on an iPad. */
export const OnIPad: Story = {
  name: 'On iPad',
  play: async () => { await ready(); await device('iPad'); await mode('Use'); await tap('node:hc-chip-0'); await see('.sh-sheet'); },
};

/** A flyout on the iPhone Duo. */
export const OnIPhoneDuo: Story = {
  name: 'On iPhone Duo',
  play: async () => { await ready(); await device('iPhone Duo'); await mode('Use'); await tap('node:hc-chip-0'); await see('.sh-sheet'); },
};
