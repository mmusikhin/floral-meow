import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 200_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    // Full Chromium uses the available GPU and still supports SwiftShader without one.
    channel: 'chromium',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    viewport: { width: 1024, height: 640 },
    trace: { mode: 'retain-on-failure', screenshots: false },
  },
  webServer: {
    command: 'npm run build && node tests/browser/serve.mjs',
    url: 'http://127.0.0.1:4173/fixture',
    timeout: 30_000,
  },
});
