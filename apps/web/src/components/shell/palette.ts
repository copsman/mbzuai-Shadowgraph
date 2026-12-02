import { NAV_ITEMS, type NavItem } from "./nav";

/** Static palette entries matching the query (label, description or keywords; all words must match). */
export function filterNav(query: string, items: NavItem[] = NAV_ITEMS): NavItem[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((i) => {
    const hay = [i.label, i.description, ...(i.keywords ?? [])].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const OPEN_PALETTE_EVENT = "sg:open-palette";

export function openPalette() {
  window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}

/** ⌘K on Apple platforms, Ctrl K elsewhere. */
export function isPaletteShortcut(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey">): boolean {
  return e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey);
}
