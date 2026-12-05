import { render, screen, waitFor } from "@testing-library/react";
import type { ChangeEvent, ReactElement, ReactNode } from "react";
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


vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  function SelectTrigger() { return null; }
  function SelectValue() { return null; }
  function SelectContent({ children }: { children: ReactNode }) {
    return React.createElement(React.Fragment, null, children);
  }
  function SelectItem({ value, children }: { value: string; children: ReactNode }) {
    return React.createElement("option", { value }, children);
  }
  function Select({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    children: ReactNode;
  }) {
    const childNodes = React.Children.toArray(children);
    const content = childNodes.find(
      (child) => React.isValidElement(child) && child.type === SelectContent,
    ) as ReactElement<{ children: ReactNode }> | undefined;
    const trigger = childNodes.find(
      (child) => React.isValidElement(child) && child.type === SelectTrigger,
    ) as ReactElement<{ "aria-label"?: string }> | undefined;
    return React.createElement(
      "select",
      {
        value,
        "aria-label": trigger?.props["aria-label"],
        onChange: (event: ChangeEvent<HTMLSelectElement>) => onValueChange(event.target.value),
      },
      content?.props.children,
    );
  }
  return { Select, SelectTrigger, SelectValue, SelectContent, SelectItem };
});

vi.mock("@/lib/api", () => ({
  API: {
    income: "/api/v1/income",
    transfers: "/api/v1/international-transfers",
    loans: "/api/v1/loans",
    scheduledPayments: "/api/v1/scheduled-payments",
    monthlyExpenses: "/api/v1/monthly-expenses",
    transactions: "/api/v1/transactions",
  },
  apiGetAllPages: mocks.apiGetAllPages,
}));

vi.mock("@/lib/utils", () => ({
  formatDate: (date: string) => date,
  formatDateOnly: (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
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
      if (path.startsWith("/api/v1/transactions")) {
        return [
          {
            id: "statement-expense-1", type: "Expense", category: "Shopping",
            amount: 12.34, currency: "USD", description: "Imported test purchase",
            merchant: "Test Merchant", transactionDate: "2026-11-07",
            tags: ["BANK_STATEMENT_IMPORT", "BOFA_DEBIT"],
          },
          {
            id: "statement-refund-1", type: "Refund", category: "Travel",
            amount: 5.00, currency: "USD", description: "Imported test refund",
            merchant: "Test Airline", transactionDate: "2026-11-08",
            tags: ["BANK_STATEMENT_IMPORT", "CHASE_CREDIT"],
          },
          {
            id: "statement-transfer-1", type: "Transfer", category: "Credit Card Payment",
            amount: 30.00, currency: "USD", description: "Imported card settlement",
            merchant: "Bank payment", transactionDate: "2026-11-06",
            tags: ["BANK_STATEMENT_IMPORT", "BOFA_DEBIT", "DEBIT"],
          },
          {
            id: "ordinary-transaction-1", type: "Expense", category: "Shopping",
            amount: 99.00, currency: "USD", description: "Ordinary generic transaction",
            merchant: "Other Merchant", transactionDate: "2026-11-09", tags: [],
          },
        ];
      }
      if (path.startsWith("/api/v1/monthly-expenses")) {
        return [{
          id: "expense-1", expenseName: "Groceries", amount: 120, currency: "USD",
          expenseDate: "2026-11-04", category: "Food & Dining", notes: "Weekly groceries",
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

    expect(screen.getByText("Imported test purchase")).toBeInTheDocument();
    expect(screen.getAllByText("From: BofA Debit Card")).toHaveLength(2);
    expect(screen.getByText("Imported test refund")).toBeInTheDocument();
    expect(screen.getByText("Imported card settlement")).toBeInTheDocument();
    expect(screen.getByText("USD -30.00")).toBeInTheDocument();
    expect(screen.getByText("From: Chase Credit Card")).toBeInTheDocument();
    expect(screen.queryByText("Ordinary generic transaction")).not.toBeInTheDocument();
    // A refund offsets outflow but must not be misreported as earned income.
    expect(screen.getByText("USD 5000.00")).toBeInTheDocument();
    expect(screen.getByText("USD -552.34")).toBeInTheDocument();

    expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(7);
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
    expect(screen.getByRole("option", { name: "Food & Dining" })).toBeInTheDocument();
    await user.selectOptions(categoryFilter, "Food & Dining");

    await waitFor(() => {
      expect(screen.getByText("Weekly groceries")).toBeInTheDocument();
      expect(screen.queryByText("Monthly salary")).not.toBeInTheDocument();
      expect(screen.queryByText("Transfer to Family in India")).not.toBeInTheDocument();
    });
    expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(initialCalls);
  });

});
