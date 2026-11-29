import { z } from "zod";

/** Typed, validated runtime configuration (fails fast with a readable message). */
const schema = z.object({
  DATABASE_URL: z
    .string()
    .url()
    .default("postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph"),
  DATABASE_URL_READONLY: z.string().url().optional(),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"]).default("info"),
});

export type DbConfig = z.infer<typeof schema>;

export function loadDbConfig(env: NodeJS.ProcessEnv = process.env): DbConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid database configuration: ${issues}`);
  }
  return parsed.data;
}
