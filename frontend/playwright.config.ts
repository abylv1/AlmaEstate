import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
process.env.E2E_PASSWORD ||= randomBytes(20).toString('hex');
export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 60000,
  expect: { timeout: 8000 },
  webServer: {
    command: 'python -m tests.e2e_server',
    cwd: '../backend',
    url: 'http://127.0.0.1:8125/api/health',
    timeout: 90000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 6000 },
  },
  use: {
    actionTimeout: 8000,
    baseURL: 'http://127.0.0.1:8125',
    launchOptions: {
      executablePath: process.env.CHROMIUM,
      args: ['--disable-dev-shm-usage', '--disable-gpu', '--no-proxy-server'],
    },
  },
});
