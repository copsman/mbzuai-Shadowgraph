import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { login, signedOut } from "./helpers";

// The redesigned shell (US-12) and overview (US-13): navigation, command palette, theme, people directory,
// help, and an accessibility scan of every main page in light and dark mode.

async function seriousViolations(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 3)
          .join(" | ")}`,
    );
}

test("overview shows the collection in numbers, charts with a table view, and where to start", async ({
  page,
}) => {
  await login(page);
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(page.getByTestId("kpis")).toContainText("Files parsed");
  await expect(page.getByTestId("kpis")).toContainText("19,554");
  const years = page.getByRole("group", { name: "Files by year created: view" });
  await years.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("table", { name: "Files by year created" })).toContainText("2004");
  await page.getByRole("link", { name: /Browse people/ }).click();
  await expect(page).toHaveURL(/\/people$/);
});

test("sidebar reaches every section and marks the current one", async ({ page }) => {
  await login(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [name, url] of [
    ["Search files", /\/search$/],
    ["Investigations", /\/investigations$/],
    ["Link analysis", /\/graph$/],
    ["People", /\/people$/],
    ["Ask a question", /\/ask$/],
    ["Help", /\/help$/],
    ["Overview", /\/$/],
  ] as const) {
    await nav.getByRole("link", { name }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
});

test("command palette (Ctrl+K) finds a file by title and opens it", async ({ page }) => {
  await login(page);
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Jump to" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox", { name: "Command palette search" }).fill("ticks");
  await dialog.getByRole("option", { name: /Tale of Ticks/ }).click();
  await expect(page).toHaveURL(/\/files\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ticks");
});

test("command palette hands a question to Ask and a search to Search files", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Search or jump to…" }).click();
  await page.getByRole("combobox", { name: "Command palette search" }).fill("water quality");
  await page.getByRole("option", { name: /Search files for/ }).click();
  await expect(page).toHaveURL(/\/search\?q=water(\+|%20)quality/);
  await expect(page.getByLabel("Search text")).toHaveValue("water quality");
});

test("theme choice applies and survives a reload", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Change theme" }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Change theme" }).click();
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("people directory filters by spelling and opens a profile", async ({ page }) => {
  await login(page);
  await page.goto("/people");
  await page.getByLabel("Name or spelling").fill("Nash");
  await page.getByRole("button", { name: "Find people" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: "Al Nash" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: /Nash/ }).first().click();
  await expect(page.getByRole("heading", { name: "Name variants" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("People");
});

test("collapsed sidebar is remembered and still navigable", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Help" }).click();
  await expect(page).toHaveURL(/\/help$/);
  await page.getByRole("button", { name: "Expand sidebar" }).click();
});

test("phone-width layout uses a menu sheet and never scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "People" }).click();
  await expect(page).toHaveURL(/\/people$/);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflow).toBe(false);
});

test("about redirects to the operator guide", async ({ page }) => {
  await login(page);
  await page.goto("/about");
  await expect(page).toHaveURL(/\/help#about$/);
  await expect(page.getByRole("heading", { name: "About the data and the method" })).toBeVisible();
});

test.describe("login page", () => {
  test.use(signedOut);
  for (const scheme of ["light", "dark"] as const)
    test(`login page has no serious accessibility violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/login");
      expect(await seriousViolations(page)).toEqual([]);
    });
});

for (const scheme of ["light", "dark"] as const) {
  test(`no serious accessibility violations on the main pages (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await login(page);
    for (const url of [
      "/",
      "/search?q=water",
      "/search?from=2015&to=2015",
      "/files/2441",
      "/people",
      "/people/1",
      "/hubs/software/1",
      "/ask",
      "/help",
      "/study",
      "/graph?nodes=file:2441",
      "/people/review",
      "/investigations",
      "/investigations/leak",
      "/investigations/author",
      "/investigations/footprint",
      "/investigations/tampering",
    ]) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      expect(await seriousViolations(page), url).toEqual([]);
    }
  });
}
