import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const MAILPIT_API = "http://127.0.0.1:8025/api/v1";

async function createAccount(page: Page): Promise<{ email: string; password: string }> {
  const email = `password-recovery-${randomUUID()}@example.test`;
  const password = `Initial-${randomUUID()}-Aa9!`;

  await page.goto("/signup");
  await expect(page.getByTestId("auth-form-ready")).toHaveAttribute("data-hydrated", "true");
  await page.getByLabel("Full Name").fill("Password Recovery E2E Customer");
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
  return { email, password };
}

async function waitForResetEmail(page: Page, email: string): Promise<string> {
  let messageId: string | null = null;
  await expect.poll(async () => {
    const response = await page.request.get(`${MAILPIT_API}/messages`);
    if (!response.ok()) return null;
    const payload = await response.json() as {
      messages?: Array<{ ID: string; To?: Array<{ Address: string }> }>;
    };
    messageId = payload.messages?.find((message) =>
      message.To?.some((recipient) => recipient.Address.toLowerCase() === email.toLowerCase())
    )?.ID ?? null;
    return messageId;
  }, { timeout: 20_000, message: "password reset email should arrive in the local SMTP capture" })
    .not.toBeNull();

  const response = await page.request.get(`${MAILPIT_API}/message/${messageId}`);
  expect(response.ok()).toBeTruthy();
  const message = await response.json() as { Text?: string; HTML?: string };
  const body = [message.Text ?? "", message.HTML ?? ""].join("\n");
  const resetUrlPrefix = "http://127.0.0.1:3000/auth/reset-password?token=";
  const linkStart = body.indexOf(resetUrlPrefix);
  expect(linkStart, "email should contain the configured one-time frontend reset link").toBeGreaterThanOrEqual(0);
  const token = body.slice(linkStart + resetUrlPrefix.length).match(/^[A-Za-z0-9_-]+/)?.[0];
  expect(token, "reset email should contain a URL-safe one-time token").toBeTruthy();
  return `${resetUrlPrefix}${token}`;
}

test(
  "customer can reset a password from a real email and the old refresh session is revoked",
  { tag: "@full-stack" },
  async ({ page }) => {
    test.setTimeout(120_000);
    const { email, password: oldPassword } = await createAccount(page);
    const newPassword = `Recovered-${randomUUID()}-Bb8!`;

    // Request the reset through the actual frontend form and Core API.
    await page.goto("/auth/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText(
      "If an account exists for this email, a reset link will be sent shortly. Check your inbox."
    )).toBeVisible();

    // Read the message from Mailpit, a local SMTP server—not a mocked mail sender.
    const resetLink = await waitForResetEmail(page, email);
    await page.goto(resetLink);
    await expect(page.getByText("Choose a new password", { exact: true })).toBeVisible();
    await page.getByLabel("New password").fill(newPassword);
    await page.getByLabel("Confirm password").fill(newPassword);
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByText("Your password has been updated. You can now sign in.")).toBeVisible();

    // The browser still has its old HttpOnly refresh cookie. The server must
    // reject it because password recovery revokes every active refresh session.
    const refreshStatus = await page.evaluate(async () => {
      const csrfResponse = await fetch("/api/v1/auth/csrf", {
        credentials: "include",
        cache: "no-store",
      });
      if (!csrfResponse.ok) return csrfResponse.status;
      const csrf = await csrfResponse.json() as { token: string; headerName: string };
      const refreshResponse = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        credentials: "include",
        headers: { [csrf.headerName]: csrf.token },
      });
      return refreshResponse.status;
    });
    expect(refreshStatus).toBe(401);

    // The old password no longer authenticates; the newly selected password does.
    await page.goto("/login");
    await page.locator("#signin-email").fill(email);
    await page.locator("#signin-password").fill(oldPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByText(/Invalid email or password|Bad credentials/i)).toBeVisible();

    await page.locator("#signin-password").fill(newPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/dashboard/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  }
);
