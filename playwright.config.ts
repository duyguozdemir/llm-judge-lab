import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Load .env (gitignored) so runs started from the VS Code Playwright extension
// get OPENAI_API_KEY / LLM_MOCK too. Variables already set in the shell win.
if (existsSync(".env")) process.loadEnvFile(".env");

const appBugForServer = process.env.APP_BUG ?? "";
delete process.env.APP_BUG;
const serverEnv = { ...process.env, APP_BUG: appBugForServer };

export default defineConfig({
  testDir: "./content/tests",
  fullyParallel: false,
  // Live LLM tests make several sequential model calls (3 judge runs each).
  timeout: process.env.LLM_MOCK === "1" ? 30_000 : 180_000,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "node --import tsx content/app/server.ts",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: serverEnv,
  },
});
