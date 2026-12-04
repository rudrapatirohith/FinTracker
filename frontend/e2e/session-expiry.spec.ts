import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

async function registerAndSignIn(page: Page): Promise<void> {
  const email = `session-expiry-${randomUUID()}@example.test`;
  const password = `Expiry-Test-${randomUUID()}-Aa9!`;

  await page.goto("/signup");
  await expect(page.getByTestId("auth-form-ready")).toHaveAttribute("data-hydrated", "true");
  await page.getByLabel("Full Name").fill("Session Expiry E2E Customer");
  await page.locator("#signup-email").fill(email);
  await page.locator("#signup-password").fill(password);
  await page.locator("#confirm-password").fill(password);
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page.getByText(
    "Your account was created successfully. Please sign in with your new credentials."
  )).toBeVisible();

  await page.locator("#signin-email").fill(email);
  await page.locator("#signin-password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(/dashboard/, { timeout: 30_000 });
}

test(
  "expired refresh session restores the browser to the signed-out state",
  { tag: ["@full-stack", "@session-expiry"] },
  async ({ page }) => {
    test.setTimeout(60_000);
    await registerAndSignIn(page);
    await page.waitForLoadState("networkidle");

    // The dedicated CI job configures a 10-second refresh-session lifetime.
    // Read the actual HttpOnly cookie expiry so a refresh performed during
    // dashboard loading cannot make this test race against a hard-coded delay.
    const refreshCookie = (await page.context().cookies()).find(
      (cookie) => cookie.name === "fintracker_refresh_token"
    );
    expect(refreshCookie, "login should establish the backend-managed refresh cookie").toBeDefined();
    expect(refreshCookie!.expires).toBeGreaterThan(0);

    const remainingLifetime = refreshCookie!.expires * 1000 - Date.now();
    if (remainingLifetime > 0) {
      await page.waitForTimeout(remainingLifetime + 500);
    }

    // A full reload discards the in-memory access token. The provider must
    // attempt refresh, receive 401 for the expired server-side session, and
    // the protected dashboard must return the customer to the sign-in page.
    const refreshResponsePromise = page.waitForResponse((response) =>
      response.url().includes("/api/v1/auth/refresh")
      && response.request().method() === "POST"
    );
    await page.reload();
    const refreshResponse = await refreshResponsePromise;
    expect(refreshResponse.status()).toBe(401);
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    // The homepage is the signed-out landing page; follow its real sign-in link
    // and verify the authentication form is available again.
    await page.getByRole("link", { name: "Log in", exact: true }).first().click();
    await expect(page).toHaveURL(/login/);
    await expect(page.locator("#signin-email")).toBeVisible();
    await expect(page.locator("#signin-password")).toBeVisible();
  }
);
