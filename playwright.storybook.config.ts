import { defineConfig, devices } from '@playwright/test';

/** Plays every story of the built Storybook (`npm run test:storybook`). It serves files only: no Studio server, no data directory, nothing shared with the other browser tests. */
const port = process.env.STORYBOOK_TEST_PORT ?? '4816';

export default defineConfig({
  testDir: './tests/storybook',
  testMatch: '*.spec.ts',
  outputDir: './test-results/storybook',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: 'list',
  timeout: 60_000,
  use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${port}`, screenshot: 'only-on-failure', contextOptions: { reducedMotion: 'reduce' } },
  webServer: {
    command: `npx vite preview --outDir storybook-static --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/index.json`,
    reuseExistingServer: false,
  },
});
