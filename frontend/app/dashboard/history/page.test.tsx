import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TransactionHistoryPage from "@/app/dashboard/history/page";

const mocks = vi.hoisted(() => ({
  apiGetAllPages: vi.fn(),
  getHistoricalExchangeRate: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "history-test-token", isLoading: false }),
}));

vi.mock("@/components/dashboard/currency-display-provider", () => ({
  useDisplayCurrency: () => ({ displayCurrency: "USD", setDisplayCurrency: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  API: {
    income: "/api/v1/income",
    transfers: "/api/v1/international-transfers",
    loans: "/api/v1/loans",
    scheduledPayments: "/api/v1/scheduled-payments",
    monthlyExpenses: "/api/v1/monthly-expenses",
  },
  apiGetAllPages: mocks.apiGetAllPages,
}));

vi.mock("@/lib/utils", () => ({
  formatDate: (date: string) => date,
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  formatCurrencyAmount: (amount: number, currency: string) => `${currency} ${amount.toFixed(2)}`,
  formatFinancialAmount: (record: { amount: number }, currency: string) => `${currency} ${record.amount.toFixed(2)}`,
  aggregateFinancialAmounts: (records: Array<{ amount: number }>) => ({
    total: records.reduce((sum, record) => sum + record.amount, 0),
    convertedCount: records.length,
    unavailableCount: 0,
  }),
  getHistoricalExchangeRate: mocks.getHistoricalExchangeRate,
  isValidExchangeRate: (rate: number) => Number.isFinite(rate) && rate > 0,
}));

describe("TransactionHistoryPage", () => {
  beforeEach(() => {
    mocks.apiGetAllPages.mockReset();
    mocks.getHistoricalExchangeRate.mockReset();
    mocks.getHistoricalExchangeRate.mockRejectedValue(new Error("No historical quote"));
    mocks.apiGetAllPages.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/income")) {
        return [{
          id: "income-1", source: "Salary", amount: 5000, currency: "USD",
          category: "Earnings", description: "Monthly salary", date: "2026-11-02",
          recurring: true, recurringFrequency: "monthly", exchangeRate: 83.25, inrEquivalent: 416250,
        }];
      }
      if (path.startsWith("/api/v1/international-transfers")) {
        return [{
          id: "transfer-1", recipientName: "Family", recipientCountry: "India",
          amountSent: 100, currencySent: "USD", amountReceived: 8300, currencyReceived: "INR",
          transferDate: "2026-11-05", status: "completed", usdToInrRate: 83, inrEquivalent: 8300,
        }];
      }
      if (path === "/api/v1/loans?sort=createdAt,desc") {
        return [{ id: "loan-1", loanName: "Home loan" }];
      }
      if (path.startsWith("/api/v1/loans/loan-1/payments")) {
        return [{
          id: "payment-1", loanId: "loan-1", amount: 250, currency: "INR",
          paymentDate: "2026-11-03", exchangeRate: 83.25, inrEquivalent: 250,
        }];
      }
      if (path.startsWith("/api/v1/scheduled-payments")) {
        return [{
          id: "scheduled-1", paymentName: "Electricity bill", category: "Utilities",
          amount: 75, currency: "USD", dueDate: "2026-11-01", status: "paid",
          exchangeRate: 83.25, inrEquivalent: 6187.5, recipient: "Power company",
        }];
      }
      if (path.startsWith("/api/v1/monthly-expenses")) {
        return [{
          id: "expense-1", expenseName: "Groceries", amount: 120, currency: "USD",
          expenseDate: "2026-11-04", category: "Food", notes: "Weekly groceries",
          exchangeRate: 83.25, inrEquivalent: 9990,
        }];
      }
      return [];
    });
  });

  it("merges income, expenses, transfers, paid scheduled payments, and nested loan payments", async () => {
    render(<TransactionHistoryPage />);

    expect(await screen.findByText("Monthly salary")).toBeInTheDocument();
    expect(screen.getByText("Transfer to Family in India")).toBeInTheDocument();
    expect(screen.getByText("Weekly groceries")).toBeInTheDocument();
    expect(screen.getByText("Loan payment — Home loan")).toBeInTheDocument();
    expect(screen.getByText("Electricity bill")).toBeInTheDocument();

    expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(6);
    expect(mocks.apiGetAllPages).toHaveBeenCalledWith(
      "/api/v1/loans/loan-1/payments?sort=paymentDate,desc",
      "history-test-token",
    );
  });

  it("filters the merged history by search text without refetching the APIs", async () => {
    const user = userEvent.setup();
    render(<TransactionHistoryPage />);

    await screen.findByText("Monthly salary");
    const initialCalls = mocks.apiGetAllPages.mock.calls.length;
    await user.type(screen.getAllByPlaceholderText("Search transactions...")[0], "Groceries");

    expect(screen.getByText("Weekly groceries")).toBeInTheDocument();
    expect(screen.queryByText("Monthly salary")).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(initialCalls));
  });

  it("filters the merged history by category without refetching financial sources", async () => {
    const user = userEvent.setup();
    render(<TransactionHistoryPage />);

    await screen.findByText("Monthly salary");
    const initialCalls = mocks.apiGetAllPages.mock.calls.length;
    const categoryFilter = screen.getAllByRole("combobox")[1];
    fireEvent.keyDown(categoryFilter, { key: "ArrowDown" });
    const foodOption = await screen.findByRole("option", { name: "Food" });
    fireEvent.pointerDown(foodOption, { button: 0, pointerType: "mouse" });
    fireEvent.pointerUp(foodOption, { button: 0, pointerType: "mouse" });

    expect(screen.getByText("Weekly groceries")).toBeInTheDocument();
    expect(screen.queryByText("Monthly salary")).not.toBeInTheDocument();
    expect(screen.queryByText("Transfer to Family in India")).not.toBeInTheDocument();
    expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(initialCalls);
  });

});
