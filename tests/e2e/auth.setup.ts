import { expect, test as setup } from "@playwright/test";

export const STATE = "tests/e2e/.auth/e2e.json";

/** Logs in once and saves the session; every other test starts signed in (the login form is rate-limited). */
setup("sign in", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("user").fill("e2e");
  await page.getByLabel("password").fill("e2e-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.context().storageState({ path: STATE });
});
