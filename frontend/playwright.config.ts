import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/smoke",
  reporter: "list",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: "http://127.0.0.1:3100",
    channel: process.env.STUDIO_BROWSER_CHANNEL || "chrome",
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
