import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@sg/core", "@sg/db", "@sg/ai"],
  // libpg-query loads a WASM build of the real PostgreSQL parser at runtime.
  serverExternalPackages: ["libpg-query", "pino"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
  poweredByHeader: false,
};

export default nextConfig;
