import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { format } from "date-fns"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number, currency = "USD"): string {
  if (currency === "INR") {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatUSD(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

/**
 * Formats a currency amount without converting it into another currency.
 * Invalid currency codes fall back to a readable amount + code instead of
 * crashing a financial screen.
 */
export function formatCurrencyAmount(amount: number, currency = "USD"): string {
  const code = currency.trim().toUpperCase() || "USD"
  try {
    return formatCurrency(amount, code)
  } catch {
    return `${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${code}`
  }
}

/** Formats a set of currency totals while keeping each currency independent. */
export function formatCurrencyTotals(totals: Record<string, number>): string {
  const entries = Object.entries(totals)
    .filter(([, amount]) => Number.isFinite(amount))
    .sort(([left], [right]) => left.localeCompare(right))
  return entries.length
    ? entries.map(([currency, amount]) => formatCurrencyAmount(amount, currency)).join(" · ")
    : "—"
}

/** Rounds a finite JavaScript number to the minor unit used by currency inputs. */
export function roundCurrencyAmount(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.round((amount + Number.EPSILON * Math.max(1, Math.abs(amount))) * 100) / 100
}

export function formatDate(date: string | Date): string {
  return format(new Date(date), "MMM d, yyyy")
}

export function formatDateTime(date: string | Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date))
}

export function calculateLoanProgress(principal: number, current: number): number {
  if (principal === 0) return 0
  return ((principal - current) / principal) * 100
}

export function generateReferenceNumber(): string {
  return "TXN" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 5).toUpperCase()
}

// Helper function to calculate INR equivalent with manual exchange rate
export function calculateINREquivalent(usdAmount: number, exchangeRate: number): number {
  return usdAmount * exchangeRate
}

// Helper function to format dual currency display with custom rate
export function formatDualCurrency(usdAmount: number, exchangeRate: number): string {
  const inrAmount = calculateINREquivalent(usdAmount, exchangeRate)
  return `${formatUSD(usdAmount)} (₹${inrAmount.toLocaleString("en-IN", { maximumFractionDigits: 2 })} @ ₹${exchangeRate})`
}

// Helper function to get current exchange rate from API
export async function getCurrentExchangeRate(): Promise<number> {
  try {
    const response = await fetch("https://api.exchangerate-api.com/v4/latest/USD")
    if (!response.ok) throw new Error(`Exchange-rate service returned HTTP ${response.status}.`)
    const data = await response.json() as { rates?: { INR?: number } }
    const rate = Number(data.rates?.INR)
    return Number.isFinite(rate) && rate > 0 ? rate : 83.25 // reference fallback when the quote is unavailable
  } catch (error) {
    console.error("Failed to fetch exchange rate:", error)
    return 83.25 // fallback rate
  }
}

// Helper function to validate exchange rate
export function isValidExchangeRate(rate: number): boolean {
  return rate > 0 && rate < 200 // reasonable bounds for USD to INR
}

// Fallback INR-to-USD rate (1 USD = 83 INR)
const INR_TO_USD_RATE = 83

/**
 * Convert an amount to USD.
 * If currency is already USD (or omitted), returns the amount unchanged.
 * If currency is INR, divides by the fallback rate.
 */
export function toUSD(amount: number, currency: string = "USD"): number {
  if (currency === "INR") {
    return amount / INR_TO_USD_RATE
  }
  return amount
}

/** Format a number as a USD string, e.g. "$1,234.56" */
export function formatUSDDisplay(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}
