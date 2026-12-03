import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aggregateFinancialAmounts,
  calculateINREquivalent,
  convertFinancialAmount,
  formatCurrencyAmount,
  formatFinancialAmount,
  isValidExchangeRate,
  roundCurrencyAmount,
} from "@/lib/utils";

describe("financial currency utilities", () => {
  it("rounds monetary values to two decimal places without floating-point drift", () => {
    expect(roundCurrencyAmount(0.1 + 0.2)).toBe(0.3);
    expect(roundCurrencyAmount(12.345)).toBe(12.35);
    expect(roundCurrencyAmount(Number.NaN)).toBe(0);
    expect(roundCurrencyAmount(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("calculates INR equivalents using the supplied historical rate", () => {
    expect(calculateINREquivalent(100, 83.125)).toBe(8312.5);
    expect(calculateINREquivalent(Number.NaN, 83)).toBe(0);
  });

  it("accepts only positive exchange rates inside the application's configured bounds", () => {
    expect(isValidExchangeRate(83.25)).toBe(true);
    expect(isValidExchangeRate(0)).toBe(false);
    expect(isValidExchangeRate(-1)).toBe(false);
    expect(isValidExchangeRate(200)).toBe(false);
    expect(isValidExchangeRate(Number.NaN)).toBe(false);
  });

  it("uses a saved INR equivalent before attempting a rate-based conversion", () => {
    expect(convertFinancialAmount(
      { amount: 100, currency: "USD", exchangeRate: 80, inrEquivalent: 8350.55 },
      "INR",
    )).toBe(8350.55);
  });

  it("preserves negative financial direction when converting an expense or payment", () => {
    expect(convertFinancialAmount(
      { amount: -100, currency: "USD", exchangeRate: 80, inrEquivalent: 8000 },
      "INR",
    )).toBe(-8000);
    expect(convertFinancialAmount(
      { amount: -8000, currency: "INR", exchangeRate: 80, inrEquivalent: 8000 },
      "USD",
    )).toBe(-100);
  });

  it("does not invent a conversion when the historical rate is missing", () => {
    expect(convertFinancialAmount(
      { amount: 100, currency: "EUR", exchangeRate: null, inrEquivalent: null },
      "INR",
    )).toBeNull();
    expect(formatFinancialAmount(
      { amount: 100, currency: "EUR", exchangeRate: null, inrEquivalent: null },
      "INR",
    )).toContain("rate unavailable");
  });

  it("aggregates converted and unavailable records independently", () => {
    expect(aggregateFinancialAmounts([
      { amount: 100, currency: "USD", exchangeRate: 80, inrEquivalent: 8000 },
      { amount: 50, currency: "INR", exchangeRate: null, inrEquivalent: null },
      { amount: 25, currency: "EUR", exchangeRate: null, inrEquivalent: null },
    ], "INR")).toEqual({
      total: 8050,
      convertedCount: 2,
      unavailableCount: 1,
    });
  });

  it("formats unsupported currency codes without crashing a financial screen", () => {
    expect(formatCurrencyAmount(12.5, "NOT_A_CURRENCY")).toContain("NOT_A_CURRENCY");
  });
});

describe("historical exchange-rate lookup", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects malformed dates before making a network request", async () => {
    const { getHistoricalExchangeRate } = await import("@/lib/utils");
    await expect(getHistoricalExchangeRate("2026-2-1")).rejects.toThrow(/valid payment date/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns and caches a valid historical observation", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      base: "USD", quote: "INR", date: "2026-01-30", rate: 83.125,
    }), { status: 200, headers: { "Content-Type": "application/json" } }));

    const { getHistoricalExchangeRate } = await import("@/lib/utils");
    const first = await getHistoricalExchangeRate("2026-01-31");
    const second = await getHistoricalExchangeRate("2026-01-31");

    expect(first).toEqual({ requestedDate: "2026-01-31", rateDate: "2026-01-30", rate: 83.125 });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a provider observation later than the requested date", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      base: "USD", quote: "INR", date: "2026-02-02", rate: 83, 
    }), { status: 200 }));

    const { getHistoricalExchangeRate } = await import("@/lib/utils");
    await expect(getHistoricalExchangeRate("2026-02-01")).rejects.toThrow(/invalid historical/i);
  });

  it("accepts a valid current USD/INR quote from the configured provider response", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      rates: { INR: 83.25 },
    }), { status: 200 }));

    const { getCurrentExchangeRate } = await import("@/lib/utils");
    await expect(getCurrentExchangeRate()).resolves.toBe(83.25);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.exchangerate-api.com/v4/latest/USD",
    );
  });

  it("rejects invalid current quotes and provider outages with a safe user-facing error", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      rates: { INR: 200 },
    }), { status: 200 }));

    const { getCurrentExchangeRate } = await import("@/lib/utils");
    await expect(getCurrentExchangeRate()).rejects.toThrow(/Unable to load a current USD\/INR reference rate/);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(getCurrentExchangeRate()).rejects.toThrow(/Unable to load a current USD\/INR reference rate/);
    consoleError.mockRestore();
  });
});
