import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MonthlyExpenseTracker from "@/components/dashboard/monthly-expense-tracker";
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
  formatFinancialAmount: (record: { amount: number }) => `$${record.amount.toFixed(2)}`,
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
      expenseDate: "2026-11-04",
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
      expenseDate: "2026-11-04",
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

    await screen.findByRole("heading", { name: "Loan Management" });
    await user.click(screen.getByRole("button", { name: "Add Loan" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Loan Name"), "Component test loan");
    await user.type(within(dialog).getByLabelText("Principal Amount"), "1000");
    await user.type(within(dialog).getByLabelText("Interest Rate (%)"), "5");

    await waitFor(() => expect(within(dialog).getByLabelText("USD/INR reference rate saved with this loan")).toHaveValue("83.25"));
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

});
