import { defineConfig, devices } from "@playwright/test";

const production = process.env.E2E_PRODUCTION_SMOKE === "1";
const reportFolder = production ? ".local/playwright/production" : ".local/playwright/local";
const publicSpecs = production ? /(?:production|password-visibility)[.]spec[.]js$/ : /(?:navigation|responsive|password-visibility)[.]spec[.]js$/;

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  globalSetup: production ? undefined : "./tests/e2e/setup.js",
  workers: 1,
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  outputDir: reportFolder + "/results",
  reporter: [["list"], ["html", { outputFolder: reportFolder + "/html", open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: production ? "https://grand-hotel-chaman.vercel.app" : "http://127.0.0.1:3199",
    serviceWorkers: "block",
  },
  projects: [
    { name: production ? "production-read-only" : "public", testMatch: publicSpecs,
      use: { screenshot: "only-on-failure", video: "retain-on-failure", trace: "retain-on-failure" } },
    ...production ? [] : [
      // These flows carry synthetic sign-in cookies, passwords or OTPs.
      { name: "accounts-and-transactions", testIgnore: [publicSpecs, /production[.]spec[.]js$/] },
    ],
  ],
});
