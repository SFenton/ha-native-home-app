import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { appButton, device, mode, press, ready, see, sheetTitled, tap, waitUntilGone } from '../support/steps';
import { demoDocument } from '../../src/preview2/fixtures/gcprev-story';
import { homeDocument, levelsDocument, startingAt } from '../support/documents';

/** How a person moves through the simulated app. Each story plays the whole path; step through it in the Interactions panel. */
const meta = { title: 'App/Navigation flows', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Home, a flyout, then a level inside it. Back and Close share the header. */
export const FlyoutToALevel: Story = {
  parameters: { studio: { document: levelsDocument } },
  play: async () => { await ready(); await mode('Use'); await tap('node:demo_open_sheet'); await sheetTitled('Demo Sheet'); await tap('node:demo_sheet_to_a'); await sheetTitled('Demo Level A'); },
};

/** Two levels deep and Back out to the flyout’s own page. */
export const TwoLevelsAndBack: Story = {
  parameters: { studio: { document: levelsDocument } },
  play: async () => { await ready(); await mode('Use'); await tap('node:demo_open_sheet'); await tap('node:demo_sheet_to_a'); await tap('node:demo_a_to_b'); await sheetTitled('Demo Level B'); await appButton('Back'); await sheetTitled('Demo Level A'); await appButton('Back'); await sheetTitled('Demo Sheet'); },
};

/** Close leaves the whole flyout, from any depth that offers it. */
export const CloseFromALevel: Story = {
  parameters: { studio: { document: levelsDocument } },
  play: async () => { await ready(); await mode('Use'); await tap('node:demo_open_sheet'); await tap('node:demo_sheet_to_a'); await sheetTitled('Demo Level A'); await appButton('Close'); await waitUntilGone('.sh-sheet'); },
};

/** The Lights flyout, a room, and Back. */
export const FlyoutRoomDetail: Story = {
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-chip-0'); await tap('node:hc-lights-demo-room-1-tile'); await sheetTitled('Demo Room 1 Lights'); await appButton('Back'); await sheetTitled('Lights'); },
};

/** Tabs inside a flyout swap its body in place. */
export const FlyoutTabs: Story = {
  parameters: { studio: { document: () => startingAt(homeDocument(), 'page-climate') } },
  play: async () => { await ready(); await mode('Use'); await tap('node:hc-open-rooms'); await see('.sh-sheet'); await press('Automation', '.sh-sheet'); },
};

/** A tile in a flyout that opens a page: the flyout closes first. */
export const FlyoutToAPage: Story = {
  parameters: { studio: { document: demoDocument } },
  play: async () => { await ready(); await mode('Use'); await tap('node:home_to_sheet'); await see('.sh-sheet'); await tap('node:sheet_to_demo_plain'); await waitUntilGone('.sh-sheet'); await see('.sh-page[data-page=demo_plain]'); },
};

/** A page over a page, and Back. */
export const PushAndBack: Story = {
  parameters: { studio: { document: demoDocument } },
  play: async () => { await ready(); await mode('Use'); await tap('node:home_to_demo_settings'); await see('.sh-page[data-page=demo_settings]'); await appButton('Back'); await waitUntilGone('.sh-page[data-page=demo_settings]'); },
};

/** The tab bar is a cut; each tab keeps its place. */
export const SwitchTabs: Story = {
  play: async () => { await ready(); await mode('Use'); await press('Climate', '.sh-screen'); await see('.sh-page[data-page=page-climate]'); },
};

/** On an iPad a page opens beside the one it came from. */
export const SideBySideOnIPad: Story = {
  name: 'Side by side on iPad',
  parameters: { studio: { document: demoDocument } },
  play: async () => { await ready(); await device('iPad'); await press('Rotate Right'); await mode('Use'); await tap('node:home_to_demo_settings'); await tap('node:demo_settings_to_demo_vacation'); await see('.sh-page[data-page=demo_vacation]'); },
};
