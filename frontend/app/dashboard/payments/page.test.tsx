import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ScheduledPaymentsPage from "@/app/dashboard/payments/page";

const mocks = vi.hoisted(() => ({
  apiGetAllPages: vi.fn(),
  apiRequest: vi.fn(),
  getCurrentExchangeRate: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "payments-test-token" }),
}));

vi.mock("@/components/dashboard/currency-display-provider", () => ({
  useDisplayCurrency: () => ({ displayCurrency: "USD", setDisplayCurrency: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  API: { scheduledPayments: "/api/v1/scheduled-payments" },
  apiGetAllPages: mocks.apiGetAllPages,
  apiRequest: mocks.apiRequest,
}));

vi.mock("@/lib/utils", () => ({
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  formatCurrencyAmount: (amount: number, currency: string) => `${currency} ${amount.toFixed(2)}`,
  formatDate: (date: string) => date,
  parseDateOnly: (date: string) => new Date(`${date}T12:00:00`),
  formatDateOnly: (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
  getTodayDateString: () => "2026-12-04",
  addDaysToDateOnly: (date: string, days: number) => { const value = new Date(`${date}T12:00:00`); value.setDate(value.getDate() + days); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`; },
  formatFinancialAmount: (record: { amount: number; currency: string }) =>
    `${record.currency} ${record.amount.toFixed(2)}`,
  aggregateFinancialAmounts: (records: Array<{ amount: number }>) => ({
    total: records.reduce((sum, record) => sum + record.amount, 0),
    convertedCount: records.length,
    unavailableCount: 0,
  }),
  getCurrentExchangeRate: mocks.getCurrentExchangeRate,
  calculateINREquivalent: (amount: number, rate: number) => Math.round(amount * rate * 100) / 100,
  isValidExchangeRate: (rate: number) => Number.isFinite(rate) && rate > 1 && rate < 200,
}));

describe("ScheduledPaymentsPage", () => {
  beforeEach(() => {
    mocks.apiGetAllPages.mockReset();
    mocks.apiRequest.mockReset();
    mocks.getCurrentExchangeRate.mockReset();
    mocks.apiGetAllPages.mockResolvedValue([]);
    mocks.apiRequest.mockResolvedValue({});
    mocks.getCurrentExchangeRate.mockResolvedValue(83.25);
  });

  it("creates a scheduled payment with the saved conversion fields", async () => {
    const user = userEvent.setup();
    render(<ScheduledPaymentsPage />);

    await screen.findByRole("heading", { name: "Scheduled Payments" });
    await user.click(screen.getByRole("button", { name: "Schedule Payment" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Payment Name"), "Internet bill");
    await user.type(within(dialog).getByLabelText("Amount"), "80");
    await waitFor(() => expect(within(dialog).getByLabelText("USD/INR reference rate saved with this payment")).toHaveValue(83.25));

    await user.click(within(dialog).getByRole("button", { name: "Schedule Payment" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/scheduled-payments",
      "payments-test-token",
      expect.objectContaining({ method: "POST" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      paymentName: "Internet bill",
      amount: 80,
      currency: "USD",
      exchangeRate: 83.25,
      inrEquivalent: 6660,
      status: "pending",
      recurring: false,
      reminderDays: 3,
    });
  });

  it("marks a payment as paid without dropping its reminder and recurrence settings", async () => {
    const user = userEvent.setup();
    const payment = {
      id: "scheduled-payment-1",
      paymentName: "Electricity bill",
      amount: 80,
      currency: "USD",
      category: "utilities",
      recipient: "Power company",
      dueDate: "2026-12-15",
      frequency: "monthly",
      recurring: true,
      autoPay: false,
      status: "pending",
      exchangeRate: 83.25,
      inrEquivalent: 6660,
      reminderDays: 5,
      notes: "Keep the reminder details",
    };
    mocks.apiGetAllPages.mockResolvedValueOnce([payment]);
    render(<ScheduledPaymentsPage />);

    expect(await screen.findByRole("columnheader", { name: /USD equivalent \(when available\)/i })).toBeInTheDocument();
    const row = await screen.findByRole("row", { name: /Electricity bill/ });
    await user.click(within(row).getAllByRole("button")[0]);

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/scheduled-payments/scheduled-payment-1",
      "payments-test-token",
      expect.objectContaining({ method: "PUT" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      paymentName: "Electricity bill",
      status: "paid",
      recurring: true,
      frequency: "monthly",
      reminderDays: 5,
      notes: "Keep the reminder details",
      exchangeRate: 83.25,
      inrEquivalent: 6660,
    });
  });

  it("edits a scheduled payment while preserving recurrence and reminder configuration", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "scheduled-payment-edit-1", paymentName: "Existing rent",
      amount: 1200, currency: "USD", category: "Housing", recipient: "Landlord",
      dueDate: "2026-12-15", frequency: "monthly", recurring: true,
      autoPay: false, status: "paid", exchangeRate: 83.25,
      inrEquivalent: 99900, reminderDays: 7, notes: "Preserve this note",
    }]);
    render(<ScheduledPaymentsPage />);

    const row = await screen.findByRole("row", { name: /Existing rent/ });
    await user.click(within(row).getAllByRole("button")[0]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit Payment" })).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText("Payment Name"));
    await user.type(within(dialog).getByLabelText("Payment Name"), "Updated rent");
    await user.clear(within(dialog).getByLabelText("Amount"));
    await user.type(within(dialog).getByLabelText("Amount"), "1250");
    await user.click(within(dialog).getByRole("button", { name: "Update Payment" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/scheduled-payments/scheduled-payment-edit-1",
      "payments-test-token", expect.objectContaining({ method: "PUT" }),
    ));
    const request = mocks.apiRequest.mock.calls[0][2] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      paymentName: "Updated rent", amount: 1250, status: "paid",
      recurring: true, frequency: "monthly", reminderDays: 7,
      notes: "Preserve this note", exchangeRate: 83.25,
      inrEquivalent: 104062.5,
    });
  });

  it("deletes a scheduled payment and reloads the collection", async () => {
    const user = userEvent.setup();
    mocks.apiGetAllPages.mockResolvedValueOnce([{
      id: "scheduled-payment-delete-1", paymentName: "One-time subscription",
      amount: 25, currency: "USD", category: "Subscriptions", recipient: null,
      dueDate: "2026-12-15", frequency: "once", recurring: false,
      autoPay: false, status: "paid", exchangeRate: 83.25,
      inrEquivalent: 2081.25, reminderDays: 3, notes: null,
    }]);
    render(<ScheduledPaymentsPage />);

    const row = await screen.findByRole("row", { name: /One-time subscription/ });
    await user.click(within(row).getAllByRole("button")[1]);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/scheduled-payments/scheduled-payment-delete-1",
      "payments-test-token", { method: "DELETE" },
    ));
    expect(await screen.findByText("No payments scheduled")).toBeInTheDocument();
  });

});
