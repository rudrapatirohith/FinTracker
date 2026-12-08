import { render, screen, waitFor } from "@testing-library/react";
import type { ChangeEvent, ReactElement, ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AnalyticsPage from "@/app/dashboard/analytics/page";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  setDisplayCurrency: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "analytics-test-token", isLoading: false }),
}));

vi.mock("@/components/dashboard/currency-display-provider", () => ({
  useDisplayCurrency: () => ({ displayCurrency: "USD", setDisplayCurrency: mocks.setDisplayCurrency }),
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
    analyticsMonthlyTrends: "/api/v1/analytics/monthly-trends",
    analyticsWeeklyTrends: "/api/v1/analytics/weekly-trends",
    analyticsCategories: "/api/v1/analytics/categories",
  },
  apiRequest: mocks.apiRequest,
}));

vi.mock("@/lib/utils", () => ({
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  formatCurrency: (amount: number) => `$${amount.toFixed(2)}`,
  formatCurrencyAmount: (amount: number, currency: string) => `${currency} ${amount.toFixed(2)}`,
}));

vi.mock("recharts", () => {
  const Stub = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Area: Stub, AreaChart: Stub, Bar: Stub, BarChart: Stub, CartesianGrid: Stub,
    Cell: Stub, Pie: Stub, PieChart: Stub, ResponsiveContainer: Stub,
    Tooltip: Stub, XAxis: Stub, YAxis: Stub,
  };
});

describe("AnalyticsPage", () => {
  beforeEach(() => {
    mocks.apiRequest.mockReset();
    mocks.setDisplayCurrency.mockReset();
    mocks.apiRequest.mockResolvedValue([]);
  });

  it("loads monthly, weekly, and category analytics through the Core API", async () => {
    render(<AnalyticsPage />);

    expect(await screen.findByRole("heading", { name: "See the shape of your money." })).toBeInTheDocument();
    expect(screen.getByLabelText("Currency view")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("No activity is available in USD");
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(3));
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/v1\/analytics\/monthly-trends\?from=/),
      "analytics-test-token",
    );
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/v1\/analytics\/weekly-trends\?from=/),
      "analytics-test-token",
    );
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/v1\/analytics\/categories\?from=/),
      "analytics-test-token",
    );
  });

  it("shows an actionable error and retries the analytics request", async () => {
    const user = userEvent.setup();
    mocks.apiRequest.mockRejectedValueOnce(new Error("Reporting API unavailable."));
    render(<AnalyticsPage />);

    expect(await screen.findByText("Monthly trends: Reporting API unavailable.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(6));
    expect(screen.getByRole("heading", { name: "See the shape of your money." })).toBeInTheDocument();
  });

  it("refetches the reporting windows when the selected period changes", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);

    await screen.findByRole("heading", { name: "See the shape of your money." });
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(3));
    const firstMonthlyRequest = mocks.apiRequest.mock.calls.find(([path]) =>
      String(path).startsWith("/api/v1/analytics/monthly-trends?"),
    )?.[0];

    await user.selectOptions(screen.getAllByRole("combobox")[0], "3months");

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(6));
    const monthlyRequests = mocks.apiRequest.mock.calls
      .filter(([path]) => String(path).startsWith("/api/v1/analytics/monthly-trends?"))
      .map(([path]) => path);
    expect(monthlyRequests).toHaveLength(2);
    expect(monthlyRequests[1]).not.toBe(firstMonthlyRequest);
  });

  it("keeps the analytics currency view in sync with the shared USD/INR preference", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);

    await screen.findByRole("heading", { name: "See the shape of your money." });
    await user.selectOptions(screen.getByLabelText("Currency view"), "INR");

    expect(mocks.setDisplayCurrency).toHaveBeenCalledWith("INR");
  });

  it("does not send a future end date when viewing the current month", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);

    await screen.findByRole("heading", { name: "See the shape of your money." });
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(3));

    await user.selectOptions(screen.getAllByRole("combobox")[0], "month");

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(6));
    const today = new Date();
    const todayKey = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");
    const monthRequests = mocks.apiRequest.mock.calls.slice(3);
    for (const [path] of monthRequests) {
      const to = new URLSearchParams(String(path).split("?")[1]).get("to");
      expect(to).not.toBeNull();
      expect(to! <= todayKey).toBe(true);
    }
  });

  it("keeps the real Other category distinct from the chart's grouped remainder", async () => {
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (String(path).startsWith("/api/v1/analytics/categories")) {
        return ["Other", "Dining", "Shopping", "Travel", "Transportation", "Health", "Subscriptions", "Education"].map((category, index) => ({
          metric: "MONTHLY_EXPENSE",
          category,
          currency: "USD",
          totalAmount: 100 - index,
          recordCount: 1,
          snapshotDate: null,
        }));
      }
      return [];
    });

    render(<AnalyticsPage />);

    await screen.findByRole("heading", { name: "See the shape of your money." });
    expect(screen.getAllByText("Other")).toHaveLength(1);
    expect(screen.getByText("Additional categories")).toBeInTheDocument();
  });
  it("shows cashback as an expense reduction instead of a negative pie-chart category", async () => {
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (String(path).startsWith("/api/v1/analytics/categories")) {
        return [
          { metric: "MONTHLY_EXPENSE", category: "Dining", currency: "USD", totalAmount: 100, recordCount: 2, snapshotDate: null },
          { metric: "MONTHLY_EXPENSE", category: "Cashback & Rewards", currency: "USD", totalAmount: -10, recordCount: 1, snapshotDate: null },
        ];
      }
      return [];
    });

    render(<AnalyticsPage />);

    await screen.findByRole("heading", { name: "See the shape of your money." });
    expect(await screen.findByText("Cashback & rewards (expense reduction)")).toBeInTheDocument();
    expect(screen.getByText("−$10.00")).toBeInTheDocument();
    expect(screen.getByText("CATEGORY NET SPEND")).toBeInTheDocument();
  });


});
