import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import path from "node:path";

// Use the repository-level .env for local runs (Vercel injects its own environment).
const rootEnv = path.join(__dirname, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@sg/core", "@sg/db", "@sg/ai"],
  // libpg-query loads a WASM build of the real PostgreSQL parser at runtime: keep it external.
  serverExternalPackages: ["libpg-query", "pino", "pino-pretty"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/api/ask": ["../../node_modules/.pnpm/libpg-query@*/node_modules/libpg-query/**/*.wasm"],
  },
  poweredByHeader: false,
  webpack: (config, { isServer }) => {
    if (isServer)
      config.externals = [
        ...(Array.isArray(config.externals) ? config.externals : []),
        "libpg-query",
      ];
    return config;
  },
};

export default nextConfig;
