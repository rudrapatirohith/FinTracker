import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MonthlyExpenseTracker from "@/components/dashboard/monthly-expense-tracker";
import ExpenseTrackerPage from "@/app/dashboard/expenses/page";
import LoanTracker from "@/components/dashboard/loan-tracker";
import InternationalTransfers from "@/components/dashboard/international-transfers";

const mocks = vi.hoisted(() => ({
  apiGetAllPages: vi.fn(),
  apiRequest: vi.fn(),
  getCurrentExchangeRate: vi.fn(),
  getHistoricalExchangeRate: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "workspace-test-token" }),
}));

vi.mock("@/components/dashboard/currency-display-provider", () => ({
  useDisplayCurrency: () => ({ displayCurrency: "USD", setDisplayCurrency: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  API: {
    monthlyExpenses: "/api/v1/monthly-expenses",
    loans: "/api/v1/loans",
    transfers: "/api/v1/international-transfers",
  },
  apiGetAllPages: mocks.apiGetAllPages,
  apiRequest: mocks.apiRequest,
}));

vi.mock("@/lib/utils", () => ({
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  formatUSD: (amount: number) => `$${amount.toFixed(2)}`,
  formatINR: (amount: number) => `₹${amount.toFixed(2)}`,
  calculateINREquivalent: (amount: number, rate: number) => amount * rate,
  getCurrentExchangeRate: mocks.getCurrentExchangeRate,
  getHistoricalExchangeRate: mocks.getHistoricalExchangeRate,
  isValidExchangeRate: (rate: number) => Number.isFinite(rate) && rate > 1 && rate < 200,
  roundCurrencyAmount: (amount: number) => Math.round(amount * 100) / 100,
  aggregateFinancialAmounts: (records: Array<{ amount: number }>) => ({
    total: records.reduce((total, record) => total + record.amount, 0),
    convertedCount: records.length,
    unavailableCount: 0,
  }),
  formatFinancialAmount: (record: { amount: number }) => `${record.amount.toFixed(2)}`,
  formatDate: (date: string) => date,
  formatDateOnly: (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  },
  getTodayDateString: () => "2026-12-04",
  formatCurrencyAmount: (amount: number) => `$${amount.toFixed(2)}`,
}));

describe("financial workspace components", () => {
  beforeEach(() => {
    mocks.apiGetAllPages.mockReset();
    mocks.apiRequest.mockReset();
    mocks.getCurrentExchangeRate.mockReset();
    mocks.getHistoricalExchangeRate.mockReset();
    mocks.apiGetAllPages.mockResolvedValue([]);
    mocks.apiRequest.mockResolvedValue({});
    mocks.getCurrentExchangeRate.mockResolvedValue(83.25);
    mocks.getHistoricalExchangeRate.mockResolvedValue({
      requestedDate: "2026-01-10", rateDate: "2026-01-09", rate: 83.25,
    });
  });

  it("renders monthly-expense loading failures as an actionable page error", async () => {
    mocks.apiGetAllPages.mockRejectedValueOnce(new Error("Expense service unavailable."));
    render(<MonthlyExpenseTracker />);

    expect(await screen.findByText("Expense service unavailable.")).toBeInTheDocument();
    expect(mocks.apiGetAllPages).toHaveBeenCalledWith(
      "/api/v1/monthly-expenses?sort=expenseDate,desc",
      "workspace-test-token",
    );
  });

  it("renders loan and payment loading failures without presenting a false empty ledger", async () => {
    mocks.apiGetAllPages.mockRejectedValueOnce(new Error("Loan service unavailable."));
    render(<LoanTracker />);

    expect(await screen.findByText("Loan service unavailable.")).toBeInTheDocument();
    expect(mocks.apiGetAllPages).toHaveBeenCalledWith(
      "/api/v1/loans?sort=createdAt,desc",
      "workspace-test-token",
    );
  });

  it("renders transfer loading failures and retains the authenticated API boundary", async () => {
    mocks.apiGetAllPages.mockRejectedValueOnce(new Error("Transfer service unavailable."));
    render(<InternationalTransfers />);

    expect(await screen.findByText("Transfer service unavailable.")).toBeInTheDocument();
    expect(mocks.apiGetAllPages).toHaveBeenCalledWith(
      "/api/v1/international-transfers?sort=transferDate,desc",
      "workspace-test-token",
    );
  });

  it("renders empty states after a successful empty response rather than an error", async () => {
    render(<MonthlyExpenseTracker />);
    expect(await screen.findByText("No expenses recorded")).toBeInTheDocument();
  });

  it("requires an in-app confirmation before deleting an expense", async () => {
    const user = userEvent.setup();
    const now = new Date();
    const expenseDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "expense-confirm-1",
      expenseName: "Coffee shop",
      amount: 12,
      currency: "USD",
      expenseDate,
      category: "Food & Dining",
      notes: "Coffee shop",
      createdAt: new Date().toISOString(),
      exchangeRate: 83.25,
      inrEquivalent: 999,
    }]);
    render(<ExpenseTrackerPage />);

    const row = await screen.findByRole("row", { name: /Coffee shop/ });
    await user.click(within(row).getByRole("button", { name: /Delete expense/ }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(mocks.apiRequest).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/monthly-expenses/expense-confirm-1",
      "workspace-test-token",
      { method: "DELETE" },
    ));
  });

  it("creates an INR expense and sends its amount as the historical INR equivalent", async () => {
    const user = userEvent.setup();
    render(<MonthlyExpenseTracker />);

    await screen.findByText("No expenses recorded");
    await user.click(screen.getByRole("button", { name: "Add Expense" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Expense Name *"), "Groceries");
    await user.type(within(dialog).getByLabelText("Amount *"), "125.50");
    await user.click(within(dialog).getByRole("button", { name: /^Add Expense$/ }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/monthly-expenses",
      "workspace-test-token",
      expect.objectContaining({ method: "POST" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      expenseName: "Groceries",
      amount: 125.5,
      currency: "INR",
      exchangeRate: null,
      inrEquivalent: 125.5,
    });
    expect(await screen.findByText("Expense added successfully!")).toBeInTheDocument();
  });

  it("rejects a transfer with an invalid exchange rate before making an API mutation", async () => {
    const user = (await import("@testing-library/user-event")).default.setup();
    render(<InternationalTransfers />);

    await screen.findByText("No transfers recorded");
    await user.click(screen.getByRole("button", { name: "Add Transfer" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Recipient Name *"), "Test Recipient");
    await user.clear(within(dialog).getByLabelText("Amount Sent (USD) *"));
    await user.type(within(dialog).getByLabelText("Amount Sent (USD) *"), "100");
    await user.clear(within(dialog).getByLabelText(/Exchange Rate/));
    await user.type(within(dialog).getByLabelText(/Exchange Rate/), "0");
    await user.clear(within(dialog).getByLabelText("USD/INR reference rate saved with this transfer *"));
    await user.type(within(dialog).getByLabelText("USD/INR reference rate saved with this transfer *"), "83.25");
    await user.clear(within(dialog).getByLabelText("Amount Received *"));
    await user.type(within(dialog).getByLabelText("Amount Received *"), "8300");

    await user.click(within(dialog).getByRole("button", { name: /^Add Transfer$/ }));

    await waitFor(() => expect(screen.getAllByText(/Please enter a valid exchange rate/).length).toBeGreaterThan(0));
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("edits an existing expense and preserves its INR accounting fields", async () => {
    const user = userEvent.setup();
    const expense = {
      id: "expense-edit-1",
      expenseName: "Groceries",
      amount: 120,
      currency: "INR",
      exchangeRate: null,
      inrEquivalent: 120,
      category: "Food",
      expenseDate: "2026-12-02",
      paymentMethod: "card",
      notes: "Weekly groceries",
    };
    mocks.apiGetAllPages.mockResolvedValueOnce([expense]);
    render(<MonthlyExpenseTracker />);

    const row = await screen.findByRole("row", { name: /Groceries/ });
    await user.click(within(row).getAllByRole("button")[0]);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit Expense" })).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText("Expense Name *"));
    await user.type(within(dialog).getByLabelText("Expense Name *"), "Updated groceries");
    await user.clear(within(dialog).getByLabelText("Amount *"));
    await user.type(within(dialog).getByLabelText("Amount *"), "175");

    await user.click(within(dialog).getByRole("button", { name: "Update Expense" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/monthly-expenses/expense-edit-1",
      "workspace-test-token",
      expect.objectContaining({ method: "PUT" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      expenseName: "Updated groceries",
      amount: 175,
      currency: "INR",
      inrEquivalent: 175,
      category: "Food",
    });
  });

  it("deletes an expense through the Core API and refreshes the ledger", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "expense-delete-1",
      expenseName: "One-time expense",
      amount: 40,
      currency: "INR",
      exchangeRate: null,
      inrEquivalent: 40,
      category: "Other",
      expenseDate: "2026-12-02",
      paymentMethod: "cash",
      notes: null,
    }]);
    render(<MonthlyExpenseTracker />);

    const row = await screen.findByRole("row", { name: /One-time expense/ });
    await user.click(within(row).getAllByRole("button")[1]);

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/monthly-expenses/expense-delete-1",
      "workspace-test-token",
      { method: "DELETE" },
    ));
    expect(await screen.findByText("Expense deleted successfully!")).toBeInTheDocument();
    expect(await screen.findByText("No expenses recorded")).toBeInTheDocument();
  });

  it("creates a loan with a validated saved USD/INR reference rate", async () => {
    const user = userEvent.setup();
    render(<LoanTracker />);

    await screen.findByRole("button", { name: "Add Loan" });
    await user.click(screen.getByRole("button", { name: "Add Loan" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Loan Name"), "Component test loan");
    await user.type(within(dialog).getByLabelText(/Principal Amount/), "1000");
    await user.type(within(dialog).getByLabelText("Interest Rate (%)"), "5");

    await waitFor(() => expect(within(dialog).getByLabelText("USD/INR reference rate saved with this loan")).toHaveValue(83.25));
    await user.click(within(dialog).getByRole("button", { name: "Add Loan" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/loans",
      "workspace-test-token",
      expect.objectContaining({ method: "POST" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      loanName: "Component test loan",
      principalAmount: 1000,
      currentBalance: 1000,
      interestRate: 5,
      currency: "INR",
      exchangeRate: 83.25,
      status: "active",
    });
    expect(await screen.findByText("Loan added successfully!")).toBeInTheDocument();
  });

  it("edits a transfer without replacing its saved historical USD/INR rate", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "transfer-edit-1",
      recipientName: "Family",
      recipientCountry: "India",
      amountSent: 100,
      currencySent: "USD",
      amountReceived: 8300,
      currencyReceived: "INR",
      exchangeRate: 83,
      transferFee: 2,
      transferMethod: "bank",
      purpose: "family support",
      status: "pending",
      transferDate: "2026-11-05",
      completionDate: null,
      referenceNumber: "REF-EDIT-1",
      usdToInrRate: 83.25,
      inrEquivalent: 8325,
    }]);
    render(<InternationalTransfers />);

    const row = await screen.findByRole("row", { name: /Family/ });
    await user.click(within(row).getAllByRole("button")[0]);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit Transfer" })).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText("Recipient Name *"));
    await user.type(within(dialog).getByLabelText("Recipient Name *"), "Updated family recipient");
    await user.click(within(dialog).getByRole("button", { name: "Update Transfer" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/international-transfers/transfer-edit-1",
      "workspace-test-token",
      expect.objectContaining({ method: "PUT" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      recipientName: "Updated family recipient",
      usdToInrRate: 83.25,
      inrEquivalent: 8325,
    });
  });


  it("deletes an international transfer and refreshes the transfer ledger", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "transfer-delete-1", recipientName: "Delete recipient", recipientCountry: "India",
      amountSent: 100, currencySent: "USD", amountReceived: 8300, currencyReceived: "INR",
      exchangeRate: 83, transferFee: 0, transferMethod: "Bank Transfer",
      purpose: "Family support", status: "completed", transferDate: "2026-11-05",
      completionDate: "2026-11-06", referenceNumber: "REF-DELETE-1",
      usdToInrRate: 83.25, inrEquivalent: 8325,
    }]);
    render(<InternationalTransfers />);

    const row = await screen.findByRole("row", { name: /Delete recipient/ });
    await user.click(within(row).getAllByRole("button")[1]);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/international-transfers/transfer-delete-1",
      "workspace-test-token", { method: "DELETE" },
    ));
    expect(await screen.findByText("Transfer deleted successfully!")).toBeInTheDocument();
    expect(await screen.findByText("No transfers recorded")).toBeInTheDocument();
  });

  it("edits a loan payment and keeps principal and interest as separate values", async () => {
    const user = userEvent.setup();
    const loan = {
      id: "loan-payment-edit-parent", loanName: "Component test loan",
      principalAmount: 1000, currentBalance: 700, interestRate: 5,
      monthlyPayment: null, startDate: "2026-01-01", endDate: null,
      lender: "Test lender", loanType: "personal", currency: "INR" as const,
      exchangeRate: 83.25, status: "active",
    };
    const payment = {
      id: "loan-payment-edit-1", loanId: loan.id, amount: 330,
      principalAmount: 300, interestAmount: 30, paymentDate: "2026-11-15",
      paymentMethod: "bank", currency: "INR", exchangeRate: 83.25,
      inrEquivalent: 330, notes: "Original payment",
    };
    mocks.apiGetAllPages.mockImplementation(async (path: string) =>
      path.includes("/payments") ? [payment] : [loan],
    );
    render(<LoanTracker />);

    const row = await screen.findByRole("row", { name: /Component test loan/ });
    await user.click(within(row).getAllByRole("button")[0]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit Payment" })).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/Principal Amount/));
    await user.type(within(dialog).getByLabelText(/Principal Amount/), "250");
    await user.clear(within(dialog).getByLabelText(/Interest Amount/));
    await user.type(within(dialog).getByLabelText(/Interest Amount/), "35");
    await user.click(within(dialog).getByRole("button", { name: "Update Payment" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      `/api/v1/loans/${loan.id}/payments/${payment.id}`,
      "workspace-test-token", expect.objectContaining({ method: "PUT" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      amount: 285, principalAmount: 250, interestAmount: 35,
      currency: "INR", inrEquivalent: 285,
      paymentMethod: "bank", notes: "Original payment",
    });
    expect(await screen.findByText("Payment updated successfully!")).toBeInTheDocument();
  });

  it("deletes a loan payment only after confirmation through its nested endpoint", async () => {
    const user = userEvent.setup();
    const loan = {
      id: "loan-payment-delete-parent", loanName: "Payment deletion loan",
      principalAmount: 1000, currentBalance: 700, interestRate: 5,
      monthlyPayment: null, startDate: "2026-01-01", endDate: null,
      lender: null, loanType: "personal", currency: "INR" as const,
      exchangeRate: 83.25, status: "active",
    };
    const payment = {
      id: "loan-payment-delete-1", loanId: loan.id, amount: 330,
      principalAmount: 300, interestAmount: 30, paymentDate: "2026-11-15",
      paymentMethod: null, currency: "INR", exchangeRate: 83.25,
      inrEquivalent: 330, notes: null,
    };
    mocks.apiGetAllPages.mockImplementation(async (path: string) =>
      path.includes("/payments") ? [payment] : [loan],
    );
    render(<LoanTracker />);

    const row = await screen.findByRole("row", { name: /Payment deletion loan/ });
    await user.click(within(row).getAllByRole("button")[1]);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      `/api/v1/loans/${loan.id}/payments/${payment.id}`,
      "workspace-test-token", { method: "DELETE" },
    ));
    expect(await screen.findByText("Payment deleted successfully!")).toBeInTheDocument();
  });

  it("deletes a loan only after confirming its payment-history cascade", async () => {
    const user = userEvent.setup();
    const loan = {
      id: "loan-delete-1", loanName: "Delete this loan",
      principalAmount: 1000, currentBalance: 1000, interestRate: 5,
      monthlyPayment: null, startDate: "2026-01-01", endDate: null,
      lender: null, loanType: "personal", currency: "INR" as const,
      exchangeRate: 83.25, status: "active",
    };
    mocks.apiGetAllPages.mockResolvedValueOnce([loan]).mockResolvedValueOnce([]);
    render(<LoanTracker />);

    await screen.findByText("Delete this loan");
    await user.click(screen.getByRole("button", { name: "Delete Delete this loan" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/loans/loan-delete-1", "workspace-test-token",
      { method: "DELETE" },
    ));
    expect(await screen.findByText("Loan and its payment history deleted successfully.")).toBeInTheDocument();
  });

  it("creates a manual expense with the selected payment account", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([]);
    render(<ExpenseTrackerPage />);

    await user.click(await screen.findByRole("button", { name: "Add Expense" }));
    const dialog = screen.getByRole("dialog");
    // Read the form's deterministic default date (getTodayDateString is mocked in this suite).
    const expenseDate = (within(dialog).getByLabelText("Date") as HTMLInputElement).value;
    const paymentAccountSelect = within(dialog).getByRole("combobox", { name: "Payment Account" });
    await user.click(paymentAccountSelect);
    await user.click(await screen.findByRole("option", { name: "Chase Credit Card" }));
    await waitFor(() => expect(within(dialog).getByLabelText("USD/INR reference rate *")).toHaveValue(83.25));
    await user.type(within(dialog).getByLabelText("Amount"), "24.50");
    await user.click(within(dialog).getByRole("button", { name: "Add Expense" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/monthly-expenses", "workspace-test-token", expect.objectContaining({ method: "POST" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({ amount: 24.5, expenseDate, paymentAccountCode: "CHASE_CREDIT" });
  });

  it("shows gross expenses, refunds, and net monthly spending instead of an entry count", async () => {
    const today = new Date();
    const expenseDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    mocks.apiGetAllPages.mockResolvedValueOnce([
      {
        id: "purchase-summary-1", expenseName: "Groceries", amount: 100, currency: "USD",
        expenseDate, category: "Food", notes: "Groceries", createdAt: new Date().toISOString(),
        exchangeRate: 83.25, inrEquivalent: 8325, expenseKind: "PURCHASE",
      },
      {
        id: "refund-summary-1", expenseName: "Store refund", amount: 20, currency: "USD",
        expenseDate, category: "Shopping", notes: "Store refund", createdAt: new Date().toISOString(),
        exchangeRate: 83.25, inrEquivalent: 1665, expenseKind: "REFUND",
      },
    ]);
    render(<ExpenseTrackerPage />);

    expect(await screen.findByText("Gross expenses (USD)")).toBeInTheDocument();
    expect(screen.getByText("Net monthly spending (USD)")).toBeInTheDocument();
    expect(screen.getByText("Total refunds (USD)")).toBeInTheDocument();
    expect(screen.getByText("$100.00")).toBeInTheDocument();
    expect(screen.getByText("$80.00")).toBeInTheDocument();
    expect(screen.getByText("$20.00")).toBeInTheDocument();
    expect(screen.queryByText("Expense entries")).not.toBeInTheDocument();
  });

});
