/**
 * Canvas-based renderers (Cytoscape, Sigma/WebGL) need plain sRGB colours, while the theme is defined in OKLCH
 * CSS variables. These helpers resolve a token for the active theme to "#rrggbb".
 */
export function toHex(r: number, g: number, b: number): string {
  const h = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

let ctx: CanvasRenderingContext2D | null | undefined;

/**
 * Any CSS colour → "#rrggbb" (via a 1×1 canvas, which converts wide-gamut colours to sRGB). Translucent colours are
 * composited over `over` (the page background), because WebGL renderers draw opaque colours.
 */
export function cssColorToHex(color: string, fallback = "#888888", over?: string): string {
  if (typeof document === "undefined") return fallback;
  if (ctx === undefined) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    try {
      ctx = c.getContext("2d", { willReadFrequently: true });
    } catch {
      ctx = null;
    }
  }
  if (!ctx || !color) return fallback;
  ctx.clearRect(0, 0, 1, 1);
  if (over) {
    ctx.fillStyle = over;
    ctx.fillRect(0, 0, 1, 1);
  }
  ctx.fillStyle = "#000";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a === 0 ? fallback : toHex(r!, g!, b!);
}

/** Resolves theme tokens (e.g. "--node-file") on <html> for the current theme. */
export function themeColors<K extends string>(
  tokens: Record<K, string>,
  fallback = "#888888",
): Record<K, string> {
  const out = {} as Record<K, string>;
  const style = typeof document === "undefined" ? null : getComputedStyle(document.documentElement);
  const bg = style?.getPropertyValue("--background").trim() || undefined;
  for (const [k, v] of Object.entries(tokens) as [K, string][]) {
    out[k] = cssColorToHex(style?.getPropertyValue(v).trim() ?? "", fallback, bg);
  }
  return out;
}
