import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

// Investigation playbooks (US-20 – US-24) against the committed collection. File 002441.ppt belongs to a five-file
// work session, so tracing it must surface its session siblings as likely sources.

async function axeSerious(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => v.id);
}

test("overview and the investigations hub offer the four playbooks", async ({ page }) => {
  await login(page);
  await expect(page.getByTestId("scenario-cards").getByRole("link")).toHaveCount(4);
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Investigations" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Investigations" })).toBeVisible();
  for (const t of [
    "Trace a leaked document",
    "Who wrote this?",
    "Person footprint",
    "Tampering and backdating check",
  ])
    await expect(page.getByRole("link", { name: new RegExp(t.replace("?", "\\?")) })).toBeVisible();
});

test("trace a leak from a file in the collection, save the case and print the report", async ({
  page,
}) => {
  await login(page);
  await page.goto("/investigations/leak");
  await page.getByLabel("Search the collection by title or file name").fill("002441");
  await page.getByRole("option", { name: /002441\.ppt/ }).click();
  await page.getByRole("button", { name: "Trace the leak" }).click();
  const results = page.getByTestId("leak-results");
  await expect(results).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("leak-sources")).toContainText("same software");
  await expect(page.getByTestId("leak-sources")).toContainText(/created \d+ min apart/);
  // Template (no model access, as in CI) or grounded AI text: either way it names the top source and is marked as
  // leads to verify.
  const summary = page.getByTestId("case-summary");
  await expect(summary).toContainText("Spotlight Case");
  await expect(summary).toContainText("leads to verify, not conclusions");
  await expect(results.getByRole("link", { name: "Open in link analysis" })).toHaveAttribute(
    "href",
    /\/graph\?nodes=/,
  );

  await results.getByRole("button", { name: "Save case" }).click();
  const dialog = page.getByRole("dialog", { name: "Save this investigation" });
  await dialog.getByLabel("Notes (optional)").fill("e2e: check the session files first");
  await dialog.getByRole("button", { name: "Save case" }).click();
  await dialog.getByRole("link", { name: "Printable report" }).click();
  await expect(page).toHaveURL(/\/cases\/\d+\/report$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Leak trace");
  await expect(page.getByText("e2e: check the session files first")).toBeVisible();
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  expect(await axeSerious(page)).toEqual([]);
});

test("trace a leak from a dropped file: read in the browser, never uploaded", async ({ page }) => {
  await login(page);
  await page.goto("/investigations/leak");
  const uploads: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && (r.postData() ?? "").length > 20_000) uploads.push(r.url());
  });
  await page.getByRole("tab", { name: "Drop a file" }).click();
  await page.getByTestId("drop-input").setInputFiles(path.resolve("fixtures/files/report_a.pdf"));
  await expect(page.getByLabel("Title")).toHaveValue("Annual Water Quality Report");
  await expect(page.getByLabel("Author")).toHaveValue("Smith, John");
  await expect(
    page.getByText(/Read from the file: content hash, PDF document information/),
  ).toBeVisible();
  const request = page.waitForRequest("**/api/scenarios/leak");
  await page.getByRole("button", { name: "Trace the leak" }).click();
  const body = (await request).postDataJSON();
  expect(body.input).toMatchObject({
    title: "Annual Water Quality Report",
    file_name: "report_a.pdf",
  });
  expect(body.input.sha256).toMatch(/^[0-9a-f]{64}$/);
  await expect(page.getByTestId("case-summary")).toBeVisible({ timeout: 30_000 });
  expect(uploads).toEqual([]);
});

test("who wrote this ranks people with evidence", async ({ page }) => {
  await login(page);
  await page.goto("/investigations/author");
  await page.getByLabel("Search the collection by title or file name").fill("002441");
  await page.getByRole("option", { name: /002441\.ppt/ }).click();
  await page.getByRole("button", { name: "Find likely authors" }).click();
  await expect(page.getByTestId("author-results")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("case-summary")).toBeVisible();
});

