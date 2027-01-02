import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming/create';

addons.setConfig({
  theme: create({ base: 'light', brandTitle: 'S+H Studio Storybook', brandTarget: '_self' }),
  sidebar: { showRoots: true },
});
