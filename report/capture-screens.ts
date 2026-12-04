/**
 * Captures the report's Appendix C screenshots (docs/screenshots/report-*.png) so their text prints at about
 * 10 pt: a 600 CSS px wide window at 2x, printed 16 cm wide, gives 14 px text ≈ 10.5 pt. Each figure is clipped to
 * the part of the page its caption describes.
 *
 *   pnpm --filter @sg/web exec next start -p 3200   (AUTH_MODE=none, the local graph loaded)
 *   pnpm tsx report/capture-screens.ts [--base http://localhost:3200]
 *
 * The leak summary comes from GPT when OPENAI_API_KEY is set and from the template otherwise; either is labelled.
 */
import { chromium, type Locator, type Page } from "@playwright/test";

const argv = process.argv.slice(2);
const base = argv.includes("--base") ? argv[argv.indexOf("--base") + 1]! : "http://localhost:3200";
const WIDTH = 600;
const MAX_HEIGHT = 860; // 860/600 × 16 cm ≈ 23 cm, which leaves room for the caption on an A4 page

async function shoot(page: Page, file: string, top: Locator, bottom: Locator = top) {
  const a = (await top.boundingBox())!;
  const b = (await bottom.boundingBox())!;
  const y = Math.max(0, a.y - 8);
  const height = Math.min(MAX_HEIGHT, b.y + b.height + 8 - y);
  await page.screenshot({ path: `docs/screenshots/${file}`, clip: { x: 0, y, width: WIDTH, height }, fullPage: true });
  console.log(`docs/screenshots/${file}: ${WIDTH}×${Math.round(height)} CSS px`);
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: WIDTH, height: 1000 },
  deviceScaleFactor: 2,
  colorScheme: "light",
  reducedMotion: "reduce",
});
const page = await context.newPage();

// C1: Overview — the collection in numbers and the first chart
await page.goto(`${base}/`);
await page.getByTestId("kpis").waitFor();
await page.waitForLoadState("networkidle");
await shoot(page, "report-overview.png", page.getByRole("heading", { name: "Collection in numbers" }), page.getByTestId("bar-chart").first());

// C2: link analysis around one file, with its details
await page.goto(`${base}/graph?node=file:2441`);
await page.getByTestId("graph-stats").filter({ hasText: /[1-9]\d* items/ }).waitFor({ timeout: 30_000 });
await page.waitForTimeout(2500); // let the layout settle
await shoot(page, "report-graph.png", page.getByRole("button", { name: "Add", exact: true }), page.getByText(/^Click to select/));

// C3: a leaked copy described by its metadata
await page.goto(`${base}/investigations/leak`);
await page.getByRole("tab", { name: "Describe it" }).click();
await page.getByRole("button", { name: "Describe the leaked copy" }).click();
await page.getByLabel("Title").fill("Exploration Spiral Acquisition Strategy final");
await page.getByLabel("Organization").fill("ESMD");
await page.getByLabel("Software").fill("Microsoft PowerPoint");
await page.getByRole("button", { name: "Trace the leak" }).click();
await page.getByTestId("leak-sources").filter({ hasText: "000727.ppt" }).waitFor({ timeout: 60_000 });
await page.waitForLoadState("networkidle");
await shoot(page, "report-leak-trace.png", page.getByTestId("leak-results"));

await browser.close();
