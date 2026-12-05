// Renders the report figures (HTML → PNG) at device scale 3, so they print sharply at 16 cm.
// Run: node report/figures/render.mjs [name ...]   (default: architecture-compact)
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const dir = path.dirname(fileURLToPath(import.meta.url));
const names = process.argv.slice(2).length ? process.argv.slice(2) : ["architecture-compact"];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 3 });
for (const name of names) {
  await page.goto(pathToFileURL(path.join(dir, `${name}.html`)).href);
  await page.locator(".wrap").screenshot({ path: path.join(dir, `${name}.png`) });
  console.log(`report/figures/${name}.png`);
}
await browser.close();
