#!/usr/bin/env node
/**
 * Simulated-user browser tool (Playwright over CDP). A persistent Chromium is started once with
 * `browser.cjs start`; every other call drives the same page like a person would and prints what is
 * visible. Every action is appended to $SIM_LOG (JSONL) with a timestamp, for counting steps.
 *   start | open <path> | click <visible text> | fill <field label> <value> | press <key> | read | links | stop
 */
const { chromium } = require("playwright");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const BASE = process.env.SIM_BASE_URL || "http://localhost:3200";
const PORT = Number(process.env.SIM_PORT || 9333);
const [cmd, ...args] = process.argv.slice(2);
const log = (entry) =>
  process.env.SIM_LOG &&
  fs.appendFileSync(
    process.env.SIM_LOG,
    JSON.stringify({ t: new Date().toISOString(), tool: "browser", cmd, args, ...entry }) + "\n",
  );

async function page() {
  const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const ctx = b.contexts()[0] || (await b.newContext());
  const p = ctx.pages()[0] || (await ctx.newPage());
  return { b, p };
}
async function show(p) {
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  // dialogs and popovers render outside <main>; round 4 personas could not see the command palette or the
  // workspace's search popover, so open ones are printed too
  const overlay = await p
    .locator('[role="dialog"]:visible, [data-radix-popper-content-wrapper]:visible')
    .allInnerTexts()
    .catch(() => []);
  const text = (
    (await p
      .locator("main")
      .innerText()
      .catch(() => p.locator("body").innerText())) +
    (overlay.length ? `\n\n[open dialog or popup]\n${overlay.join("\n---\n")}` : "")
  ).replace(/\n{3,}/g, "\n\n");
  console.log(
    `URL: ${p.url().replace(BASE, "")}\n${text.slice(0, 3500)}${text.length > 3500 ? "\n…(truncated)" : ""}`,
  );
}
(async () => {
  if (cmd === "start") {
    const exe = chromium.executablePath();
    const child = spawn(
      exe,
      [`--remote-debugging-port=${PORT}`, "--headless=new", "--no-sandbox", "about:blank"],
      { detached: true, stdio: "ignore" },
    );
    child.unref();
    await new Promise((r) => setTimeout(r, 2000));
    console.log("browser started");
    return;
  }
  if (cmd === "stop") {
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null);
    if (b) await b.close();
    console.log("stopped");
    return;
  }
  const { b, p } = await page();
  try {
    if (cmd === "open") await p.goto(BASE + (args[0] || "/"));
    else if (cmd === "click") {
      // a control whose name is exactly the text wins over the first text match (round 4: an intro sentence
      // containing "describe it" swallowed clicks meant for the "Describe it" tab)
      const name = args.join(" ");
      const control = p
        .getByRole("button", { name, exact: true })
        .or(p.getByRole("tab", { name, exact: true }))
        .or(p.getByRole("link", { name, exact: true }))
        .or(p.getByRole("option", { name, exact: true }))
        .or(p.getByRole("menuitem", { name, exact: true }));
      if (await control.count()) await control.first().click({ timeout: 8000 });
      else await p.getByText(name, { exact: false }).first().click({ timeout: 8000 });
    } else if (cmd === "fill")
      await p.getByLabel(args[0], { exact: false }).first().fill(args.slice(1).join(" "));
    else if (cmd === "press") await p.keyboard.press(args[0] || "Enter");
    else if (cmd === "links") {
      const links = await p
        .locator("nav a, main a")
        .evaluateAll((as) => as.map((a) => `${a.textContent.trim()} -> ${a.getAttribute("href")}`));
      console.log(links.slice(0, 120).join("\n"));
      log({ ok: true });
      return;
    } else if (cmd !== "read") throw new Error(`unknown command ${cmd}`);
    log({ ok: true });
    await show(p);
  } catch (e) {
    log({ ok: false, error: String(e.message).slice(0, 200) });
    console.log("ERROR: " + String(e.message).split("\n")[0]);
  } finally {
    // detach only; the browser keeps running for the next step
    b._connection?.close?.();
    process.exit(0);
  }
})();
