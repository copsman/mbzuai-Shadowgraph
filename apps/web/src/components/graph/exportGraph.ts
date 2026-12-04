"use client";

import type Sigma from "sigma";

/** Base name of the exported files. */
export const EXPORT_NAME = "shadowgraph-link-analysis";

/** Downloads the canvas as a PNG (the export library is loaded on first use). */
export async function downloadPng(renderer: Sigma, backgroundColor: string): Promise<void> {
  const { downloadAsPNG } = await import("@sigma/export-image");
  await downloadAsPNG(renderer, { fileName: EXPORT_NAME, backgroundColor });
}

/** Downloads a JSON document (the visible graph with its analysis) as a file. */
export function downloadJson(json: string): void {
  const blob = new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${EXPORT_NAME}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
