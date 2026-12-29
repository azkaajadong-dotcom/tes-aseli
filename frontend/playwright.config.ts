import { defineConfig, devices } from "@playwright/test";

/**
 * E2E + smoke suite. By default it targets the running dev server
 * (http://localhost:3000). Set E2E_BASE_URL to test a production build.
 */
export default defineConfig({
  testDir: "./e2e",
  outputDir: ".e2e-results",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 2,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: ".e2e-results/report.json" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    reducedMotion: "reduce",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
