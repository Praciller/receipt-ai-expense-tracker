import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  // Not *.spec.ts or *.test.ts, so Vitest does not collect these files.
  testMatch: '**/*.e2e.ts',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  outputDir: '.cache/playwright',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    // Synthetic data only: no provider is configured or called.
    env: {
      MOCK_AI_MODE: 'true',
      NEXT_PUBLIC_STORAGE_MODE: 'indexeddb',
      EXTERNAL_AI_API_KEY: '',
      GROQ_API_KEY: '',
    },
  },
});
