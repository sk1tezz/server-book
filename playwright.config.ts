import { config } from "dotenv";
config({ path: ".env.test", quiet: true });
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
    env: {
      TELEGRAM_API_BASE: "http://127.0.0.1:38351",
      TELEGRAM_BOT_TOKEN_FILE: "",
      TELEGRAM_BOT_TOKEN: "mock",
      TELEGRAM_BOT_USERNAME: "ServerBookTestBot",
      TELEGRAM_WEBHOOK_SECRET: "mock-webhook-secret-for-loopback-only",
    },
    command: "npm run start",
    url: process.env.APP_URL + "/api/health",
    timeout: 120000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
