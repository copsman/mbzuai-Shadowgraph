import { themeColors } from "@/lib/colors";

/** Theme tokens resolved to sRGB for the WebGL renderer. Group colours follow a fixed order (never cycled). */
export const GRAPH_TOKENS = {
  file: "--node-file",
  person: "--node-person",
  software: "--node-software",
  device: "--node-device",
  fg: "--foreground",
  muted: "--muted-foreground",
  border: "--border",
  card: "--card",
  bg: "--background",
  strong: "--destructive",
  ring: "--ring",
  g0: "--chart-1",
  g1: "--chart-2",
  g2: "--chart-3",
  g3: "--chart-4",
  g4: "--chart-5",
} as const;
export type GraphColors = Record<keyof typeof GRAPH_TOKENS, string>;

export const FALLBACK_COLORS: GraphColors = {
  file: "#3b7bd4",
  person: "#9b51c9",
  software: "#d08a2a",
  device: "#2a9d74",
  fg: "#1f2330",
  muted: "#6b7280",
  border: "#d9dce3",
  card: "#ffffff",
  bg: "#f8f9fb",
  strong: "#d14d4d",
  ring: "#5b5bd6",
  g0: "#4f46e5",
  g1: "#0e9fa7",
  g2: "#d9a21b",
  g3: "#c2418f",
  g4: "#3f9e5a",
};

export function resolveGraphColors(): GraphColors {
  if (typeof document === "undefined") return FALLBACK_COLORS;
  const c = themeColors(GRAPH_TOKENS, "");
  return Object.fromEntries(
    Object.entries(c).map(([k, v]) => [k, v || FALLBACK_COLORS[k as keyof GraphColors]]),
  ) as GraphColors;
}

/** Up to 8 groups get their own colour in a fixed order; the rest share the muted colour. */
export function groupColor(c: GraphColors, group: number | undefined): string {
  const palette = [c.g0, c.g1, c.g2, c.g3, c.g4, c.person, c.software, c.device];
  return group !== undefined && group < palette.length ? palette[group]! : c.muted;
}
