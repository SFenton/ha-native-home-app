import type { Preview } from '@storybook/react-vite';
import '../src/styles.css';
import './preview.css';
import { startStudio, viewports, type StudioParameters } from '../stories/support/server';

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    viewport: { options: viewports },
    options: { storySort: { order: ['Start here', 'Studio', ['Workspace', 'Library panels', 'Library flyout', 'Add picker', 'Inspector', 'Editor pages', 'Project menu', 'Creating and deleting', 'Publishing', 'Flows canvas', 'Phone sheets'], 'App', ['Sheets and flyouts', 'Navigation flows', 'System controls', 'Schedule', 'Form flow'], 'Templates', ['Layout', 'Tiles', 'Content', 'Controls', 'Library templates', 'Dial starts']] } },
  },
  initialGlobals: { viewport: { value: 'desktop', isRotated: false } },
  // Every story starts from an empty browser and its own in-memory server, and leaves none of either behind.
  beforeEach: ({ parameters, globals }) => startStudio(parameters.studio as StudioParameters | undefined, (globals.viewport as { value?: string } | undefined)?.value),
};
export default preview;
