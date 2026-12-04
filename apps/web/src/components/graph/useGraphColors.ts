"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { FALLBACK_COLORS, resolveGraphColors, type GraphColors } from "./colors";

/** The theme's graph colours, read again after every theme change (the canvas cannot use CSS variables). */
export function useGraphColors(): GraphColors {
  const [colors, setColors] = useState<GraphColors>(FALLBACK_COLORS);
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const id = requestAnimationFrame(() => setColors(resolveGraphColors()));
    return () => cancelAnimationFrame(id);
  }, [resolvedTheme]);
  return colors;
}
