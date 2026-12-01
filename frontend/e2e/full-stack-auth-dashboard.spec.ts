import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

async function registerAndSignIn(page: Page): Promise<void> {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = [randomUUID(), randomUUID().toUpperCase()].join("-");

  await page.goto("/signup");
  // Wait for the client-side auth form and Next router to hydrate before interaction.
  await expect(page.getByTestId("auth-form-ready")).toHaveAttribute("data-hydrated", "true");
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
  // so this helper exercises both identity creation and session establishment.
  await page.locator("#signin-email").fill(email);
  await page.locator("#signin-password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();

  await expect(page).toHaveURL(/\/dashboard(?:\/)?$/, { timeout: 30_000 });
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true })
  ).toBeVisible();
}

async function stubExchangeRateProviders(page: Page): Promise<void> {
  // Keep the E2E suite deterministic and independent of external FX providers.
  await page.route("https://api.exchangerate-api.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ rates: { INR: 83.25 } }),
    });
  });

  await page.route("https://api.frankfurter.dev/**", async (route) => {
    const requestedDate = new URL(route.request().url()).searchParams.get("date");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        base: "USD",
        quote: "INR",
        date: requestedDate ?? new Date().toISOString().slice(0, 10),
        rate: 83.25,
      }),
    });
  });
}

test(
  "a new customer can register, sign in, and load their dashboard",
  { tag: "@full-stack" },
  async ({ page }) => {
    await registerAndSignIn(page);

    // The dashboard performs real, authenticated, owner-scoped reads. A new
    // account should load successfully even when it has no financial records.
    await expect(
      page.getByText("Overview of your financial status and recent activity")
    ).toBeVisible();
  }
);

test(
  "a customer can create, edit, and delete an income record",
  { tag: "@full-stack" },
  async ({ page }) => {
    await registerAndSignIn(page);
    await stubExchangeRateProviders(page);
    // Use the authenticated client-side navigation so the in-memory access token is preserved.
    await page.getByRole("link", { name: "Income", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Income Management", exact: true })
    ).toBeVisible();

    const source = `E2E salary ${randomUUID()}`;
    await page.getByRole("button", { name: "Add Income", exact: true }).click();

    let dialog = page.getByRole("dialog");
    await dialog.locator("#source").fill(source);
    await dialog.locator("#amount").fill("1500");
    await dialog.locator("#exchange_rate").fill("83.25");
    await dialog.getByRole("button", { name: "Add Income", exact: true }).click();

    await expect(page.getByText("Income added successfully!")).toBeVisible();
    let incomeRow = page.locator("tr").filter({ hasText: source });
    await expect(incomeRow).toBeVisible();

    await incomeRow.getByRole("button").first().click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Edit Income" })).toBeVisible();
    await dialog.locator("#amount").fill("1750");
    await dialog.getByRole("button", { name: "Update Income", exact: true }).click();

    await expect(page.getByText("Income updated successfully!")).toBeVisible();
    incomeRow = page.locator("tr").filter({ hasText: source });
    await expect(incomeRow).toContainText("1,750.00");

    await incomeRow.getByRole("button").last().click();
    await expect(page.getByText("Income deleted successfully!")).toBeVisible();
    await expect(page.locator("tr").filter({ hasText: source })).toHaveCount(0);
  }
);

test(
  "loan payments update principal balance correctly and can be edited or reversed",
  { tag: "@full-stack" },
  async ({ page }) => {
    await registerAndSignIn(page);
    await stubExchangeRateProviders(page);
    // Preserve the in-memory session while navigating between protected routes.
    await page.getByRole("link", { name: "Loan Management", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Loan Management", exact: true })
    ).toBeVisible();
    await page.getByRole("button", { name: "₹ INR" }).click();

    const loanName = `E2E loan ${randomUUID()}`;
    await page.getByRole("button", { name: "Add Loan", exact: true }).click();

    let dialog = page.getByRole("dialog");
    await dialog.locator("#loan_name").fill(loanName);
    await dialog.locator("#principal_amount").fill("1000");
    await dialog.locator("#loan_exchange_rate").fill("83.25");
    await dialog.locator("#interest_rate").fill("5");
    await dialog.getByRole("button", { name: "Add Loan", exact: true }).click();

    await expect(page.getByText("Loan added successfully!")).toBeVisible();
    await expect(page.getByText("₹1,000.00 remaining")).toBeVisible();

    await page.getByRole("button", { name: "Record Payment", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: new RegExp(loanName) }).click();

    // Overpayment must be rejected in the UI before a request can alter the ledger.
    await dialog.locator("#principal_amount").fill("1200");
    await dialog.locator("#interest_amount").fill("0");
    await expect(dialog.locator("#total_amount")).toHaveValue("1200");
    await dialog.getByRole("button", { name: "Record Payment", exact: true }).click();
    await expect(
      dialog.getByText(/Principal payment cannot exceed the remaining loan balance/)
    ).toBeVisible();

    // Only the principal portion reduces the outstanding loan balance.
    await dialog.locator("#principal_amount").fill("200");
    await dialog.locator("#interest_amount").fill("20");
    await expect(dialog.locator("#total_amount")).toHaveValue("220");
    await dialog.getByRole("button", { name: "Record Payment", exact: true }).click();

    await expect(page.getByText("Payment recorded successfully!")).toBeVisible();
    await expect(page.getByText("₹800.00 remaining")).toBeVisible();

    let paymentRow = page.locator("tr").filter({ hasText: loanName });
    await expect(paymentRow).toBeVisible();

    // Editing a payment applies only the principal difference to the loan balance.
    await paymentRow.getByRole("button").first().click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Edit Payment" })).toBeVisible();
    await dialog.locator("#edit_principal_amount").fill("300");
    await dialog.locator("#edit_interest_amount").fill("25");
    await expect(dialog.locator("#edit_total_amount")).toHaveValue("325");
    await dialog.getByRole("button", { name: "Update Payment", exact: true }).click();

    await expect(page.getByText("Payment updated successfully!")).toBeVisible();
    await expect(page.getByText("₹700.00 remaining")).toBeVisible();

    // Deleting the payment must reverse the principal reduction atomically.
    paymentRow = page.locator("tr").filter({ hasText: loanName });
    page.once("dialog", (confirmation) => confirmation.accept());
    await paymentRow.getByRole("button").last().click();
    await expect(page.getByText("No payments recorded")).toBeVisible();
    await expect(page.getByText("₹1,000.00 remaining")).toBeVisible();

    // Loan deletion is explicit because it also removes associated payment history.
    page.once("dialog", (confirmation) => confirmation.accept());
    await page.getByRole("button", { name: `Delete ${loanName}` }).click();
    await expect(page.getByText("No loans found")).toBeVisible();
  }
);
