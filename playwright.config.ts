import "dotenv/config";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 240000,
  expect: { timeout: 15000 },
  use: {
    actionTimeout: 12000,
    navigationTimeout: 20000,
    baseURL: process.env.APP_URL,
    viewport: { width: 1440, height: 960 },
    permissions: ["clipboard-read", "clipboard-write"],
    trace: "off",
    screenshot: "off",
  },
  webServer: {
    command: "npm run start",
    url: process.env.APP_URL + "/api/health",
    timeout: 120000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
