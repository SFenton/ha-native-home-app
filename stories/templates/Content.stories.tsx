import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { ready, select } from '../support/steps';
import { awayHouse, placedDocument } from '../support/documents';

/** Text, readouts and drawings. */
const meta = { title: 'Templates/Content', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A label and a value. */
export const Row: Story = {
  name: 'Row',
  parameters: { covers: ['catalog:row'], studio: { document: () => placedDocument('row') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Words, with live values in them. */
export const Text: Story = {
  name: 'Text',
  parameters: { covers: ['catalog:text'], studio: { document: () => placedDocument('text') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** One value with a tone. */
export const Readout: Story = {
  name: 'Readout',
  parameters: { covers: ['catalog:readout'], studio: { document: () => placedDocument('readout') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A pill in a status rail. */
export const StatusPill: Story = {
  name: 'Status pill',
  parameters: { covers: ['catalog:status-pill'], studio: { document: () => placedDocument('status-pill') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A warning in the page. */
export const InlineAlert: Story = {
  name: 'Inline alert',
  parameters: { covers: ['catalog:inline-alert'], studio: { document: () => placedDocument('inline-alert'), house: awayHouse } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A camera stream. */
export const Video: Story = {
  name: 'Video',
  parameters: { covers: ['catalog:video'], studio: { document: () => placedDocument('video') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A generic picture surface. */
export const Map: Story = {
  name: 'Picture surface',
  parameters: { covers: ['catalog:map'], studio: { document: () => placedDocument('map') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** An SF Symbol. */
export const Symbol: Story = {
  name: 'Symbol',
  parameters: { covers: ['catalog:symbol'], studio: { document: () => placedDocument('symbol') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A capsule, circle or rectangle. */
export const Shape: Story = {
  name: 'Shape',
  parameters: { covers: ['catalog:shape'], studio: { document: () => placedDocument('shape') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Bars or a line. */
export const Chart: Story = {
  name: 'Chart',
  parameters: { covers: ['catalog:chart'], studio: { document: () => placedDocument('chart') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A rail with a marker. */
export const LinearGauge: Story = {
  name: 'Gauge',
  parameters: { covers: ['catalog:linear-gauge'], studio: { document: () => placedDocument('linear-gauge') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A ring of ticks. */
export const Dial: Story = {
  name: 'Dial',
  parameters: { covers: ['catalog:dial'], studio: { document: () => placedDocument('dial') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A dial a person drags. */
export const DialControl: Story = {
  name: 'Dial control',
  parameters: { covers: ['catalog:dial-control'], studio: { document: () => placedDocument('dial-control') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** An arc with a marker. */
export const ArcTrack: Story = {
  name: 'Arc',
  parameters: { covers: ['catalog:arc-track'], studio: { document: () => placedDocument('arc-track') } },
  play: async () => { await ready(); await select('node:placed'); },
};
