import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// the same local settings as the CLI and the evaluation scripts (git-ignored .env; variables already set win)
if (existsSync(".env")) process.loadEnvFile(".env");

// End-to-end tests against the production build (`next start`) with login enabled and the local database.
// With OPENAI_API_KEY the Ask tests call the real models. Without it (CI, graders) the server replays the calls
// recorded for those questions in tests/e2e/cache, so Ask is tested on every run.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3100", trace: "off", ...devices["Desktop Chrome"] },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], storageState: "tests/e2e/.auth/e2e.json" },
    },
  ],
  webServer: {
    command: "pnpm --filter @sg/web exec next start -p 3100",
    url: "http://localhost:3100/api/health",
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      AUTH_MODE: "password",
      AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0123456789",
      AUTH_USERS: "e2e:e2e-password",
      AI_WEB_CACHE_DIR:
        process.env.AI_WEB_CACHE_DIR ??
        (process.env.OPENAI_API_KEY ? "" : path.resolve("tests/e2e/cache")),
      DATABASE_URL:
        process.env.DATABASE_URL ??
        "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph",
      // same default as .env.example (`pnpm sg db:readonly-password` sets the role's password from .env)
      DATABASE_URL_READONLY:
        process.env.DATABASE_URL_READONLY ??
        `postgres://sg_readonly:${encodeURIComponent(process.env.SG_READONLY_PASSWORD ?? "change-me")}@localhost:54329/shadowgraph`,
    },
  },
});
