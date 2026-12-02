import { expect, type Page } from "@playwright/test";

/** Tests start with the saved session (auth.setup.ts); this opens the app and checks we are signed in. */
export async function login(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
}

export const signedOut = { storageState: { cookies: [], origins: [] } };
