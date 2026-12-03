import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3000";
const useProductionServer = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: useProductionServer
      ? "pnpm run build && pnpm start"
      : "pnpm exec next dev --webpack --hostname 127.0.0.1",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      CORE_API_URL: process.env.CORE_API_URL ?? "http://127.0.0.1:8080",
      NEXT_PUBLIC_CORE_API_URL:
        process.env.NEXT_PUBLIC_CORE_API_URL ?? "http://127.0.0.1:8080",
    },
  },
});
