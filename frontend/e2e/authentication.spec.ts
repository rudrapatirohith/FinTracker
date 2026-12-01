import { expect, test } from "@playwright/test";

test("registration shows a clear validation error when passwords do not match", async ({
  page,
}) => {
  await page.goto("/signup");

  await page.getByLabel("Full Name").fill("FinTracker Test User");
  await page.locator("#signup-email").fill("signup-check@example.test");
  await page.locator("#signup-password").fill("StrongPassword123!");
  await page.locator("#confirm-password").fill("DifferentPassword123!");

  await page.getByRole("button", { name: "Create Account" }).click();

  await expect(page.getByText("Passwords do not match.")).toBeVisible();
});

test("login presents the backend authentication error to the user", async ({
  page,
}) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "http://127.0.0.1:3000",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers":
      "Content-Type, X-XSRF-TOKEN, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };

  await page.route("http://127.0.0.1:8080/api/v1/**", async (route) => {
    const request = route.request();
    const url = request.url();

    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }

    if (url.endsWith("/api/v1/auth/csrf")) {
      await route.fulfill({
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token: "e2e-csrf-token",
          headerName: "X-XSRF-TOKEN",
        }),
      });
      return;
    }

    if (url.endsWith("/api/v1/auth/login")) {
      await route.fulfill({
        status: 401,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/problem+json",
        },
        body: JSON.stringify({
          title: "Authentication failed",
          detail: "Invalid email or password.",
          status: 401,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 404,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/problem+json",
      },
      body: JSON.stringify({
        title: "Not found",
        detail: "The requested test endpoint was not found.",
        status: 404,
      }),
    });
  });

  await page.goto("/login");
  await page.locator("#signin-email").fill("invalid@example.test");
  await page.locator("#signin-password").fill("IncorrectPassword123!");
  await page.getByRole("button", { name: "Sign In" }).click();

  await expect(page.getByText("Invalid email or password.")).toBeVisible();
});
