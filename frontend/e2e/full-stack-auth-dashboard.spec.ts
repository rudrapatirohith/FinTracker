import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

async function confirmDelete(page: Page, title: string): Promise<void> {
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await confirmation.getByRole("button", { name: "Delete", exact: true }).click();
}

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
  // so this flow exercises both identity creation and session establishment.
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

async function verifyIncomeCrud(page: Page): Promise<void> {
  // Use authenticated client-side navigation so the in-memory access token is preserved.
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
  await confirmDelete(page, "Delete this income record?");
  await expect(page.getByText("Income deleted successfully!")).toBeVisible();
  await expect(page.locator("tr").filter({ hasText: source })).toHaveCount(0);
}

async function verifyLoanPaymentLifecycle(page: Page): Promise<void> {
  // Keep the same authenticated browser session while moving to loan management.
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

  // Overpayment must be rejected before a request can alter the ledger.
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
  await paymentRow.getByRole("button").last().click();
  await confirmDelete(page, "Delete this loan payment?");
  await expect(page.getByText("No payments recorded")).toBeVisible();
  await expect(page.getByText("₹1,000.00 remaining")).toBeVisible();

  // Loan deletion is explicit because it also removes associated payment history.
  await page.getByRole("button", { name: `Delete ${loanName}` }).click();
  await confirmDelete(page, "Delete this loan and its history?");
  await expect(page.getByText("No loans found")).toBeVisible();
}

test(
  "a customer can register, sign in, manage income, and reconcile loan payments",
  { tag: "@full-stack" },
  async ({ page }) => {
    test.setTimeout(120_000);
    await registerAndSignIn(page);
    await expect(
      page.getByText("Overview of your financial status and recent activity")
    ).toBeVisible();

    await stubExchangeRateProviders(page);
    await verifyIncomeCrud(page);
    await verifyLoanPaymentLifecycle(page);
  }
);


test(
  "an authenticated customer entering the public root URL is redirected to the dashboard",
  { tag: "@full-stack" },
  async ({ page }) => {
    test.setTimeout(60_000);
    await registerAndSignIn(page);

    // Simulate the customer typing the public site URL into the address bar.
    // A full document navigation discards the in-memory access token, so this
    // also proves that the HttpOnly refresh cookie restores the session first.
    await page.goto("/");

    await expect(page).toHaveURL(/dashboard(?:\/)?$/, { timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true })
    ).toBeVisible();
  }
);
