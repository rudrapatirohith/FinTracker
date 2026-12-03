import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AnalyticsPage from "@/app/dashboard/analytics/page";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "analytics-test-token", isLoading: false }),
}));

vi.mock("@/components/dashboard/currency-display-provider", () => ({
  useDisplayCurrency: () => ({ displayCurrency: "USD", setDisplayCurrency: vi.fn() }),
}));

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
    mocks.apiRequest.mockResolvedValue([]);
  });

  it("loads monthly, weekly, and category analytics through the Core API", async () => {
    render(<AnalyticsPage />);

    expect(await screen.findByRole("heading", { name: "See the shape of your money." })).toBeInTheDocument();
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

    expect(await screen.findByText("Reporting API unavailable.")).toBeInTheDocument();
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

    fireEvent.keyDown(screen.getAllByRole("combobox")[0], { key: "ArrowDown" });
    const threeMonthOption = await screen.findByRole("option", { name: "Last 3 months" });
    fireEvent.pointerDown(threeMonthOption, { button: 0, pointerType: "mouse" });
    fireEvent.pointerUp(threeMonthOption, { button: 0, pointerType: "mouse" });

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(6));
    const monthlyRequests = mocks.apiRequest.mock.calls
      .filter(([path]) => String(path).startsWith("/api/v1/analytics/monthly-trends?"))
      .map(([path]) => path);
    expect(monthlyRequests).toHaveLength(2);
    expect(monthlyRequests[1]).not.toBe(firstMonthlyRequest);
  });

});
