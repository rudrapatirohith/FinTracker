"use client"

export const dynamic = "force-dynamic"

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { API, apiRequest } from "@/lib/api"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  Activity,
  Banknote,
  ArrowDownRight,
  ArrowUpDown,
  CalendarDays,
  CreditCard,
  Landmark,
  Receipt,
  RefreshCw,
  TrendingUp,
} from "lucide-react"
import { formatCurrency } from "@/lib/utils"
import { AnimatedCurrencyValue, AnimatedNumberValue } from "@/components/dashboard/animated-currency-value"

interface FinancialTrendRow {
  period: string
  metric: string
  currency: string
  totalAmount: number
  recordCount: number
}

interface FinancialReportRow {
  metric: string
  category: string
  currency: string
  totalAmount: number
  recordCount: number
  snapshotDate: string | null
}

interface AnalyticsRows {
  monthly: FinancialTrendRow[]
  weekly: FinancialTrendRow[]
  categories: FinancialReportRow[]
}

interface MonthPoint {
  key: string
  month: string
  income: number
  spending: number
  debtService: number
  transfers: number
  net: number
}

interface WeekPoint {
  week: string
  spending: number
  debtService: number
  transfers: number
}

interface CategoryPoint {
  category: string
  amount: number
  count: number
  percentage: number
}

interface PeriodTotals {
  income: number
  spending: number
  debtService: number
  transfers: number
  outflow: number
  net: number
  records: number
}

const CHART_COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
]

const INCOME_METRICS = new Set(["INCOME", "TRANSACTION_INCOME"])
const SPENDING_METRICS = new Set(["MONTHLY_EXPENSE", "TRANSACTION_EXPENSE", "SCHEDULED_PAYMENT"])
const DEBT_METRICS = new Set(["LOAN_PAYMENT"])
const NON_ACTIVITY_METRICS = new Set(["LOAN_OUTSTANDING"])

function addMetric(totals: PeriodTotals, metric: string, amount: number, count: number) {
  if (INCOME_METRICS.has(metric)) totals.income += amount
  else if (SPENDING_METRICS.has(metric)) totals.spending += amount
  else if (DEBT_METRICS.has(metric)) totals.debtService += amount
  else if (metric === "TRANSFER") totals.transfers += amount
  totals.records += count
}

function finishTotals(totals: PeriodTotals): PeriodTotals {
  // Loan repayments and scheduled-payment tracking are displayed separately;
  // the user's primary net cash-flow metric is income minus expenses and transfers.
  totals.outflow = totals.spending + totals.transfers
  totals.net = totals.income - totals.outflow
  return totals
}

function emptyTotals(): PeriodTotals {
  return { income: 0, spending: 0, debtService: 0, transfers: 0, outflow: 0, net: 0, records: 0 }
}

function localDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function currencyFormat(amount: number, currency: string) {
  try {
    return formatCurrency(amount, currency)
  } catch {
    return `${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`
  }
}

function deltaLabel(current: number, previous: number) {
  if (previous === 0) return current === 0 ? "No change" : "New activity"
  const delta = ((current - previous) / Math.abs(previous)) * 100
  return `${delta > 0 ? "+" : ""}${delta.toFixed(1)}%`
}

function metricForRow(row: FinancialTrendRow) {
  return row.metric
}

