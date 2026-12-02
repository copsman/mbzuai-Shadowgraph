import { defineConfig } from "vitest/config";

// Two projects: fast unit tests (no I/O) and integration tests that need a real Postgres
// (DATABASE_URL) and ExifTool. CI runs both; `pnpm test` runs unit only.
export default defineConfig({
  test: {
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
          ],
          exclude: ["**/*.int.test.ts", "**/node_modules/**"],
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
