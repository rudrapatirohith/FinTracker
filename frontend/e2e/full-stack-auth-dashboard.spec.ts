import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test(
  "a new customer can register, sign in, and load their dashboard",
  { tag: "@full-stack" },
  async ({ page }) => {
  const email = `e2e-${randomUUID()}@example.test`;
  // Use a unique, non-reusable test credential for every isolated CI run.
  const password = [randomUUID(), randomUUID().toUpperCase()].join("-");

  await page.goto("/signup");

  await page.getByLabel("Full Name").fill("FinTracker E2E Customer");
  await page.locator("#signup-email").fill(email);
  await page.locator("#signup-password").fill(password);
  await page.locator("#confirm-password").fill(password);
  await page.getByRole("button", { name: "Create Account" }).click();

  await expect(
    page.getByText(
      "Your account was created successfully. Please sign in with your new credentials."
    )
  ).toBeVisible();

  // Registration intentionally does not create a session. Sign in explicitly
  // so this test covers both backend identity workflows and session creation.
  await page.locator("#signin-email").fill(email);
  await page.locator("#signin-password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();

  await expect(page).toHaveURL(/\/dashboard(?:\/)?$/, { timeout: 30_000 });
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true })
  ).toBeVisible();

  // The dashboard performs real, authenticated, owner-scoped reads. A new
  // account should load successfully even when it has no financial records.
  await expect(
    page.getByText("Overview of your financial status and recent activity")
  ).toBeVisible();
  }
);
