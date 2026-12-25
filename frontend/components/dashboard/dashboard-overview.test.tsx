import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DashboardOverview from "@/components/dashboard/dashboard-overview";

const mocks = vi.hoisted(() => ({
  apiGetAllPages: vi.fn(),
  push: vi.fn(),
  user: { id: "dashboard-user", email: "dashboard@example.test" },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({
    user: mocks.user,
    accessToken: "dashboard-test-token",
    isLoading: false,
  }),
}));

vi.mock("@/components/dashboard/currency-display-provider", () => ({
  useDisplayCurrency: () => ({ displayCurrency: "USD", setDisplayCurrency: vi.fn() }),
}));

vi.mock("@/components/dashboard/capital-flow-scene", () => ({
  CapitalFlowScene: () => <div data-testid="capital-flow-scene" />,
}));

vi.mock("@/lib/api", () => ({
  API: {
    income: "/api/v1/income",
    loans: "/api/v1/loans",
    transfers: "/api/v1/international-transfers",
    monthlyExpenses: "/api/v1/monthly-expenses",
  },
  apiGetAllPages: mocks.apiGetAllPages,
}));

vi.mock("@/lib/utils", () => ({
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  formatCurrency: (amount: number, currency: string) => `${currency} ${amount.toFixed(2)}`,
  formatCurrencyAmount: (amount: number, currency: string) => `${currency} ${amount.toFixed(2)}`,
  convertFinancialAmount: (
    record: { amount: number; currency: string; exchangeRate?: number | null; inrEquivalent?: number | null },
    target: string,
  ) => {
    if (record.currency === target) return record.amount;
    if (target === "INR" && record.inrEquivalent != null) return record.inrEquivalent;
    if (target === "INR" && record.currency === "USD" && record.exchangeRate) return record.amount * record.exchangeRate;
    if (target === "USD" && record.currency === "INR" && record.exchangeRate) return record.amount / record.exchangeRate;
    return null;
  },
  roundCurrencyAmount: (amount: number) => Math.round(amount * 100) / 100,
  formatFinancialAmount: (record: { amount: number; currency: string }) => `ACTIVITY ${record.currency} ${record.amount.toFixed(2)}`,
  formatDate: (date: string) => date,
  formatDateOnly: (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
}));

describe("DashboardOverview", () => {
  beforeEach(() => {
    mocks.apiGetAllPages.mockReset();
    mocks.push.mockReset();
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-02`;
    mocks.apiGetAllPages.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/income")) {
        return [{
          id: "income-1", source: "Salary", category: "Earnings", amount: 5000,
          currency: "USD", exchangeRate: 80, inrEquivalent: 400000, date,
        }];
      }
      if (path.startsWith("/api/v1/loans")) {
        return [
          { currentBalance: 300, currency: "USD", exchangeRate: 80, status: "active" },
          { currentBalance: 200, currency: "USD", exchangeRate: 80, status: "paid_off" },
        ];
      }
      if (path.startsWith("/api/v1/international-transfers")) {
        return [
          { id: "transfer-done", recipientName: "Family", amountSent: 100, currencySent: "USD", usdToInrRate: 80, inrEquivalent: 8000, transferDate: date, status: "completed" },
          { id: "transfer-pending", recipientName: "Pending", amountSent: 900, currencySent: "USD", usdToInrRate: 80, inrEquivalent: 72000, transferDate: date, status: "pending" },
        ];
      }
      return [{
        id: "expense-1", expenseName: "Groceries", category: "Food", amount: 1000,
        currency: "USD", exchangeRate: 80, inrEquivalent: 80000, expenseDate: date,
      }];
    });
  });

  it("calculates monthly totals using only completed transfers and active loan balances", async () => {
    render(<DashboardOverview />);

    expect(await screen.findByText("USD 5000.00")).toBeInTheDocument();
    expect(screen.getByText("USD 1000.00")).toBeInTheDocument();
    expect(screen.getByText("USD 100.00")).toBeInTheDocument();
    expect(screen.getByText("USD 300.00")).toBeInTheDocument();
    expect(screen.getByText("Salary")).toBeInTheDocument();
    expect(screen.getByTestId("capital-flow-scene")).toBeInTheDocument();
    expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(4);
  });

  it("navigates from the expense summary card to the expense workspace", async () => {
    const user = userEvent.setup();
    render(<DashboardOverview />);

    await screen.findByText("USD 5000.00");
    await user.click(screen.getByRole("link", { name: "Open expense records" }));

    expect(mocks.push).toHaveBeenCalledWith("/dashboard/expenses");
  });
});