test("person footprint shows activity, collaborators and files", async ({ page }) => {
  await login(page);
  await page.goto("/investigations/footprint");
  await page.getByLabel("Search people by name or login").fill("Nash");
  await page.getByRole("option", { name: /Patricia A\. Nash/ }).click();
  await expect(page).toHaveURL(/identity=\d+/);
  await expect(page.getByTestId("footprint-kpis")).toContainText("Files");
  await expect(page.getByRole("heading", { name: "Collaborators" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open in link analysis" })).toHaveAttribute(
    "href",
    /\/graph\?node=identity:\d+/,
  );
  expect(await axeSerious(page)).toEqual([]);
});

test("tampering check lists files whose metadata contradicts itself", async ({ page }) => {
  await login(page);
  await page.goto("/investigations/tampering");
  const leads = page.getByTestId("tampering-leads");
  await expect(leads).toContainText(/before its software existed|modified before it was created/);
  await expect(page.getByRole("list", { name: "Findings by kind" })).toContainText(
    "Older than its software",
  );
  await page.getByLabel(/Limit to an organization/).fill("zzz-no-such-organization");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("Nothing suspicious found.")).toBeVisible();
});

test("the wizard search box has a visible label (regression #60)", async ({ page }) => {
  await login(page);
  await page.goto("/investigations/author");
  const label = page.getByText("Search the collection by title or file name", { exact: true });
  await expect(label).toBeVisible();
  const box = await label.boundingBox();
  expect(box!.width).toBeGreaterThan(100); // not the 1-pixel visually hidden label
  await label.click(); // clicking the label focuses the box
  await expect(page.getByLabel("Search the collection by title or file name")).toBeFocused();
});

test("trace a leak described by its metadata alone (regression #61)", async ({ page }) => {
  await login(page);
  await page.goto("/investigations/leak");
  await page.getByRole("tab", { name: "Describe it" }).click();
  await page.getByRole("button", { name: "Describe the leaked copy" }).click();
  await expect(page.getByRole("button", { name: "Trace the leak" })).toBeDisabled();
  await page.getByLabel("Title").fill("Exploration Spiral Acquisition Strategy final");
  await page.getByLabel("Organization").fill("ESMD");
  await page.getByLabel("Software").fill("Microsoft PowerPoint");
  await page.getByRole("button", { name: "Trace the leak" }).click();
  await expect(page.getByTestId("leak-sources")).toContainText("000727.ppt", { timeout: 30_000 });
  await expect(page.getByTestId("leak-results")).toContainText("Mike Hecker");
  await expect(page.getByTestId("leak-results")).not.toContainText("undefined"); // timeline regression
});

test("a file page starts an investigation with the file already chosen (regression #62)", async ({
  page,
}) => {
  await login(page);
  await page.goto("/files/3301");
  await page.getByRole("link", { name: "Who wrote this?" }).click();
  await expect(page).toHaveURL(/\/investigations\/author\?file=3301$/);
  await expect(page.getByText("From the collection")).toBeVisible();
  await page.getByRole("button", { name: "Find likely authors" }).click();
  await expect(page.getByTestId("author-results")).toContainText("Jeff McFadden", {
    timeout: 30_000,
  });
  await page.goto("/files/713");
  await page.getByRole("link", { name: "Trace as a leak" }).click();
  await expect(page).toHaveURL(/\/investigations\/leak\?file=713$/);
  await expect(page.getByRole("button", { name: "Trace the leak" })).toBeEnabled();
});

test("clue fields show the chosen file's own values (#66)", async ({ page }) => {
  await login(page);
  await page.goto("/investigations/leak?file=2441");
  const title = page.getByLabel("Title");
  await expect(title).toHaveAccessibleDescription("In the file: A Tale of Ticks and Taq");
  await expect(title).toHaveValue("");
  await expect(page.getByText("In the file: map11")).toBeVisible();
  await page.goto("/investigations/author?file=2441");
  await expect(page.getByLabel("Organization")).toHaveAccessibleDescription(/In the file: nysdoh/i);
  await expect(page.getByLabel("Author", { exact: true })).toHaveCount(0);
});

test("investigation pages have no serious accessibility violations", async ({ page }) => {
  await login(page);
  for (const url of [
    "/investigations",
    "/investigations/leak",
    "/investigations/leak?file=2441",
    "/investigations/author",
    "/investigations/author?file=2441",
    "/investigations/footprint",
    "/investigations/tampering",
  ]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    expect(await axeSerious(page), url).toEqual([]);
  }
});
