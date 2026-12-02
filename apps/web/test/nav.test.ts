import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_ITEMS, breadcrumbs, isActive } from "@/components/shell/nav";
import { filterNav, isPaletteShortcut } from "@/components/shell/palette";

describe("isActive", () => {
  it.each([
    ["/", "/", true],
    ["/search", "/", false],
    ["/people", "/people", true],
    ["/people/12", "/people", true],
    ["/peoplex", "/people", false],
    ["/ask", "/search", false],
  ])("%s with %s → %s", (pathname, href, want) => expect(isActive(pathname, href)).toBe(want));
});

describe("breadcrumbs", () => {
  it("overview alone on the home page", () =>
    expect(breadcrumbs("/")).toEqual([{ label: "Overview" }]));
  it("section pages link back to the overview", () =>
    expect(breadcrumbs("/people")).toEqual([
      { label: "Overview", href: "/" },
      { label: "People" },
    ]));
  it("detail pages link to their section", () => {
    expect(breadcrumbs("/files/2441")).toEqual([
      { label: "Overview", href: "/" },
      { label: "Search files", href: "/search" },
      { label: "File" },
    ]);
    expect(breadcrumbs("/hubs/software/3").at(-1)).toEqual({ label: "Software" });
    expect(breadcrumbs("/people/person-7").at(-1)).toEqual({ label: "Person" });
  });
  it("the last crumb is never a link", () => {
    for (const p of ["/", "/search", "/ask", "/help", "/files/1", "/hubs/device/2", "/unknown/x"])
      expect(breadcrumbs(p).at(-1)!.href).toBeUndefined();
  });
});

describe("navigation covers every feature", () => {
  it("each top-level page in the app shell has a sidebar entry", () => {
    const dir = path.resolve(__dirname, "../src/app/(app)");
    const detailOnly = new Set(["files", "hubs", "cases"]); // reached from search results, links and saved cases
    const pages = readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !detailOnly.has(d.name))
      .map((d) => `/${d.name}`);
    const hrefs = NAV_ITEMS.map((i) => i.href);
    expect(hrefs).toContain("/");
    for (const p of pages) expect(hrefs).toContain(p);
  });
});

describe("command palette helpers", () => {
  it("lists every page for an empty query", () =>
    expect(filterNav("")).toHaveLength(NAV_ITEMS.length));
  it("matches labels, descriptions and keywords; all words must match", () => {
    expect(filterNav("people").map((i) => i.href)).toContain("/people");
    expect(filterNav("sql").map((i) => i.href)).toEqual(["/ask"]);
    expect(filterNav("shortcuts guide").map((i) => i.href)).toEqual(["/help"]);
    expect(filterNav("zzz")).toEqual([]);
  });
  it("recognises ⌘K and Ctrl+K only", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: "K", metaKey: false, ctrlKey: true })).toBe(true);
    expect(isPaletteShortcut({ key: "k", metaKey: false, ctrlKey: false })).toBe(false);
    expect(isPaletteShortcut({ key: "j", metaKey: true, ctrlKey: false })).toBe(false);
  });
});