export default function AnalyticsPage() {
  const { user, accessToken, isLoading: authLoading } = useAuth()
  const [rows, setRows] = useState<AnalyticsRows | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [selectedPeriod, setSelectedPeriod] = useState("6months")
  const [selectedMonth, setSelectedMonth] = useState(localDate(new Date()).slice(0, 7))
  const [selectedCurrency, setSelectedCurrency] = useState("USD")
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)

  useEffect(() => {
    const motionPreference = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    if (!motionPreference) return
    const syncMotionPreference = () => setPrefersReducedMotion(motionPreference.matches)
    syncMotionPreference()
    motionPreference.addEventListener?.("change", syncMotionPreference)
    return () => motionPreference.removeEventListener?.("change", syncMotionPreference)
  }, [])

  const isAllTime = selectedPeriod === "alltime"
  const isMonthView = selectedPeriod === "month"
  const monthsBack = isMonthView ? 1 : selectedPeriod === "3months" ? 3 : selectedPeriod === "6months" ? 6 : 12

  const fetchAnalyticsData = useCallback(async () => {
    if (authLoading) return
    if (!accessToken) {
      setRows(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError("")
    try {
      const today = new Date()
      const [selectedYear, selectedMonthNumber] = selectedMonth.split("-").map(Number)
      const selectedMonthStart = new Date(selectedYear, selectedMonthNumber - 1, 1)
      const requestedMonthEnd = new Date(selectedYear, selectedMonthNumber, 0)
      // The API rejects future end dates. For the current month, report only
      // activity through today rather than requesting the not-yet-recorded days.
      const selectedMonthEnd = requestedMonthEnd > today ? today : requestedMonthEnd
      const currentStart = isMonthView ? selectedMonthStart : new Date(today.getFullYear(), today.getMonth() - monthsBack + 1, 1)
      const previousStart = isMonthView
        ? new Date(selectedYear, selectedMonthNumber - 2, 1)
        : new Date(today.getFullYear(), today.getMonth() - monthsBack * 2 + 1, 1)
      // The reporting API requires inclusive date boundaries. Year 0001 safely includes all history.
      const from = isAllTime ? "0001-01-01" : localDate(previousStart)
      const to = isMonthView ? localDate(selectedMonthEnd) : localDate(today)
      const currentFrom = isAllTime ? "0001-01-01" : localDate(currentStart)
      const currentTo = isMonthView ? localDate(selectedMonthEnd) : localDate(today)

      // Trend endpoints return source-specific, currency-separated rows.
      // Fetch two equal windows so comparisons use real prior-period activity.
      // Category totals are fetched for the current window only.
      const [monthly, weekly, categories] = await Promise.all([
        apiRequest<FinancialTrendRow[]>(`${API.analyticsMonthlyTrends}?from=${from}&to=${to}`, accessToken)
          .catch((cause) => { throw new Error(`Monthly trends: ${cause instanceof Error ? cause.message : "request failed"}`) }),
        apiRequest<FinancialTrendRow[]>(`${API.analyticsWeeklyTrends}?from=${currentFrom}&to=${currentTo}`, accessToken)
          .catch((cause) => { throw new Error(`Weekly trends: ${cause instanceof Error ? cause.message : "request failed"}`) }),
        apiRequest<FinancialReportRow[]>(`${API.analyticsCategories}?from=${currentFrom}&to=${currentTo}`, accessToken)
          .catch((cause) => { throw new Error(`Category analytics: ${cause instanceof Error ? cause.message : "request failed"}`) }),
      ])

      setRows({ monthly, weekly, categories })
    } catch (requestError) {
      console.error("Analytics request failed:", requestError)
      setRows(null)
      setError(requestError instanceof Error ? requestError.message : "We couldn't load your analytics.")
    } finally {
      setLoading(false)
    }
  }, [accessToken, authLoading, isAllTime, isMonthView, monthsBack, selectedMonth])

  useEffect(() => {
    void fetchAnalyticsData()
  }, [fetchAnalyticsData])

  const availableCurrencies = useMemo(() => {
    if (!rows) return ["USD"]
    return Array.from(new Set([
      ...rows.monthly.map((row) => row.currency),
      ...rows.categories.map((row) => row.currency),
    ].filter(Boolean))).sort()
  }, [rows])

  const currency = availableCurrencies.includes(selectedCurrency)
    ? selectedCurrency
    : availableCurrencies[0] || "USD"

  const analytics = useMemo(() => {
    if (!rows) return null

    const today = new Date()
    const [selectedYear, selectedMonthNumber] = selectedMonth.split("-").map(Number)
    const currentStart = isMonthView
      ? new Date(selectedYear, selectedMonthNumber - 1, 1)
      : new Date(today.getFullYear(), today.getMonth() - monthsBack + 1, 1)
    const currentStartKey = isAllTime
      ? "0001-01"
      : isMonthView ? selectedMonth : `${currentStart.getFullYear()}-${String(currentStart.getMonth() + 1).padStart(2, "0")}`

    const monthMap = new Map<string, MonthPoint>()
    // For All Time, begin at the first month that actually has returned activity
    // and fill the gaps through the current month so the chart remains continuous.
    const earliestPeriod = rows.monthly
      .filter((row) => row.currency === currency && !NON_ACTIVITY_METRICS.has(row.metric))
      .map((row) => row.period)
      .sort()[0]
    const chartStart = isAllTime && earliestPeriod
      ? new Date(`${earliestPeriod}-01T00:00:00`)
      : currentStart
    const chartMonthCount = isAllTime
      ? Math.max(1, (today.getFullYear() - chartStart.getFullYear()) * 12 + today.getMonth() - chartStart.getMonth() + 1)
      : monthsBack
    for (let index = 0; index < chartMonthCount; index++) {
      const date = new Date(chartStart.getFullYear(), chartStart.getMonth() + index, 1)
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
      monthMap.set(key, {
        key,
        month: date.toLocaleDateString("en-US", isAllTime ? { month: "short", year: "2-digit" } : { month: "short" }),
        income: 0,
        spending: 0,
        debtService: 0,
        transfers: 0,
        net: 0,
      })
    }

    const current = emptyTotals()
    const previous = emptyTotals()
    const monthValues = Array.from(monthMap.values())

    rows.monthly
      .filter((row) => row.currency === currency && !NON_ACTIVITY_METRICS.has(metricForRow(row)))
      .forEach((row) => {
        const point = monthMap.get(row.period)
        if (point) {
          if (INCOME_METRICS.has(row.metric)) point.income += Number(row.totalAmount)
          else if (SPENDING_METRICS.has(row.metric)) point.spending += Number(row.totalAmount)
          else if (DEBT_METRICS.has(row.metric)) point.debtService += Number(row.totalAmount)
          else if (row.metric === "TRANSFER") point.transfers += Number(row.totalAmount)
        }

        if (row.period >= currentStartKey) {
          addMetric(current, row.metric, Number(row.totalAmount), row.recordCount)
        } else {
          addMetric(previous, row.metric, Number(row.totalAmount), row.recordCount)
        }
      })

    monthValues.forEach((point) => {
      // Loan payments are tracked in the Loans workflow, not deducted from the main cash-flow metric.
      point.net = point.income - point.spending - point.transfers
    })

    finishTotals(current)
    finishTotals(previous)

    const weeklyMap = new Map<string, WeekPoint>()
    rows.weekly
      .filter((row) => row.currency === currency && !NON_ACTIVITY_METRICS.has(row.metric))
      .forEach((row) => {
        const point = weeklyMap.get(row.period) || {
          week: new Date(`${row.period}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
          spending: 0,
          debtService: 0,
          transfers: 0,
        }
        if (SPENDING_METRICS.has(row.metric)) point.spending += Number(row.totalAmount)
        else if (DEBT_METRICS.has(row.metric)) point.debtService += Number(row.totalAmount)
        else if (row.metric === "TRANSFER") point.transfers += Number(row.totalAmount)
        weeklyMap.set(row.period, point)
      })

    // Cashback is a refund/expense reduction, not a purchase category.
    // Keep it out of the pie chart so a negative reward cannot create an invalid slice.
    const cashbackRewards = rows.categories
      .filter((row) => row.currency === currency && SPENDING_METRICS.has(row.metric) && row.category === "Cashback & Rewards")
      .reduce((sum, row) => sum + Number(row.totalAmount), 0)

    const categoryMap = new Map<string, CategoryPoint>()
    rows.categories
      .filter((row) => row.currency === currency && SPENDING_METRICS.has(row.metric) && row.category !== "Cashback & Rewards")
      .forEach((row) => {
        const category = row.category || "Uncategorized"
        const point = categoryMap.get(category) || { category, amount: 0, count: 0, percentage: 0 }
        point.amount += Number(row.totalAmount)
        point.count += row.recordCount
        categoryMap.set(category, point)
      })

    const categoryTotal = Array.from(categoryMap.values()).reduce((sum, item) => sum + item.amount, 0)
    const categories = Array.from(categoryMap.values())
      .map((item) => ({ ...item, percentage: categoryTotal > 0 ? (item.amount / categoryTotal) * 100 : 0 }))
      .sort((left, right) => right.amount - left.amount)

    const incomeSourceMap = new Map<string, CategoryPoint>()
    rows.categories
      .filter((row) => row.currency === currency && INCOME_METRICS.has(row.metric))
      .forEach((row) => {
        const source = row.category || "Uncategorized"
        const point = incomeSourceMap.get(source) || { category: source, amount: 0, count: 0, percentage: 0 }
        point.amount += Number(row.totalAmount)
        point.count += row.recordCount
        incomeSourceMap.set(source, point)
      })
    const incomeSourceTotal = Array.from(incomeSourceMap.values()).reduce((sum, item) => sum + item.amount, 0)
    const incomeSources = Array.from(incomeSourceMap.values())
      .map((item) => ({ ...item, percentage: incomeSourceTotal > 0 ? (item.amount / incomeSourceTotal) * 100 : 0 }))
      .sort((left, right) => right.amount - left.amount)

    const debtRows = rows.categories.filter((row) => row.currency === currency && row.metric === "LOAN_OUTSTANDING")
    const currentDebt = debtRows.reduce((sum, row) => sum + Number(row.totalAmount), 0)
    const debtSnapshotDate = debtRows.find((row) => row.snapshotDate)?.snapshotDate ?? null

    return {
      current,
      previous,
      monthly: monthValues,
      weekly: Array.from(weeklyMap.entries()).sort(([left], [right]) => left.localeCompare(right)).slice(-10).map(([, value]) => value),
      categories,
      categorySpending: categoryTotal,
      cashbackRewards: Math.abs(cashbackRewards),
      incomeSources,
      currentDebt,
      debtSnapshotDate,
      savingsRate: current.income > 0 ? (current.net / current.income) * 100 : 0,
      comparisonLabel: isAllTime ? "across all recorded history" : `vs preceding ${monthsBack}-month window`,
    }
  }, [rows, currency, isAllTime, monthsBack])

  const format = (value: number) => currencyFormat(value, currency)

  if (loading || authLoading) {
    return (
      <div className="ft-page-workspace ft-analytics-page space-y-6">
        <div className="ft-analytics-heading"><div><span className="ft-analytics-kicker">FINANCIAL INTELLIGENCE / 01</span><h1>Analytics</h1><p>Understand the movement behind your money.</p></div></div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => <Card key={item} className="ft-analytics-metric"><CardContent className="space-y-3 p-5"><div className="h-3 w-24 animate-pulse rounded bg-muted" /><div className="h-8 w-36 animate-pulse rounded bg-muted" /><div className="h-3 w-28 animate-pulse rounded bg-muted" /></CardContent></Card>)}
        </div>
        <Card className="ft-analytics-panel"><CardContent className="h-[360px] animate-pulse bg-muted/50" /></Card>
      </div>
    )
  }

  if (!analytics) {
    return (
      <div className="ft-page-workspace ft-analytics-page space-y-5">
        <div className="ft-analytics-heading"><div><span className="ft-analytics-kicker">FINANCIAL INTELLIGENCE / 01</span><h1>Analytics</h1><p>Understand the movement behind your money.</p></div><button type="button" className="ft-analytics-refresh" onClick={() => void fetchAnalyticsData()}><RefreshCw size={15} /> Retry</button></div>
        <Card className="ft-analytics-empty"><CardContent className="py-14 text-center"><Activity className="mx-auto mb-4 h-8 w-8 text-muted-foreground" /><h2 className="text-lg font-semibold">Your analysis is taking a pause</h2><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{error || "Sign in again to load your financial activity."}</p></CardContent></Card>
      </div>
    )
  }

  const netPositive = analytics.current.net >= 0
  const currencyCount = availableCurrencies.length
  const chartCategories = analytics.categories.length > 7
    ? [
        ...analytics.categories.slice(0, 6),
        analytics.categories.slice(6).reduce((other, item) => ({
          category: "Additional categories",
          amount: other.amount + item.amount,
          count: other.count + item.count,
          percentage: other.percentage + item.percentage,
        }), { category: "Other", amount: 0, count: 0, percentage: 0 }),
      ]
    : analytics.categories

  return (
    <div className="ft-page-workspace ft-analytics-page space-y-7">
      <header className="ft-analytics-heading ft-scroll-scene">
        <div>
          <span className="ft-analytics-kicker">FINANCIAL INTELLIGENCE / 01</span>
          <h1>See the shape of your money.</h1>
          <p>One clear view of what came in, what went out, and what stayed with you.</p>
        </div>
        <div className="ft-analytics-controls">
          <label><span>PERIOD</span><Select value={selectedPeriod} onValueChange={setSelectedPeriod}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="month">Select month</SelectItem><SelectItem value="3months">Last 3 months</SelectItem><SelectItem value="6months">Last 6 months</SelectItem><SelectItem value="1year">Last 12 months</SelectItem><SelectItem value="alltime">All Time</SelectItem></SelectContent></Select></label>
          {isMonthView && <label><span>MONTH</span><Input type="month" value={selectedMonth} max={localDate(new Date()).slice(0, 7)} onChange={(event) => { if (event.target.value) setSelectedMonth(event.target.value) }} /></label>}
          <label><span>CURRENCY</span><Select value={currency} onValueChange={setSelectedCurrency}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{availableCurrencies.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></label>
          <button type="button" className="ft-analytics-refresh" onClick={() => void fetchAnalyticsData()} aria-label="Refresh analytics"><RefreshCw size={15} /></button>
        </div>
      </header>

      {error && <div className="ft-analytics-error" role="alert">{error}</div>}

      <section className="ft-analytics-lead ft-scroll-scene">
        <div className="ft-analytics-lead-copy">
          <span className="ft-analytics-kicker">NET CASH FLOW / SELECTED PERIOD</span>
          <strong className={netPositive ? "is-positive" : "is-negative"}><AnimatedCurrencyValue value={analytics.current.net} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong>
          <p>{netPositive ? "More money entered than left" : "More money left than entered"} during this period.</p>
          <div className="ft-analytics-lead-meta"><span><CalendarDays size={13} /> {isAllTime ? "All-time view" : isMonthView ? new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" }) : selectedPeriod === "3months" ? "3-month view" : selectedPeriod === "6months" ? "6-month view" : "12-month view"}</span><span><AnimatedNumberValue value={analytics.current.records} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /> recorded events</span></div>
        </div>
        <div className="ft-analytics-lead-side">
          <div className="ft-analytics-rate-ring" style={{ "--rate": `${Math.min(100, Math.max(0, analytics.savingsRate))}%` } as CSSProperties}>
            <div><strong>{analytics.savingsRate.toFixed(1)}%</strong><span>NET RETAINED</span></div>
          </div>
          <p>Net cash flow as a share of recorded income. This is not an investment or savings-account balance.</p>
        </div>
      </section>

      <section className="ft-analytics-metrics ft-scroll-scene">
        <article className="ft-analytics-metric ft-metric-income"><span><TrendingUp size={15} /> INCOME</span><strong><AnimatedCurrencyValue value={analytics.current.income} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong><small>{isAllTime ? analytics.comparisonLabel : `${deltaLabel(analytics.current.income, analytics.previous.income)} ${analytics.comparisonLabel}`}</small></article>
        <article className="ft-analytics-metric ft-metric-spend"><span><Receipt size={15} /> EVERYDAY SPENDING</span><strong><AnimatedCurrencyValue value={analytics.current.spending} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong><small>{isAllTime ? analytics.comparisonLabel : `${deltaLabel(analytics.current.spending, analytics.previous.spending)} ${analytics.comparisonLabel}`}</small></article>
        <article className="ft-analytics-metric ft-metric-debt"><span><CreditCard size={15} /> LOAN PAYMENTS (TRACKED)</span><strong><AnimatedCurrencyValue value={analytics.current.debtService} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong><small>Loan repayments are tracked separately and excluded from net cash flow</small></article>
        <article className="ft-analytics-metric ft-metric-transfer"><span><ArrowUpDown size={15} /> COMPLETED TRANSFERS</span><strong><AnimatedCurrencyValue value={analytics.current.transfers} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong><small>Completed records only; pending and failed are excluded</small></article>
      </section>

      <section className="ft-analytics-section ft-scroll-scene">
        <div className="ft-analytics-section-heading"><div><span className="ft-analytics-kicker">01 / CASH FLOW</span><h2>Where your money moves</h2><p>Monthly totals by financial activity. Loan payments are tracked separately and excluded from net cash flow. Pending and failed transfers are excluded.</p></div><Badge variant="outline">{currency} · {isAllTime ? "All Time" : isMonthView ? new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : `${monthsBack} months`}</Badge></div>
        <Card className="ft-analytics-panel">
          <CardContent className="p-5 pt-6">
            <div className="ft-analytics-legend"><span><i className="income" />Income</span><span><i className="spending" />Spending</span><span><i className="debt" />Loan payments (tracking)</span><span><i className="transfer" />Transfers</span></div>
            <ResponsiveContainer width="100%" height={330}>
              <AreaChart data={analytics.monthly} margin={{ top: 12, right: 10, left: 2, bottom: 0 }}>
                <defs>
                  <linearGradient id="ftIncomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--chart-2))" stopOpacity={0.25} /><stop offset="100%" stopColor="hsl(var(--chart-2))" stopOpacity={0} /></linearGradient>
                  <linearGradient id="ftSpendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--chart-3))" stopOpacity={0.2} /><stop offset="100%" stopColor="hsl(var(--chart-3))" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tickMargin={12} />
                <YAxis axisLine={false} tickLine={false} tickMargin={10} tickFormatter={(value) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value)} />
                <Tooltip formatter={(value) => format(typeof value === "number" ? value : Number(value ?? 0))} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12, boxShadow: "0 16px 40px hsl(var(--ft-shadow) / .16)" }} />
                <Area isAnimationActive={!prefersReducedMotion} animationDuration={820} type="monotone" dataKey="income" name="Income" stroke="hsl(var(--chart-2))" strokeWidth={2.5} fill="url(#ftIncomeFill)" activeDot={{ r: 5, strokeWidth: 0 }} />
                <Area isAnimationActive={!prefersReducedMotion} animationDuration={820} type="monotone" dataKey="spending" name="Everyday spending" stroke="hsl(var(--chart-3))" strokeWidth={2} fill="url(#ftSpendFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
                <Area isAnimationActive={!prefersReducedMotion} animationDuration={820} type="monotone" dataKey="debtService" name="Loan payments (tracking)" stroke="hsl(var(--chart-4))" strokeWidth={2} fill="transparent" activeDot={{ r: 4, strokeWidth: 0 }} />
                <Area isAnimationActive={!prefersReducedMotion} animationDuration={820} type="monotone" dataKey="transfers" name="Transfers" stroke="hsl(var(--chart-5))" strokeWidth={2} fill="transparent" activeDot={{ r: 4, strokeWidth: 0 }} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </section>

      <section className="ft-analytics-grid ft-scroll-scene">
        <Card className="ft-analytics-panel">
          <CardHeader className="ft-analytics-card-heading"><div><span className="ft-analytics-kicker">02 / SPENDING MIX</span><CardTitle>What everyday spending is made of</CardTitle><CardDescription>Purchase categories net of merchant refunds. Cashback rewards are shown separately; loan payments and transfers stay separate.</CardDescription></div></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-[minmax(170px,.85fr)_1fr] md:items-center">
            {analytics.categories.length > 0 ? <>
              <div className="relative h-[230px]">
                <ResponsiveContainer width="100%" height="100%"><PieChart><Pie isAnimationActive={!prefersReducedMotion} animationDuration={820} data={chartCategories} dataKey="amount" nameKey="category" innerRadius={66} outerRadius={94} paddingAngle={3} stroke="none">{chartCategories.map((item, index) => <Cell key={item.category} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}</Pie><Tooltip formatter={(value) => format(typeof value === "number" ? value : Number(value ?? 0))} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} /></PieChart></ResponsiveContainer>
                <div className="ft-analytics-donut-center"><strong><AnimatedCurrencyValue value={analytics.categorySpending} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong><span>CATEGORY NET SPEND</span></div>
              </div>
              <div className="ft-category-list">{chartCategories.map((item, index) => <div className="ft-category-row" key={item.category}><div className="ft-category-line"><span><i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />{item.category}</span><strong>{format(item.amount)}</strong></div><div className="ft-category-track"><i style={{ width: `${item.percentage}%`, background: CHART_COLORS[index % CHART_COLORS.length] }} /></div><small>{item.percentage.toFixed(1)}% · {item.count} {item.count === 1 ? "record" : "records"}</small></div>)}{analytics.cashbackRewards > 0 && <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm"><span className="text-muted-foreground">Cashback &amp; rewards (expense reduction)</span><strong className="text-emerald-600">{"−" + format(analytics.cashbackRewards)}</strong></div>}</div>
            </> : <div className="ft-analytics-no-data"><Receipt size={22} /><strong>No everyday spending recorded</strong><span>Once expense records are available, category analysis will appear here.</span></div>}
          </CardContent>
        </Card>

        <Card className="ft-analytics-panel">
          <CardHeader className="ft-analytics-card-heading"><div><span className="ft-analytics-kicker">03 / WEEKLY RHYTHM</span><CardTitle>Outflow through the weeks</CardTitle><CardDescription>Spending, debt and bills, and completed transfers — separated by type.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {analytics.weekly.length > 0 ? <ResponsiveContainer width="100%" height={280}><BarChart data={analytics.weekly} barSize={19} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}><CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" /><XAxis dataKey="week" axisLine={false} tickLine={false} tick={{ fontSize: 10 }} /><YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} tickFormatter={(value) => new Intl.NumberFormat("en-US", { notation: "compact" }).format(value)} /><Tooltip formatter={(value) => format(typeof value === "number" ? value : Number(value ?? 0))} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} /><Bar isAnimationActive={!prefersReducedMotion} animationDuration={720} dataKey="spending" name="Spending" stackId="outflow" fill="hsl(var(--chart-3))" radius={[0, 0, 3, 3]} /><Bar isAnimationActive={!prefersReducedMotion} animationDuration={720} dataKey="debtService" name="Loan payments (tracking)" stackId="outflow" fill="hsl(var(--chart-4))" /><Bar isAnimationActive={!prefersReducedMotion} animationDuration={720} dataKey="transfers" name="Transfers" stackId="outflow" fill="hsl(var(--chart-5))" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="ft-analytics-no-data"><Activity size={22} /><strong>No weekly outflow in this period</strong><span>Recorded spending, payments and transfers will appear here.</span></div>}
            <div className="ft-analytics-weekly-note"><span><ArrowDownRight size={14} /> Cash leaving your tracked records</span><strong><AnimatedCurrencyValue value={analytics.current.outflow} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong></div>
          </CardContent>
        </Card>
      </section>

      <section className="ft-analytics-section ft-scroll-scene">
        <div className="ft-analytics-section-heading"><div><span className="ft-analytics-kicker">04 / INCOME COMPOSITION</span><h2>Where your income comes from</h2><p>Recorded income sources in the selected currency, ranked by contribution.</p></div></div>
        <Card className="ft-analytics-panel">
          <CardContent className="grid gap-5 p-5 md:grid-cols-[minmax(180px,.55fr)_1fr] md:items-center">
            <div className="ft-income-source-summary"><span>RECORDED INCOME</span><strong>{format(analytics.current.income)}</strong><small>{analytics.incomeSources.reduce((sum, item) => sum + item.count, 0)} income records in this period</small></div>
            {analytics.incomeSources.length > 0 ? <div className="ft-income-source-list">{analytics.incomeSources.map((item, index) => <div className="ft-income-source-row" key={item.category}><div className="ft-category-line"><span><i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />{item.category}</span><strong>{format(item.amount)}</strong></div><div className="ft-category-track"><i style={{ width: `${item.percentage}%`, background: CHART_COLORS[index % CHART_COLORS.length] }} /></div><small>{item.percentage.toFixed(1)}% · {item.count} {item.count === 1 ? "record" : "records"}</small></div>)}</div> : <div className="ft-analytics-no-data"><Banknote size={22} /><strong>No income sources recorded</strong><span>Income source analysis will appear when records are available.</span></div>}
          </CardContent>
        </Card>
      </section>

      <section className="ft-analytics-balance-band ft-scroll-scene">
        <div><span className="ft-analytics-kicker">05 / CURRENT OBLIGATIONS</span><h2>Debt is a balance, not a monthly expense.</h2><p>Outstanding principal is shown separately from payments made during the selected period.</p></div>
        <div className="ft-analytics-balance-value"><span><Landmark size={15} /> CURRENT LOAN BALANCE</span><strong><AnimatedCurrencyValue value={analytics.currentDebt} currency={currency} resetKey={`${user?.id ?? "anonymous"}:${currency}`} /></strong><small>{analytics.debtSnapshotDate ? `Snapshot as of ${new Date(`${analytics.debtSnapshotDate}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "Current recorded balance"}</small></div>
      </section>

      <footer className="ft-analytics-footnote"><span><Activity size={13} /> Based on recorded activity, not connected bank feeds. Completed transfers only.</span><span>{currencyCount > 1 ? "Currencies are kept separate; no estimated FX conversion is applied." : `All values are shown in ${currency}.`}</span></footer>
    </div>
  )
}
