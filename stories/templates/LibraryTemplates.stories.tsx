import type { Meta, StoryObj } from '@storybook/react-vite';
import { Studio } from '../support/Studio';
import { mode, press, ready, see, select } from '../support/steps';
import { placedDocument, templateHouse, templatesDocument } from '../support/documents';

/** The templates the Studio ships, and one a person saved. */
const meta = { title: 'Templates/Library templates', component: Studio } satisfies Meta<typeof Studio>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Power and a brightness swipe. */
export const LightTile: Story = {
  parameters: { covers: ['catalog:tpl-light-tile'], studio: { document: () => placedDocument('tpl-light-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Power and no swipe. */
export const PowerLightTile: Story = {
  parameters: { covers: ['catalog:tpl-power-tile'], studio: { document: () => placedDocument('tpl-power-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Brightness, color, temperature and effects for a light. */
export const LightDetail: Story = {
  parameters: { covers: ['catalog:tpl-light-detail'], studio: { document: () => placedDocument('tpl-light-detail'), house: () => templateHouse('tpl-light-detail') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A lock and its state-specific actions. */
export const LockTile: Story = {
  parameters: { covers: ['catalog:tpl-lock-tile'], studio: { document: () => placedDocument('tpl-lock-tile'), house: () => templateHouse('tpl-lock-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** An opening with guarded actions. */
export const DoorTile: Story = {
  parameters: { covers: ['catalog:tpl-door-tile'], studio: { document: () => placedDocument('tpl-door-tile'), house: () => templateHouse('tpl-door-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A cover with position controls. */
export const CoverTile: Story = {
  parameters: { covers: ['catalog:tpl-cover-tile'], studio: { document: () => placedDocument('tpl-cover-tile'), house: () => templateHouse('tpl-cover-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** A camera tile with its companion viewer. */
export const CameraTile: Story = {
  parameters: { covers: ['catalog:camera-tile'], studio: { document: () => placedDocument('camera-tile'), house: () => templateHouse('camera-tile') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** The editable generic camera viewer. */
export const CameraViewer: Story = {
  parameters: { covers: ['catalog:camera-viewer'], studio: { document: () => placedDocument('camera-viewer'), house: () => templateHouse('camera-viewer') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** The editable overview of a room. */
export const RoomOverview: Story = {
  parameters: { covers: ['catalog:tpl-room-overview'], studio: { document: () => placedDocument('tpl-room-overview'), house: () => templateHouse('tpl-room-overview') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Current conditions and the next hours. */
export const WeatherSummary: Story = {
  parameters: { covers: ['catalog:tpl-weather-summary'], studio: { document: () => placedDocument('tpl-weather-summary'), house: () => templateHouse('tpl-weather-summary') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** The forecast sheet opened from its navigation tile. */
export const WeatherForecast: Story = {
  parameters: { covers: ['catalog:tpl-weather-forecast'], studio: { document: () => placedDocument('tpl-weather-forecast'), house: () => templateHouse('tpl-weather-forecast') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Now playing, transport, volume and source. */
export const MediaPlayerCard: Story = {
  parameters: { covers: ['catalog:tpl-media-player-card'], studio: { document: () => placedDocument('tpl-media-player-card'), house: () => templateHouse('tpl-media-player-card') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Generic remote controls and optional text input. */
export const RemoteDpad: Story = {
  parameters: { covers: ['catalog:tpl-remote-dpad'], studio: { document: () => placedDocument('tpl-remote-dpad'), house: () => templateHouse('tpl-remote-dpad') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** Generic robot controls and its companion sheet. */
export const RobotCard: Story = {
  parameters: { covers: ['catalog:robot-card'], studio: { document: () => placedDocument('robot-card'), house: () => templateHouse('robot-card') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** The generic robot sheet and its removable picture. */
export const RobotSheet: Story = {
  parameters: { covers: ['catalog:robot-sheet'], studio: { document: () => placedDocument('robot-sheet'), house: () => templateHouse('robot-sheet') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** An editable checklist with generic item actions. */
export const TodoList: Story = {
  parameters: { covers: ['catalog:tpl-todo-list'], studio: { document: () => placedDocument('tpl-todo-list'), house: () => templateHouse('tpl-todo-list') } },
  play: async () => { await ready(); await select('node:placed'); },
};

/** The Light Tile as a person uses it. */
export const LightTileInUse: Story = {
  parameters: { studio: { document: () => placedDocument('tpl-light-tile') } },
  play: async () => { await ready(); await mode('Use'); },
};

/** A template saved from this project, in two places. */
export const SavedTemplate: Story = {
  parameters: { studio: { document: templatesDocument } },
  play: async () => { await ready(); await select('node:demo-place-a'); },
};

/** The Ready-Made security card: a state over four buttons, all ordinary parts. */
export const SecuritySystem: Story = {
  parameters: { covers: ['catalog:tpl-security-system'], studio: { document: () => placedDocument('tpl-security-system') } },
  play: async () => { await ready(); await select('node:placed'); },
};

const armAway = async () => { await ready(); await mode('Use'); await press(/^Away/, '[data-preview-root]'); await see('[data-preview-root] .sh-text-title2', 'Armed Away'); };
/** Arming it: the card changes at the tap. */
export const SecuritySystemArmed: Story = {
  parameters: { studio: { document: () => placedDocument('tpl-security-system') } },
  play: armAway,
};

/** Disarming asks first. */
export const SecuritySystemDisarm: Story = {
  parameters: { studio: { document: () => placedDocument('tpl-security-system') } },
  play: async () => { await armAway(); await press(/^Disarm/, '[data-preview-root]'); await see('[data-testid=sim-alert]'); },
};
