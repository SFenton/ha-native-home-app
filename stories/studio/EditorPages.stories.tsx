import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { press, pressOn, project, ready, see, select } from '../support/steps';
import { askDocument, mapDocument, placedDocument } from '../support/documents';

/** The pages a row of the inspector pushes. They slide in over the properties and Back returns. */
const meta = { title: 'Studio/Editor pages', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** When tapped: what a tile does. */
export const Action: Story = {
  play: async () => { await ready(); await select('node:hc-home-guest-0'); await press(/^When tapped/, '[aria-label=Properties]'); await see('[data-testid=action-editor]'); },
};

/** Ask First: the question before the action, drawn in the simulator while a field has focus. */
export const AskFirst: Story = {
  parameters: { studio: { document: askDocument } },
  play: async () => { await ready(); await select('node:hc-home-guest-0'); await press(/^When tapped/, '[aria-label=Properties]'); await pressOn('[data-disclosure=ask-first]'); await pressOn('[data-testid=ask-first] input[aria-label=Title]'); await see('[data-testid=sim-alert]'); },
};

/** Only show when: the conditions that show a tile. */
export const OnlyShowWhen: Story = {
  play: async () => { await ready(); await select('node:hc-home-guest-0'); await press(/Only show when/, '[aria-label=Properties]'); },
};

/** Swipe to Adjust: the range, the ticks, the call and how often it sends. */
export const SwipeToAdjust: Story = {
  parameters: { studio: { document: () => placedDocument('state-tile') } },
  play: async () => { await ready(); await select('node:placed'); await pressOn('[data-testid=swipe-row]'); await see('[data-testid=swipe-page]'); },
};

/** Group by State: which states share a heading. */
export const GroupByState: Story = {
  parameters: { studio: { document: () => placedDocument('tile-grid') } },
  play: async () => { await ready(); await select('node:placed'); await pressOn('[data-testid=groups-row]'); await see('[data-testid=groups-page]'); },
};

/** One built-in state style: a rule for each state. */
export const BuiltInStateStyle: Story = {
  play: async () => { await ready(); await project('State Styles'); await press(/^Garage door/, '[aria-label=Properties]'); },
};

/** A new state style from the states an entity has. */
export const NewStyleFromEntity: Story = {
  play: async () => { await ready(); await project('State Styles'); await press('New Style From an Entity…', '[aria-label=Properties]'); },
};

/** A map’s corner button. */
export const MapButton: Story = {
  parameters: { studio: { document: mapDocument } },
  play: async () => { await ready(); await select('node:demo-map'); await pressOn('[data-control=light]'); await see('[data-testid=map-button-page]'); },
};
