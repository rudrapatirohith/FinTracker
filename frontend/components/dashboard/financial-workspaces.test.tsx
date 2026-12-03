import { render, screen } from "@testing-library/react";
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
});
