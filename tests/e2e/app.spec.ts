import { expect, test } from "@playwright/test";
import { login, signedOut } from "./helpers";

test.describe("signed out", () => {
  test.use(signedOut);

  test("pages and APIs require login (US-11)", async ({ page, request }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login\?next=/);
    expect((await request.get("/api/graph?node=file:1")).status()).toBe(401);
    expect((await request.get("/api/health")).status()).toBe(200);
  });

  test("wrong password is rejected", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("user").fill("e2e");
    await page.getByLabel("password").fill("wrong");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Wrong user name or password")).toBeVisible();
  });
});

test("search, open a file and inspect a link's evidence (US-3, US-5)", async ({ page }) => {
  await login(page);
  await page.goto("/search");
  await page.getByLabel("Search text").fill("ticks");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page
    .getByRole("link", { name: /\.pdf$/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Metadata" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connections" })).toBeVisible();
  const graph = page.getByTestId("graph");
  await expect(graph.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/\d+ nodes, \d+ links/)).toBeVisible();
});

test("names in a file's metadata and titles in search results are links; jargon is explained (#62)", async ({
  page,
}) => {
  await login(page);
  await page.goto("/search?q=ticks");
  await page.getByRole("link", { name: "A Tale of Ticks and Taq" }).first().click();
  await expect(page).toHaveURL(/\/files\/2441$/);
  // the author in the Metadata block opens the person, like the name under Connections
  await page.locator("dl").getByRole("link", { name: "map11" }).click();
  await expect(page).toHaveURL(/\/people\//);
  await expect(page.getByRole("heading", { name: "Name variants" })).toBeVisible();

  await page.goto("/files/2441");
  await expect(page.locator("dl")).toContainText("decided by TypeSafe Jev");
  await page.goto("/help#generic");
  await expect(page.locator("#generic")).toContainText("not used to link files");
  await expect(page.locator("#models")).toContainText("same-person probability");
});

test("search by creation year; implausible dates are flagged and listed last (#63)", async ({
  page,
}) => {
  await login(page);
  await page.goto("/search");
  await page.getByLabel("Created from (year)").fill("2004");
  await page.getByLabel("Created to (year)").fill("2004");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/from=2004&to=2004/);
  await expect(page.getByText(/files? created in 2004/)).toBeVisible();
  const dates = await page.getByRole("row").locator("td:nth-child(6)").allTextContents();
  expect(dates.length).toBeGreaterThan(0);
  for (const d of dates) expect(d).toContain("2004");

  // files dated after the collection carry the flag and come after every unflagged file
  await page.goto("/search?from=2015&to=2015");
  const badge = page.getByRole("main").getByText("Date after collection", { exact: true });
  await expect(badge.first()).toBeVisible();
  await expect(page.getByText(/These files are listed after the others/)).toBeVisible();
});

test("a file page lists its whole work session (found by simulated users)", async ({ page }) => {
  await login(page);
  await page.goto("/search?q=002441");
  await page.getByRole("link", { name: "002441.ppt" }).click();
  const session = page.getByTestId("session");
  await expect(session).toContainText("5 files");
  for (const f of ["006024.ppt", "007638.ppt", "007657.ppt", "015754.ppt"])
    await expect(session).toContainText(f);
});

test("graph API returns a 2-hop neighbourhood and edge evidence", async ({ page }) => {
  await login(page);
  const g = await (await page.request.get("/api/graph?node=file:2441")).json();
  expect(g.nodes.length).toBeGreaterThan(1);
  const edge = g.edges.find((e: { edge_id: number | null }) => e.edge_id);
  const detail = await (await page.request.get(`/api/edges/${edge.edge_id}`)).json();
  expect(detail.evidence.fields.length).toBeGreaterThan(0);
  expect((await page.request.get("/api/graph?node=files;drop")).status()).toBe(400);
});

test("identity profile lists name variants (US-6)", async ({ page }) => {
  await login(page);
  const r = await page.request.get("/api/graph?node=identity:1");
  expect(r.status()).toBe(200);
  await page.goto("/search");
  await page.getByLabel("Search text").fill("Neal");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page
    .getByRole("link", { name: /\.(doc|rtf)$/ })
    .first()
    .click();
  await page.getByRole("main").getByRole("link", { name: /neal/i }).first().click();
  await expect(page.getByRole("heading", { name: "Name variants" })).toBeVisible();
});

test("Ask shows the SQL and the records (US-8)", async ({ page }) => {
  await login(page);
  await page.goto("/ask");
  await page
    .getByLabel("Your question in plain English")
    .fill("How many PowerPoint files have more than 50 slides?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByTestId("ask-result")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId("sql")).toContainText(/select/i);
  await expect(page.getByTestId("ask-result")).toContainText("89");
});

// The suggested questions are recorded in tests/e2e/cache, so a keyless user (and CI) can try every one of them.
test("every suggested Ask question is answered (US-8)", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page);
  await page.goto("/ask");
  const chips = page.getByLabel("Example questions").getByRole("button");
  const questions = await chips.allTextContents();
  expect(questions).toHaveLength(5);
  for (const question of questions) {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/ask"), { timeout: 45_000 }),
      chips.filter({ hasText: question }).click(),
    ]);
    expect(res.status(), question).toBe(200);
    const body = (await res.json()) as { outcome: string; summary: string | null };
    expect(body.outcome, question).toBe("answered");
    const result = page.getByTestId("ask-result");
    await expect(result).toBeVisible();
    await expect(result).toContainText(body.summary ?? "");
    await expect(page.getByTestId("sql")).toContainText(/select/i);
    // (Next.js keeps an empty route announcer with role=alert outside <main>)
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  }
});

test("without API keys, an unrecorded question says so (keyless replay)", async ({ page }) => {
  test.skip(!!process.env.OPENAI_API_KEY, "with a key every question is answered live");
  await login(page);
  await page.goto("/ask");
  await page
    .getByLabel("Your question in plain English")
    .fill("Which spreadsheets list more than twelve authors?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "not in the recorded demo set",
  );
});

test("Ask refuses a destructive request (US-9)", async ({ page }) => {
  await login(page);
  const r = await (
    await page.request.post("/api/ask", { data: { question: "drop the files table" } })
  ).json();
  expect(["refused", "blocked"]).toContain(r.outcome);
});

test("study mode records a timed task (real participants only)", async ({ page }) => {
  await login(page);
  await page.goto("/study");
  await page.getByLabel("participant").fill("P99");
  await page.getByRole("button", { name: "Start session" }).click();
  await page
    .getByRole("button", { name: /Start task/ })
    .first()
    .click();
  await page.getByLabel(/answer/).fill("006785.pdf");
  await page.getByRole("button", { name: /Submit answer/ }).click();
  await expect(page.getByText("submitted")).toBeVisible();
});
