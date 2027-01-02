import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { contextMenu, library, press, pressOn, project, ready, row, rowMenu, see, select } from '../support/steps';
import { flowsDocument, levelsDocument, placedDocument, templatesDocument } from '../support/documents';

/** Everything the properties surface can show. */
const meta = { title: 'Studio/Inspector', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A tile’s properties. */
export const Component: Story = {
  parameters: { covers: ['inspector:node'] },
  play: async () => { await ready(); await select('node:hc-home-guest-0'); },
};

/** A grid’s properties: columns, spacing and groups. */
export const Container: Story = {
  parameters: { studio: { document: () => placedDocument('tile-grid') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Page settings: title, header buttons, layout and links. */
export const Page: Story = {
  parameters: { covers: ['inspector:page'] },
  play: async () => { await ready(); await library('Pages'); await rowMenu('Demo Room 1 Lights', 'Page Settings'); await see('[aria-label=Properties]'); },
};

/** Sheet settings: height, width, appearance and reveal. */
export const Sheet: Story = {
  parameters: { covers: ['inspector:modal'], studio: { document: levelsDocument } },
  play: async () => { await ready(); await library('Sheets'); await rowMenu('Demo Sheet', 'Sheet Settings'); await see('[aria-label=Properties]'); },
};

/** A page inside a sheet. */
export const Level: Story = {
  parameters: { covers: ['inspector:level'], studio: { document: levelsDocument } },
  play: async () => { await ready(); await library('Sheets'); await row('Demo Sheet'); await row('Demo Level A'); await press('Level Settings'); await see('[aria-label=Properties]'); },
};

/** One area of a tab container. */
export const TabArea: Story = {
  parameters: { covers: ['inspector:area'] },
  play: async () => { await ready(); await library('Sheets'); await row('Advanced Controls'); await row('Thermostat sections'); await row('Rooms'); await press('Area Settings'); await see('[aria-label=Properties]'); },
};

/** The tab bar. */
export const Tabs: Story = {
  parameters: { covers: ['inspector:tabs'] },
  play: async () => { await ready(); await project('Tabs'); },
};

/** Header buttons, and what the app shows everywhere. */
export const HeaderButtons: Story = {
  parameters: { covers: ['inspector:header'] },
  play: async () => { await ready(); await project('Tabs and Header Buttons'); },
};

/** The wallpaper. */
export const Wallpaper: Story = {
  parameters: { covers: ['inspector:wallpaper'] },
  play: async () => { await ready(); await project('Wallpaper'); },
};

/** Saved and built-in state styles. */
export const StateStyles: Story = {
  parameters: { covers: ['inspector:styles'] },
  play: async () => { await ready(); await project('State Styles'); },
};

/** A template’s editor. */
export const Template: Story = {
  parameters: { covers: ['inspector:template'], studio: { document: templatesDocument } },
  play: async () => { await ready(); await library('Components'); await pressOn('[data-testid=saved-row] .w2-tpl-row'); await see('[aria-label=Properties]'); },
};

/** One place that uses a template: its own settings first. */
export const PlaceOfATemplate: Story = {
  parameters: { studio: { document: templatesDocument } },
  play: async () => { await ready(); await select('node:demo-place-a'); },
};

/** A logic template: settings, body and uses. */
export const LogicTemplate: Story = {
  parameters: { covers: ['inspector:logic'], studio: { document: flowsDocument } },
  play: async () => { await ready(); await library('Flows'); await press(/^Templates, /, '[data-testid=flows-panel]'); await press(/^Count or All, logic template/); await see('[data-testid=logic-editor]'); },
};

/** A data flow: request, steps and output, with a run bar. */
export const DataFlow: Story = {
  parameters: { covers: ['inspector:flow'], studio: { document: flowsDocument } },
  play: async () => { await ready(); await library('Flows'); await press(/^Flows, /, '[data-testid=flows-panel]'); await press(/^Hourly Forecast, data flow/); await see('[data-testid=flow-editor]'); },
};

/** Any other data source: an entity, an app topic or a model. */
export const DataSource: Story = {
  parameters: { covers: ['inspector:source'] },
  play: async () => { await ready(); await library('Data'); await press(/^Models, /, '[data-testid=data-panel]'); await press(/, source, /, '[data-testid=data-panel]'); await see('[aria-label=Properties]'); },
};

/** Right-click in the simulator: the element’s own menu. */
export const ContextMenu: Story = {
  play: async () => { await ready(); await contextMenu('node:hc-home-guest-0'); },
};
