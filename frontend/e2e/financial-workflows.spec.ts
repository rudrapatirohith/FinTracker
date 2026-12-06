import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

async function confirmDelete(page: Page, title: string): Promise<void> {
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await confirmation.getByRole("button", { name: "Delete", exact: true }).click();
}

async function registerAndSignIn(page: Page): Promise<void> {
  const email = `workflow-${randomUUID()}@example.test`;
  const password = [randomUUID(), randomUUID().toUpperCase()].join("-");

  await page.goto("/signup");
  await expect(page.getByTestId("auth-form-ready")).toHaveAttribute("data-hydrated", "true");
  await page.getByLabel("Full Name").fill("FinTracker Workflow Customer");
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
  await expect(page).toHaveURL(/\/dashboard(?:\/)?$/, { timeout: 30_000 });
}

async function stubExchangeRateProviders(page: Page): Promise<void> {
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
  "customer can create, edit, and delete expenses and transfers, then settle a scheduled payment",
  { tag: "@full-stack" },
  async ({ page }) => {
    test.setTimeout(150_000);
    await registerAndSignIn(page);
    await stubExchangeRateProviders(page);

    // Expense workflow: create, edit, and delete a record through the real Core API.
    await page.getByRole("link", { name: "Expense Tracker", exact: true }).click();
    await expect(page.getByText("No expenses recorded")).toBeVisible();

    const expenseDescription = `Workflow groceries ${randomUUID()}`;
    await page.getByRole("button", { name: "Add Expense", exact: true }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Amount").fill("125.50");
    await dialog.getByLabel("USD/INR reference rate *").fill("83.25");
    await dialog.getByLabel("Description (Optional)").fill(expenseDescription);
    await dialog.getByRole("button", { name: "Add Expense", exact: true }).click();

    const expenseRow = page.locator("tr").filter({ hasText: expenseDescription });
    await expect(expenseRow).toBeVisible();
    await expect(expenseRow).toContainText("125.50");

    await expenseRow.getByRole("button", { name: `Edit expense: ${expenseDescription}` }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Edit Expense" })).toBeVisible();
    await dialog.locator("#edit-expense-amount").fill("130.75");
    await dialog.locator("#edit-expense-category").click();
    await page.getByRole("option", { name: "Groceries", exact: true }).click();
    await dialog.getByRole("button", { name: "Save Changes", exact: true }).click();

    await expect(expenseRow).toContainText("130.75");
    await expect(expenseRow).toContainText("Groceries");

    await expenseRow.getByRole("button", { name: `Delete expense: ${expenseDescription}` }).click();
    await confirmDelete(page, "Delete this expense?");
    await expect(page.locator("tr").filter({ hasText: expenseDescription })).toHaveCount(0);

    // Transfer workflow: save both the transfer quote and the historical USD/INR rate.
    await page.getByRole("link", { name: "Transfers", exact: true }).click();
    await expect(page.getByText("No transfers recorded")).toBeVisible();

    const recipient = `Workflow recipient ${randomUUID()}`;
    await page.getByRole("button", { name: "Add Transfer", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.locator("#recipientName").fill(recipient);
    await dialog.locator("#amountSent").fill("100");
    await dialog.locator("#exchangeRate").fill("83.25");
    await dialog.locator("#usdToInrRate").fill("83.25");
    await dialog.locator("#amountReceived").fill("8325");
    await dialog.getByRole("button", { name: "Add Transfer", exact: true }).click();

    await expect(page.getByText("Transfer added successfully!")).toBeVisible();
    let transferRow = page.locator("tr").filter({ hasText: recipient });
    await expect(transferRow).toBeVisible();

    await transferRow.getByRole("button").first().click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Edit Transfer" })).toBeVisible();
    await dialog.locator("#amountReceived").fill("8400");
    await dialog.getByRole("button", { name: "Update Transfer", exact: true }).click();
    await expect(page.getByText("Transfer updated successfully!")).toBeVisible();
    transferRow = page.locator("tr").filter({ hasText: recipient });
    await expect(transferRow).toContainText("8,400");

    await transferRow.getByRole("button").last().click();
    await confirmDelete(page, "Delete this international transfer?");
    await expect(page.getByText("Transfer deleted successfully!")).toBeVisible();
    await expect(page.locator("tr").filter({ hasText: recipient })).toHaveCount(0);

    // Scheduled-payment workflow: create, mark paid, edit, and delete.
    await page.getByRole("link", { name: "Payments", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Scheduled Payments" })).toBeVisible();
    await expect(page.getByText("No payments scheduled")).toBeVisible();

    const paymentName = `Workflow utility bill ${randomUUID()}`;
    await page.getByRole("button", { name: "Schedule Payment", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.locator("#paymentName").fill(paymentName);
    await dialog.locator("#amount").fill("80");
    await dialog.locator("#payment_exchange_rate").fill("83.25");

    // Use a future date so the date-only payment is still in the Pending state.
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    await dialog.getByTestId("payment-due-date-trigger").click();
    await page.locator(`[data-day="${tomorrow.toLocaleDateString("en-US")}"]`).click();
    await dialog.getByRole("button", { name: "Schedule Payment", exact: true }).click();

    let paymentRow = page.locator("tr").filter({ hasText: paymentName });
    await expect(paymentRow).toBeVisible();
    await expect(paymentRow).toContainText("Pending");

    // The first row action is the mark-paid operation while status is pending.
    await paymentRow.getByRole("button").first().click();
    await expect(paymentRow).toContainText("Paid");

    // After settlement, the remaining first action is edit.
    await paymentRow.getByRole("button").first().click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Edit Payment" })).toBeVisible();
    await dialog.locator("#amount").fill("85");
    await dialog.getByRole("button", { name: "Update Payment", exact: true }).click();

    paymentRow = page.locator("tr").filter({ hasText: paymentName });
    await expect(paymentRow).toContainText("85");

    await paymentRow.getByRole("button").last().click();
    await confirmDelete(page, "Delete this scheduled payment?");
    await expect(page.locator("tr").filter({ hasText: paymentName })).toHaveCount(0);
  }
);


test(
  "customer can navigate reporting workspaces, export a report, and update profile settings",
  { tag: "@full-stack" },
  async ({ page }) => {
    test.setTimeout(120_000);
    await registerAndSignIn(page);
    await stubExchangeRateProviders(page);

    await page.getByRole("link", { name: "Transaction History", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Transaction History" })).toBeVisible();
    await expect(page.getByText("No transactions found")).toBeVisible();

    await page.getByRole("link", { name: "Analytics", exact: true }).click();
    await expect(page.getByRole("heading", { name: "See the shape of your money." })).toBeVisible();
    await expect(page.getByText("Where your money moves")).toBeVisible();

    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Export Reports" }).first()).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Report", exact: true }).first().click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^fintracker-report-\d{4}-\d{2}-\d{2}\.csv$/);

    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    const fullName = page.getByLabel("Full Name");
    await fullName.fill("Updated E2E Customer");
    await page.getByRole("button", { name: "Save Changes", exact: true }).click();
    await expect(page.getByText("Profile settings saved successfully!")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Full Name")).toHaveValue("Updated E2E Customer");
  }
);


test(
  "display currency preference persists without mutating financial records",
  { tag: "@full-stack" },
  async ({ page }) => {
    test.setTimeout(90_000);
    await registerAndSignIn(page);

    const financialMutations: string[] = [];
    page.on("request", (request) => {
      const method = request.method();
      const url = request.url();
      if (["POST", "PUT", "PATCH", "DELETE"].includes(method)
        && /\/api\/v1\/(income|monthly-expenses|loans|loan-payments|international-transfers|scheduled-payments|transactions)/.test(url)) {
        financialMutations.push(`${method} ${url}`);
      }
    });

    const inrButton = page.getByRole("button", { name: /INR/ });
    await inrButton.click();
    await expect(inrButton).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /USD/ })).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => page.evaluate(() =>
      Object.entries(window.localStorage).some(([key, value]) =>
        key.startsWith("fintracker:display-currency:") && value === "INR",
      ),
    )).toBe(true);

    await page.reload();
    await expect(page.getByRole("button", { name: /INR/ })).toHaveAttribute("aria-pressed", "true");
    expect(financialMutations).toEqual([]);
  }
);


test(
  "customer can filter real persisted financial records in transaction history",
  { tag: "@full-stack" },
  async ({ page }) => {
    test.setTimeout(120_000);
    await registerAndSignIn(page);
    await stubExchangeRateProviders(page);

    const searchableNote = `history-search-${randomUUID()}`;
    await page.getByRole("link", { name: "Expense Tracker", exact: true }).click();
    await page.getByRole("button", { name: "Add Expense", exact: true }).click();

    const dialog = page.getByRole("dialog");
    // Match the actual Expense Management form: category is a Select,
    // amount is labelled "Amount", and the description is persisted as notes.
    await dialog.getByLabel("Category").click();
    await page.getByRole("option", { name: "Food & Dining", exact: true }).click();
    await dialog.getByLabel("Amount").fill("64.50");
    await dialog.getByLabel("Description (Optional)").fill(searchableNote);
    await dialog.getByRole("button", { name: "Add Expense", exact: true }).click();

    const expenseRow = page.locator("tr").filter({ hasText: searchableNote });
    await expect(expenseRow).toBeVisible();

    // History reads the canonical expense row from Core API/PostgreSQL.
    // This verifies the persisted record crosses the reporting aggregation boundary.
    await page.getByRole("link", { name: "Transaction History", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Transaction History" })).toBeVisible();
    const historyRow = page.locator("tr").filter({ hasText: searchableNote });
    await expect(historyRow).toBeVisible();
    await expect(historyRow).toContainText("Food & Dining");

    await page.getByLabel("Search").fill(searchableNote);
    await expect(historyRow).toBeVisible();
    await expect(page.getByText(/1 matching transaction/)).toBeVisible();

    // Category filtering is applied to the same real record, not a mocked response.
    await page.getByRole("combobox").nth(1).click();
    await page.getByRole("option", { name: "Food & Dining", exact: true }).click();
    await expect(historyRow).toBeVisible();
    await expect(page.getByText(/1 matching transaction/)).toBeVisible();

    await page.getByRole("button", { name: "Clear Filters" }).click();
    await expect(page.locator("tr").filter({ hasText: searchableNote })).toBeVisible();

    // Analytics must aggregate the same persisted expense into its category view.
    await page.getByRole("link", { name: "Analytics", exact: true }).click();
    await expect(page.getByRole("heading", { name: "See the shape of your money." })).toBeVisible();
    await expect(page.getByText("Food & Dining", { exact: true })).toBeVisible();
    // Match the category breakdown metric exactly; the broader "1 record"
    // expression also matches the page-level "1 recorded events" summary.
    await expect(page.getByText("100.0% · 1 record", { exact: true })).toBeVisible();
  }
);


test(
  "date-only financial records retain the selected calendar day in a negative UTC timezone",
  { tag: "@full-stack" },
  async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ timezoneId: "America/Los_Angeles" });
    const page = await context.newPage();

    try {
      await registerAndSignIn(page);
      await stubExchangeRateProviders(page);
      await page.goto("/dashboard/income");
      await expect(page.getByText("Income Management", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Add Income", exact: true }).click();

      const dialog = page.getByRole("dialog");
      const source = `Timezone regression salary ${randomUUID()}`;
      await dialog.getByLabel("Income Source *").fill(source);
      await dialog.getByLabel("Amount *").fill("2500");
      await dialog.getByLabel("USD/INR reference rate *").fill("83.25");
      await dialog.getByLabel("Date *").fill("2026-09-30");

      const createResponsePromise = page.waitForResponse((response) =>
        response.url().includes("/api/v1/income")
        && response.request().method() === "POST",
      );
      await dialog.getByRole("button", { name: /^Add Income$/ }).click();
      const createResponse = await createResponsePromise;
      expect(createResponse.ok()).toBeTruthy();
      expect((await createResponse.json()).date).toBe("2026-09-30");

      const incomeRow = page.locator("tr").filter({ hasText: source });
      await expect(incomeRow).toContainText("Sep 30, 2026");

      // History must render the same persisted LocalDate and include both
      // inclusive date-filter boundaries for the selected calendar day.
      await page.goto("/dashboard/history");
      const historyRow = page.locator("tr").filter({ hasText: source });
      await expect(historyRow).toContainText("Sep 30, 2026");

      // The calendar opens on the current month (December 2026 in CI).
      // Navigate to September explicitly before choosing the historical date.
      await page.getByRole("button", { name: "Pick a date" }).nth(0).click();
      const openCalendar = page.locator('[role="dialog"][data-state="open"]');
      const previousMonthButton = openCalendar.getByRole("button", { name: "Go to the Previous Month" });
      for (let month = 0; month < 3; month += 1) {
        await previousMonthButton.click();
      }
      await expect(openCalendar.getByText("September 2026", { exact: true })).toBeVisible();
      await openCalendar.locator('[data-day="9/30/2026"]').click();

      // Once the From date is selected, the remaining "Pick a date" control
      // belongs to the To filter. Scope calendar controls to its open dialog.
      await page.getByRole("button", { name: "Pick a date" }).click();
      const openToCalendar = page.locator('[role="dialog"][data-state="open"]');
      const previousToMonthButton = openToCalendar.getByRole("button", { name: "Go to the Previous Month" });
      for (let month = 0; month < 3; month += 1) {
        await previousToMonthButton.click();
      }
      await expect(openToCalendar.getByText("September 2026", { exact: true })).toBeVisible();
      await openToCalendar.locator('[data-day="9/30/2026"]').click();
      await expect(historyRow).toBeVisible();
      await expect(page.getByText(/1 matching transaction/)).toBeVisible();
    } finally {
      await context.close();
    }
  },
);
