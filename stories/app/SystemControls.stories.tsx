import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { mode, press, ready, see, tap } from '../support/steps';
import { deviceHouse } from '../../src/preview2/fixtures/device-house';
import { askDocument, devicesDocument, mapDocument, startingAt, swipeDocument } from '../support/documents';

/** The controls of the simulated app, live in Use. Nothing here reaches a device. */
const meta = { title: 'App/System controls', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Switches, sliders, choices, dates, text fields and sign-out rows. */
export const Settings: Story = {
  parameters: { covers: ['controls:page-settings'], studio: { document: () => startingAt(devicesDocument(), 'page-settings'), house: deviceHouse } },
  play: async () => { await ready(); await mode('Use'); },
};

/** Dials, modes, switches and room thermostats. */
export const Climate: Story = {
  parameters: { covers: ['controls:page-climate'], studio: { document: () => startingAt(devicesDocument(), 'page-climate'), house: deviceHouse } },
  play: async () => { await ready(); await mode('Use'); },
};

/** Color and brightness controls. */
export const Lights: Story = {
  parameters: { covers: ['controls:page-lights'], studio: { document: () => startingAt(devicesDocument(), 'page-lights'), house: deviceHouse } },
  play: async () => { await ready(); await mode('Use'); },
};

/** Map, rooms, commands and consumables. */
export const Vacuum: Story = {
  parameters: { covers: ['controls:page-vacuum'], studio: { document: () => startingAt(devicesDocument(), 'page-vacuum'), house: deviceHouse } },
  play: async () => { await ready(); await mode('Use'); },
};

/** Zones, durations and schedules. */
export const Sprinklers: Story = {
  parameters: { covers: ['controls:page-sprinklers'], studio: { document: () => startingAt(devicesDocument(), 'page-sprinklers'), house: deviceHouse } },
  play: async () => { await ready(); await mode('Use'); },
};

/** Pad, volume, playback, keyboard and apps. */
export const Remote: Story = {
  parameters: { covers: ['controls:page-remote'], studio: { document: () => startingAt(devicesDocument(), 'page-remote'), house: deviceHouse } },
  play: async () => { await ready(); await mode('Use'); },
};

/** The system alert a guarded action raises. */
export const ConfirmationAlert: Story = {
  parameters: { studio: { document: askDocument } },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-home-guest-0'); await see('[data-testid=sim-alert]'); },
};

/** Tiles that follow a finger: one sends as it moves, one when it lifts. */
export const SwipeToAdjust: Story = {
  parameters: { studio: { document: swipeDocument } },
  play: async () => { await ready(); await mode('Use'); },
};

/** Corner buttons over a map. */
export const MapButtons: Story = {
  parameters: { studio: { document: mapDocument } },
  play: async () => { await ready(); await mode('Use'); },
};

/** Buttons that do not fit go into More. */
export const MapMoreMenu: Story = {
  parameters: { studio: { document: () => mapDocument('more') } },
  play: async () => { await ready(); await mode('Use'); await press('More Map Controls', '.sh-screen'); },
};

/** The system tab bar. */
export const TabBar: Story = {
  play: async () => { await ready(); await see('.sh-tab'); },
};

/** A tap in Use is a note in the Studio, never a call to a device. */
export const SimulatedCall: Story = {
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-home-guest-0'); await see('.w2-pill-note'); },
};
