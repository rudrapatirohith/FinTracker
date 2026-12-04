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

export type ConvertibleFinancialRecord = {
  amount: number
  currency: string | null
  exchangeRate?: number | null
  inrEquivalent?: number | null
}

/**
 * Converts one saved financial record using its own historical USD/INR rate.
 * Returns null when the record has no usable historical conversion data.
 * The caller must never replace null with a guessed/current rate.
 */
export function convertFinancialAmount(
  record: ConvertibleFinancialRecord,
  targetCurrency: "USD" | "INR",
): number | null {
  const amount = Number(record.amount)
  const sourceCurrency = (record.currency || "USD").toUpperCase()
  const rate = Number(record.exchangeRate)
  const inrEquivalent = record.inrEquivalent == null ? null : Number(record.inrEquivalent)

  if (!Number.isFinite(amount)) return null
  if (sourceCurrency === targetCurrency) return roundCurrencyAmount(amount)

  // Persisted equivalents are stored as positive magnitudes by several domain
  // APIs. Preserve the source record's direction so an expense or payment never
  // turns into a positive inflow when its equivalent is used for display.
  const signedInrEquivalent = inrEquivalent == null
    ? null
    : Math.abs(inrEquivalent) * Math.sign(amount)

  if (targetCurrency === "INR") {
    if (signedInrEquivalent != null && Number.isFinite(signedInrEquivalent)) {
      return roundCurrencyAmount(signedInrEquivalent)
    }
    if (sourceCurrency === "USD" && Number.isFinite(rate) && rate > 0) {
      return roundCurrencyAmount(amount * rate)
    }
    return null
  }

  if (signedInrEquivalent != null && Number.isFinite(signedInrEquivalent) && Number.isFinite(rate) && rate > 0) {
    return roundCurrencyAmount(signedInrEquivalent / rate)
  }
  if (sourceCurrency === "INR" && Number.isFinite(rate) && rate > 0) {
    return roundCurrencyAmount(amount / rate)
  }
  return null
}

export function aggregateFinancialAmounts<T extends ConvertibleFinancialRecord>(
  records: T[],
  targetCurrency: "USD" | "INR",
): { total: number; convertedCount: number; unavailableCount: number } {
  return records.reduce(
    (result, record) => {
      const converted = convertFinancialAmount(record, targetCurrency)
      if (converted == null) {
        result.unavailableCount += 1
      } else {
        result.total = roundCurrencyAmount(result.total + converted)
        result.convertedCount += 1
      }
      return result
    },
    { total: 0, convertedCount: 0, unavailableCount: 0 },
  )
}

export function formatFinancialAmount(
  record: ConvertibleFinancialRecord,
  targetCurrency: "USD" | "INR",
): string {
  const converted = convertFinancialAmount(record, targetCurrency)
  return converted == null
    ? `${formatCurrencyAmount(record.amount, record.currency || "USD")} · rate unavailable`
    : formatCurrencyAmount(converted, targetCurrency)
}

/**
 * Retrieves the USD-to-INR reference rate applicable to a historical calendar date.
 *
 * Frankfurter v2 may return the latest available observation on or before the
 * requested date when no rate was published that day (for example, weekends).
 * The returned date is kept so the UI can disclose the observation actually used.
 */
export interface HistoricalExchangeRate {
  requestedDate: string
  rateDate: string
  rate: number
}

const historicalExchangeRateRequests = new Map<string, Promise<HistoricalExchangeRate>>()

export function getHistoricalExchangeRate(date: string): Promise<HistoricalExchangeRate> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Promise.reject(new Error("A valid payment date is required to look up its historical exchange rate."))
  }

  const cachedRequest = historicalExchangeRateRequests.get(date)
  if (cachedRequest) return cachedRequest

  const request = (async () => {
    const response = await fetch(
      `https://api.frankfurter.dev/v2/rate/USD/INR?date=${encodeURIComponent(date)}`,
      { cache: "force-cache" },
    )
    if (!response.ok) {
      throw new Error(`Frankfurter could not provide a historical USD/INR rate for ${date} (HTTP ${response.status}).`)
    }

    const data = await response.json() as { date?: string; rate?: number; base?: string; quote?: string }
    const rate = Number(data.rate)
    if (
      data.base?.toUpperCase() !== "USD" ||
      data.quote?.toUpperCase() !== "INR" ||
      !Number.isFinite(rate) ||
      !isValidExchangeRate(rate) ||
      typeof data.date !== "string" ||
      data.date > date
    ) {
      throw new Error(`Frankfurter returned an invalid historical USD/INR rate for ${date}.`)
    }

    return { requestedDate: date, rateDate: data.date, rate }
  })()

  historicalExchangeRateRequests.set(date, request)
  void request.catch(() => historicalExchangeRateRequests.delete(date))
  return request
}

/**
 * Converts a calendar date into a local Date at noon for date-picker/display
 * components. Noon avoids DST transitions and, unlike parsing YYYY-MM-DD with
 * new Date(), never interprets a date-only value as midnight UTC.
 */
export function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) throw new Error("A date must use the YYYY-MM-DD format.")

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day, 12)

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error("The supplied calendar date is invalid.")
  }

  return date
}

/** Serializes a local calendar date without converting it through UTC. */
export function formatDateOnly(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** Returns today's date in the user's local calendar, not the UTC calendar. */
export function getTodayDateString(): string {
  return formatDateOnly(new Date())
}

/** Adds calendar days without relying on fixed 24-hour durations across DST. */
export function addDaysToDateOnly(value: string, days: number): string {
  if (!Number.isInteger(days)) throw new Error("Calendar-day offsets must be whole numbers.")
  const date = parseDateOnly(value)
  date.setDate(date.getDate() + days)
  return formatDateOnly(date)
}

/**
 * Formats a date-only API value as a local calendar date. Timestamp strings
 * and Date objects retain instant-based formatting for audit timestamps.
 */
export function formatDate(date: string | Date, pattern = "MMM d, yyyy"): string {
  const calendarDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? parseDateOnly(date)
    : date instanceof Date
      ? date
      : new Date(date)
  return format(calendarDate, pattern)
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

// Calculate and round an INR equivalent before it is sent or displayed as currency.
export function calculateINREquivalent(usdAmount: number, exchangeRate: number): number {
  if (!Number.isFinite(usdAmount) || !Number.isFinite(exchangeRate)) return 0
  return roundCurrencyAmount(usdAmount * exchangeRate)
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
    if (!Number.isFinite(rate) || rate <= 0 || rate >= 200) throw new Error("The exchange-rate provider returned an invalid USD/INR quote.")
    return rate
  } catch (error) {
    console.error("Failed to fetch exchange rate:", error)
    throw new Error("Unable to load a current USD/INR reference rate. Enter a verified rate manually before saving.")
  }
}

// Helper function to validate exchange rate
export function isValidExchangeRate(rate: number): boolean {
  return rate > 0 && rate < 200 // reasonable bounds for USD to INR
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
