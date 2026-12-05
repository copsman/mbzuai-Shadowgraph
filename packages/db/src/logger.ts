import pino from "pino";

/** Structured JSON logger shared by the worker, web server and evaluation scripts. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { app: "shadowgraph" },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export type Logger = typeof logger;
