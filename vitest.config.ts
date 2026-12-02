import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Three projects: fast unit tests (no I/O), web component tests (React + jsdom), and integration tests that need
// a real Postgres (DATABASE_URL) and ExifTool. `pnpm test` runs unit + web; CI also runs integration.
// Tests always run in test mode. Vercel builds with NODE_ENV=production and the build runs the tests first;
// with "production" React loads its production bundle, which has no `act`, and every component test fails.
process.env.NODE_ENV = "test";

export default defineConfig({
  test: {
    env: { NODE_ENV: "test" },
    fileParallelism: false,
    projects: [
      {
        test: {
          name: "unit",
          include: [
            "packages/*/test/**/*.test.ts",
            "apps/worker/test/**/*.test.ts",
            "eval/scripts/**/*.test.ts",
            "scripts/repo/**/*.test.ts",
            "scripts/report/**/*.test.ts",
          ],
          exclude: ["**/*.int.test.ts", "**/node_modules/**"],
        },
      },
      {
        plugins: [react()],
        resolve: { alias: { "@": path.resolve(__dirname, "apps/web/src") } },
        test: {
          name: "web",
          include: ["apps/web/test/**/*.test.{ts,tsx}"],
          environment: "jsdom",
          setupFiles: ["apps/web/test/setup.ts"],
          css: false,
        },
      },
      {
        test: {
          name: "integration",
          include: ["packages/*/test/**/*.int.test.ts", "apps/worker/test/**/*.int.test.ts"],
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["packages/core/src/**", "packages/ai/src/**"],
      exclude: ["**/index.ts", "**/*.d.ts"],
      reporter: ["text-summary", "json-summary", "html"],
      thresholds: { lines: 80, functions: 80, statements: 80, branches: 70 },
    },
  },
});
