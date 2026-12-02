import { expect, test } from "@playwright/test";
import { login, seriousViolations } from "./helpers";

// Link-analysis workspace (US-14–US-19) against the committed graph. File 2441 ("A Tale of Ticks and Taq") is
// stable across rebuilds; the second file is found through the API so the test does not depend on other ids.

test("open a file in link analysis, inspect, expand and export", async ({ page }) => {
  await login(page);
  await page.goto("/files/2441");
  await page.getByRole("link", { name: "Open in link analysis" }).click();
  await expect(page).toHaveURL(/\/graph\?node=file%3A2441/);
  const stats = page.getByTestId("graph-stats");
  await expect(stats).toHaveText(/[1-9]\d* items · [1-9]\d* links shown/, { timeout: 20_000 });
  await expect(page.getByTestId("node-details")).toContainText("Ticks");

  await page.getByRole("tab", { name: "List" }).click();
  const list = page.getByRole("list", { name: "Items in view" });
  await list.getByRole("button", { name: "map11", exact: true }).click();
  await expect(page.getByTestId("node-details")).toContainText("Person");
  const before = Number((await stats.textContent())!.match(/(\d+) items/)![1]);
  await page.getByTestId("node-details").getByRole("button", { name: "Expand" }).click();
  await expect
    .poll(async () => Number((await stats.textContent())!.match(/(\d+) items/)![1]))
    .toBeGreaterThanOrEqual(before);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Data (JSON)" }).click();
  expect((await download).suggestedFilename()).toBe("shadowgraph-link-analysis.json");
});

test("find the shortest evidence path between two files", async ({ page }) => {
  await login(page);
  // a hub of file 2441 (author or software) that also links another file gives a two-hop path
  const first = await (await page.request.get("/api/graph/expand?nodes=file:2441")).json();
  let hub: { id: string; label: string } | undefined;
  let other: { id: string; label: string } | undefined;
  for (const h of first.nodes.filter((n: { type: string }) => n.type !== "file")) {
    const around = await (await page.request.get(`/api/graph/expand?nodes=${h.id}`)).json();
    other = around.nodes.find(
      (n: { type: string; id: string }) => n.type === "file" && n.id !== "file:2441",
    );
    if (other) {
      hub = h;
      break;
    }
  }
  test.skip(!other || !hub, "no hub of file 2441 links another file in this build");
  await page.goto(`/graph?nodes=file:2441,${other!.id}`);
  await expect(page.getByTestId("graph-stats")).toHaveText(/[1-9]\d* items/, { timeout: 20_000 });
  await page.getByRole("tab", { name: "List" }).click();
  const list = page.getByRole("list", { name: "Items in view" });
  await list.getByRole("button", { name: /^A Tale of Ticks and Taq$/ }).click();
  await page.getByRole("button", { name: "Path from" }).click();
  await page.getByRole("tab", { name: "List" }).click();
  await list.getByRole("button", { name: other!.label, exact: true }).first().click();
  await page.getByRole("button", { name: "Path to" }).click();
  await page.getByRole("button", { name: "Find path" }).click();
  const panel = page.getByTestId("path-panel");
  await expect(panel).toContainText(/Path 1 · 2 hops/);
  await expect(panel).toContainText(hub!.label);
});

test("find a path by typing two names on an empty workspace (#65)", async ({ page }) => {
  await login(page);
  await page.goto("/graph");
  await page.getByRole("button", { name: "Or find how two items are connected" }).click();
  const panel = page.getByTestId("path-panel");
  // visible labels, not only placeholders
  await expect(panel.getByText("From (file or person)")).toBeVisible();
  await expect(panel.getByText("To (file or person)")).toBeVisible();
  await page.getByLabel("From (file or person)").fill("ticks");
  await page.getByRole("option", { name: /A Tale of Ticks and Taq/ }).click();
  await page.getByLabel("To (file or person)").fill("map11");
  await page.getByRole("option", { name: /map11/ }).first().click();
  await expect(page.getByRole("group", { name: "To (file or person)" })).toContainText("map11");
  await page.getByRole("button", { name: "Find path" }).click();
  await expect(panel).toContainText(/Path 1 · \d+ hops?/, { timeout: 20_000 });
  // the path is drawn on the (previously empty) graph
  await expect(page.getByTestId("graph-stats")).toHaveText(/[1-9]\d* items/, { timeout: 20_000 });
});

for (const scheme of ["light", "dark"] as const) {
  test(`the Path tab has no serious accessibility violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await login(page);
    await page.goto("/graph?nodes=file:2441");
    await expect(page.getByTestId("graph-stats")).toHaveText(/[1-9]\d* items/, { timeout: 20_000 });
    await page.getByRole("tab", { name: "Path" }).click();
    await page.getByLabel("From (file or person)").fill("ticks");
    await expect(page.getByRole("option", { name: /Ticks and Taq/ })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });
}

test("AI explains the visible graph (template without a key) and groups are listed", async ({
  page,
}) => {
  await login(page);
  await page.goto("/graph?node=file:2441");
  await expect(page.getByTestId("graph-stats")).toHaveText(/[1-9]\d* items/, { timeout: 20_000 });
  await page.getByRole("tab", { name: "AI", exact: true }).click();
  await page.getByRole("button", { name: "Explain what I see" }).click();
  const summary = page.getByTestId("graph-summary");
  await expect(summary).toBeVisible({ timeout: 45_000 });
  await expect(summary).toContainText(/standard summary|AI \(/);
  await expect(page.getByTestId("insights")).toContainText("Groups");
});

test("rank people for a question", async ({ page }) => {
  await login(page);
  await page.goto("/graph?node=file:2441");
  await expect(page.getByTestId("graph-stats")).toHaveText(/[1-9]\d* items/, { timeout: 20_000 });
  await page.getByRole("tab", { name: "AI", exact: true }).click();
  await page.getByLabel("Lead question").fill("Who wrote the tick report?");
  await page.getByRole("button", { name: "Rank" }).click();
  await expect(page.getByTestId("leads")).toContainText("map11", { timeout: 45_000 });
});

test("empty workspace invites a search and adds a file", async ({ page }) => {
  await login(page);
  await page.goto("/graph");
  await expect(page.getByText("Start from a file or a person")).toBeVisible();
  await page.getByRole("button", { name: "Find a file or person" }).click();
  await page.getByRole("combobox", { name: "Find a file or person to add" }).fill("ticks");
  await page.getByRole("option", { name: /Ticks and Taq/ }).click();
  await expect(page.getByTestId("graph-stats")).toHaveText(/[1-9]\d* items/, { timeout: 20_000 });
});

test("review queue records an analyst's verdict (request intercepted, database untouched)", async ({
  page,
}) => {
  await login(page);
  await page.goto("/people");
  await page.getByRole("link", { name: "Review uncertain merges" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Review uncertain merges" }),
  ).toBeVisible();
  const sent: unknown[] = [];
  await page.route("**/api/identity-feedback", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ json: { id: 1 } });
  });
  const pairs = page.getByRole("list", { name: "Pairs to review" });
  test.skip((await pairs.count()) === 0, "no uncertain pairs in this build");
  await pairs
    .getByRole("button", { name: /are the same person/ })
    .first()
    .click();
  await expect(pairs.getByText("same person").first()).toBeVisible();
  expect(sent[0]).toMatchObject({ verdict: "same" });
});
