import type { StorybookConfig } from '@storybook/react-vite';

/** Storybook builds with the repository's own `vite.config.ts` (relative base, React plugin). Stories live in `stories/`, outside `src/`, so nothing here reaches the production image. */
const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  typescript: { reactDocgen: false },
  // The Studio's development server keeps its own dependency cache; a shared one would let the two rewrite each other's modules.
  viteFinal: vite => ({ ...vite, cacheDir: '.vite-cache/storybook' }),
};
export default config;
