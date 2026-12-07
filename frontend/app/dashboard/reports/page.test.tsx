import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ExportReportsPage from "@/app/dashboard/reports/page";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  apiGetAllPages: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "reports-test-token", isLoading: false }),
}));

vi.mock("@/lib/api", () => ({
  API: {
    reportsSummary: "/api/v1/reports/summary",
    analyticsMonthlyTrends: "/api/v1/analytics/monthly-trends",
    loans: "/api/v1/loans",
    transfers: "/api/v1/international-transfers",
  },
  apiRequest: mocks.apiRequest,
  apiGetAllPages: mocks.apiGetAllPages,
}));

vi.mock("@/lib/utils", () => ({
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  formatCurrencyAmount: (amount: number, currency: string) => `${currency} ${amount.toFixed(2)}`,
}));

vi.mock("recharts", () => {
  const Stub = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Area: Stub, AreaChart: Stub, CartesianGrid: Stub, Cell: Stub,
    Pie: Stub, PieChart: Stub, ResponsiveContainer: Stub, Tooltip: Stub,
    XAxis: Stub, YAxis: Stub,
  };
});

describe("ExportReportsPage", () => {
  const createObjectURL = vi.fn(() => "blob:fintracker-report");
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    mocks.apiRequest.mockReset();
    mocks.apiGetAllPages.mockReset();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.defineProperty(window.URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    });

    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/reports/summary")) {
        return [
          { metric: "INCOME", category: "Salary", currency: "USD", totalAmount: 5000, recordCount: 1, snapshotDate: null },
          { metric: "MONTHLY_EXPENSE", category: "Groceries", currency: "USD", totalAmount: 1000, recordCount: 1, snapshotDate: null },
          { metric: "MONTHLY_EXPENSE", category: "Cashback & Rewards", currency: "USD", totalAmount: -25, recordCount: 1, snapshotDate: null },
          { metric: "SCHEDULED_PAYMENT", category: "Utilities", currency: "USD", totalAmount: 50, recordCount: 1, snapshotDate: null },
          { metric: "LOAN_PAYMENT", category: "Loan Payments", currency: "USD", totalAmount: 250, recordCount: 1, snapshotDate: null },
          { metric: "TRANSFER", category: "Transfers", currency: "USD", totalAmount: 100, recordCount: 1, snapshotDate: null },
          { metric: "LOAN_OUTSTANDING", category: "active", currency: "USD", totalAmount: 800, recordCount: 1, snapshotDate: null },
        ];
      }
      return [
        { period: "2026-12", metric: "INCOME", currency: "USD", totalAmount: 5000, recordCount: 1 },
        { period: "2026-12", metric: "MONTHLY_EXPENSE", currency: "USD", totalAmount: 1000, recordCount: 1 },
        { period: "2026-12", metric: "MONTHLY_EXPENSE", currency: "USD", totalAmount: -25, recordCount: 1 },
        { period: "2026-12", metric: "SCHEDULED_PAYMENT", currency: "USD", totalAmount: 50, recordCount: 1 },
        { period: "2026-12", metric: "LOAN_PAYMENT", currency: "USD", totalAmount: 250, recordCount: 1 },
        { period: "2026-12", metric: "TRANSFER", currency: "USD", totalAmount: 100, recordCount: 1 },
      ];
    });
    mocks.apiGetAllPages.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/loans")) {
        return [{ id: "loan-1", currentBalance: 800, principalAmount: 1000, currency: "USD" }];
      }
      return [{
        transferDate: "2026-12-01", amountSent: 100, currencySent: "USD",
        transferFee: 2, exchangeRate: 83.25, status: "completed",
      }, {
        transferDate: "2026-12-02", amountSent: 200, currencySent: "USD",
        transferFee: 4, exchangeRate: 83.25, status: "pending",
      }, {
        transferDate: "2026-12-03", amountSent: 300, currencySent: "USD",
        transferFee: 6, exchangeRate: 83.25, status: "failed",
      }];
    });
  });

  it("calculates cash flow without double-counting loans and pending transfers", async () => {
    render(<ExportReportsPage />);

    expect(await screen.findByText("Groceries")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reports" })).toBeInTheDocument();
    expect(screen.getByText(/original currency recorded on transactions/i)).toBeInTheDocument();
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(2));
    expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Income vs expenses")).toBeInTheDocument();
    expect(screen.getByText("Expense categories")).toBeInTheDocument();
    expect(screen.getByText("USD 5000.00")).toBeInTheDocument();
    expect(screen.getByText("USD 1025.00")).toBeInTheDocument();
    expect(screen.getByText("USD 3875.00")).toBeInTheDocument();
    expect(screen.getByText("77.5%")).toBeInTheDocument();
    expect(screen.getByText("Groceries")).toBeInTheDocument();
    expect(screen.getByText("USD 100.00")).toBeInTheDocument();
    expect(screen.getByText("USD 2.00")).toBeInTheDocument();
    expect(screen.queryByText("USD 600.00")).not.toBeInTheDocument();
    expect(screen.queryByText("Loan Payments")).not.toBeInTheDocument();
    expect(screen.queryByText("Cashback & Rewards")).not.toBeInTheDocument();
  });

  it("exports a CSV file from the same report data shown on screen", async () => {
    const user = userEvent.setup();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ExportReportsPage />);

    await screen.findByText("Groceries");
    await user.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    const anchor = document.querySelector('a[download^="fintracker-report-"]') as HTMLAnchorElement | null;
    expect(anchor).toBeNull(); // The component removes its temporary download link after activation.
    clickSpy.mockRestore();
  });
});

