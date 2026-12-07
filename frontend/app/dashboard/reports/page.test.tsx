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
        ];
      }
      return [
        { period: "2026-12", metric: "INCOME", currency: "USD", totalAmount: 5000, recordCount: 1 },
        { period: "2026-12", metric: "MONTHLY_EXPENSE", currency: "USD", totalAmount: 1000, recordCount: 1 },
      ];
    });
    mocks.apiGetAllPages.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/loans")) {
        return [{ id: "loan-1", currentBalance: 800, principalAmount: 1000, currency: "USD" }];
      }
      return [{
        transferDate: "2026-12-01", amountSent: 100, currencySent: "USD",
        transferFee: 2, exchangeRate: 83.25,
      }];
    });
  });

  it("aggregates report totals from summary, trend, loan, and transfer APIs", async () => {
    render(<ExportReportsPage />);

    expect(await screen.findByRole("heading", { name: "Export Reports" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(2));
    expect(mocks.apiGetAllPages).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(screen.getByText("USD 5000.00")).toBeInTheDocument();
      expect(screen.getAllByText("USD 1000.00")).toHaveLength(2);
      expect(screen.getByText("USD 4000.00")).toBeInTheDocument();
    });
    expect(screen.getByText("Groceries")).toBeInTheDocument();
  });

  it("exports a CSV file from the same report data shown on screen", async () => {
    const user = userEvent.setup();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ExportReportsPage />);

    await screen.findByText("Groceries");
    await user.click(screen.getAllByRole("button", { name: /^Export Report$/ })[0]);

    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    const anchor = document.querySelector('a[download^="fintracker-report-"]') as HTMLAnchorElement | null;
    expect(anchor).toBeNull(); // The component removes its temporary download link after activation.
    clickSpy.mockRestore();
  });
});
