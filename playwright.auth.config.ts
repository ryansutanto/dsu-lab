import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/auth-browser", fullyParallel: true, workers: 2, retries: 0,
  reporter: "list", outputDir: "test-results/auth",
  use: {
    baseURL: "http://127.0.0.1:3100", browserName: "chromium", locale: "en-US", trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined) },
  },
  webServer: [
    { command: "node tests/fixtures/auth-service.mjs", url: "http://127.0.0.1:54329/health", reuseExistingServer: false },
    {
      command: "npm run dev -- --hostname 127.0.0.1 --port 3100", url: "http://127.0.0.1:3100/auth/login", reuseExistingServer: false,
      env: { NEXT_TELEMETRY_DISABLED: "1", LABPC_AUTH_TEST: "1", APP_URL: "http://127.0.0.1:3100",
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54329", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_isolated_test_fixture" },
    },
  ],
});
