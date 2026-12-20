import { defineConfig } from '@playwright/test';

const api = 'http://127.0.0.1:15001';
const baseURL = 'http://127.0.0.1:15173';

export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: { baseURL, screenshot: 'only-on-failure' },
  webServer: [
    {
      command: 'node server.js',
      cwd: '../backend',
      env: { USE_MOCK_REDIS: 'true', PORT: '15001' },
      url: api + '/health',
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 15173 --strictPort',
      env: { QUEUE_API: api, VITE_API_URL: '' },
      url: baseURL,
    },
  ],
});
