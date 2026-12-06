import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import IncomeManagement from "@/components/dashboard/income-management";

const mocks = vi.hoisted(() => ({
  apiGetAllPages: vi.fn(),
  apiRequest: vi.fn(),
  getCurrentExchangeRate: vi.fn(),
  getHistoricalExchangeRate: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "component-test-token" }),
}));

vi.mock("@/components/dashboard/currency-display-provider", () => ({
  useDisplayCurrency: () => ({ displayCurrency: "USD", setDisplayCurrency: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  API: { income: "/api/v1/income" },
  apiGetAllPages: mocks.apiGetAllPages,
  apiRequest: mocks.apiRequest,
}));

vi.mock("@/lib/utils", () => ({
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  formatUSD: (amount: number) => `$${amount.toFixed(2)}`,
  formatINR: (amount: number) => `₹${amount.toFixed(2)}`,
  calculateINREquivalent: (amount: number, rate: number) => Math.round(amount * rate * 100) / 100,
  getCurrentExchangeRate: mocks.getCurrentExchangeRate,
  getHistoricalExchangeRate: mocks.getHistoricalExchangeRate,
  isValidExchangeRate: (rate: number) => Number.isFinite(rate) && rate > 1 && rate < 200,
  formatCurrencyAmount: (amount: number) => `$${amount.toFixed(2)}`,
  formatFinancialAmount: (record: { amount: number }) => `$${record.amount.toFixed(2)}`,
  formatDate: (date: string) => date,
  getTodayDateString: () => "2026-12-04",
  aggregateFinancialAmounts: (records: Array<{ amount: number }>) => ({
    total: records.reduce((total, record) => total + record.amount, 0),
    convertedCount: records.length,
    unavailableCount: 0,
  }),
}));

describe("IncomeManagement", () => {
  beforeEach(() => {
    mocks.apiGetAllPages.mockReset();
    mocks.apiRequest.mockReset();
    mocks.getCurrentExchangeRate.mockReset();
    mocks.getHistoricalExchangeRate.mockReset();
    mocks.apiGetAllPages.mockResolvedValue([]);
    mocks.apiRequest.mockResolvedValue({});
    mocks.getCurrentExchangeRate.mockResolvedValue(83.25);
    mocks.getHistoricalExchangeRate.mockResolvedValue({ rate: 83.25, rateDate: "2026-06-01" });
  });

  it("loads the income workspace and shows the empty state", async () => {
    render(<IncomeManagement />);

    expect(await screen.findByText("Income Management")).toBeInTheDocument();
    expect(screen.getByText("No income recorded")).toBeInTheDocument();
    expect(mocks.apiGetAllPages).toHaveBeenCalledWith(
      "/api/v1/income?sort=date,desc",
      "component-test-token",
    );
  });

  it("resolves a historical exchange rate for imported income without a saved rate", async () => {
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "income-import-1", source: "Other receipt", amount: 100, currency: "USD",
      category: "Other", description: "Imported bank receipt", date: "2026-06-01",
      recurring: false, recurringFrequency: null, exchangeRate: null, inrEquivalent: null,
    }]);

    render(<IncomeManagement />);

    const row = await screen.findByRole("row", { name: /Other receipt/ });
    await waitFor(() => expect(mocks.getHistoricalExchangeRate).toHaveBeenCalledWith("2026-06-01"));
    expect(await within(row).findByText("₹83.25")).toBeInTheDocument();
  });

  it("submits a new income record with its saved exchange rate", async () => {
    const user = userEvent.setup();
    render(<IncomeManagement />);

    await screen.findByText("Income Management");
    await user.click(screen.getByRole("button", { name: "Add Income" }));

    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Income Source *"), "Salary");
    await user.type(within(dialog).getByLabelText("Amount *"), "2500");
    await user.clear(within(dialog).getByLabelText("USD/INR reference rate *"));
    await user.type(within(dialog).getByLabelText("USD/INR reference rate *"), "83.25");

    await user.click(within(dialog).getByRole("button", { name: /^Add Income$/ }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/income",
      "component-test-token",
      expect.objectContaining({ method: "POST" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    const payload = JSON.parse(request.body);
    expect(payload).toMatchObject({
      source: "Salary",
      amount: 2500,
      currency: "USD",
      exchangeRate: 83.25,
      inrEquivalent: 208125,
    });
    expect(await screen.findByText("Income added successfully!")).toBeInTheDocument();
  });

  it("submits the exact calendar date selected by the customer", async () => {
    const user = userEvent.setup();
    render(<IncomeManagement />);

    await screen.findByText("Income Management");
    await user.click(screen.getByRole("button", { name: "Add Income" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Income Source *"), "September salary");
    await user.type(within(dialog).getByLabelText("Amount *"), "2500");
    await user.clear(within(dialog).getByLabelText("USD/INR reference rate *"));
    await user.type(within(dialog).getByLabelText("USD/INR reference rate *"), "83.25");
    await user.clear(within(dialog).getByLabelText("Date *"));
    await user.type(within(dialog).getByLabelText("Date *"), "2026-09-30");
    await user.click(within(dialog).getByRole("button", { name: /^Add Income$/ }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/income",
      "component-test-token",
      expect.objectContaining({ method: "POST" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body).date).toBe("2026-09-30");
  });

  it("rejects an invalid historical exchange rate before sending a financial mutation", async () => {
    const user = userEvent.setup();
    render(<IncomeManagement />);

    await screen.findByText("Income Management");
    await user.click(screen.getByRole("button", { name: "Add Income" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Income Source *"), "Salary");
    await user.type(within(dialog).getByLabelText("Amount *"), "2500");
    await user.clear(within(dialog).getByLabelText("USD/INR reference rate *"));
    await user.type(within(dialog).getByLabelText("USD/INR reference rate *"), "0");

    await user.click(within(dialog).getByRole("button", { name: /^Add Income$/ }));

    expect(await screen.findByText(/valid USD\/INR reference rate/i)).toBeInTheDocument();
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("keeps the form open and displays the backend error when saving fails", async () => {
    const user = userEvent.setup();
    mocks.apiRequest.mockRejectedValueOnce(new Error("Income amount exceeds the allowed limit."));
    render(<IncomeManagement />);

    await screen.findByText("Income Management");
    await user.click(screen.getByRole("button", { name: "Add Income" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Income Source *"), "Salary");
    await user.type(within(dialog).getByLabelText("Amount *"), "2500");
    await user.clear(within(dialog).getByLabelText("USD/INR reference rate *"));
    await user.type(within(dialog).getByLabelText("USD/INR reference rate *"), "83.25");
    await user.click(within(dialog).getByRole("button", { name: /^Add Income$/ }));

    expect(await screen.findByText("Income amount exceeds the allowed limit.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("updates an existing income record and preserves its saved conversion", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "income-edit-1", source: "Salary", amount: 2500, currency: "USD",
      category: "Salary", description: "Monthly pay", date: "2026-12-01",
      recurring: true, recurringFrequency: "monthly", exchangeRate: 83.25,
      inrEquivalent: 208125,
    }]);
    render(<IncomeManagement />);

    const row = await screen.findByRole("row", { name: /Salary/ });
    await user.click(within(row).getAllByRole("button")[0]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit Income" })).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText("Income Source *"));
    await user.type(within(dialog).getByLabelText("Income Source *"), "Updated salary");
    await user.clear(within(dialog).getByLabelText("Amount *"));
    await user.type(within(dialog).getByLabelText("Amount *"), "3000");
    await user.click(within(dialog).getByRole("button", { name: "Update Income" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/income/income-edit-1", "component-test-token",
      expect.objectContaining({ method: "PUT" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      source: "Updated salary", amount: 3000, currency: "USD",
      exchangeRate: 83.25, inrEquivalent: 249750,
      recurring: true, recurringFrequency: "monthly",
    });
    expect(await screen.findByText("Income updated successfully!")).toBeInTheDocument();
  });

  it("deletes an income record and reloads the income collection", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "income-delete-1", source: "One-time bonus", amount: 500, currency: "USD",
      category: "Bonus", description: null, date: "2026-12-01", recurring: false,
      recurringFrequency: null, exchangeRate: 83.25, inrEquivalent: 41625,
    }]);
    render(<IncomeManagement />);

    const row = await screen.findByRole("row", { name: /One-time bonus/ });
    await user.click(within(row).getAllByRole("button")[1]);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete", exact: true }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/income/income-delete-1", "component-test-token", { method: "DELETE" },
    ));
    expect(await screen.findByText("Income deleted successfully!")).toBeInTheDocument();
    expect(await screen.findByText("No income recorded")).toBeInTheDocument();
  });

});
