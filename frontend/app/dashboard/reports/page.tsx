"use client"

export const dynamic = "force-dynamic"

import { useCallback, useEffect, useState } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { API, apiGetAllPages, apiRequest } from "@/lib/api"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AnimatedFinancialValue } from "@/components/dashboard/animated-financial-value"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Download, FileText, CalendarIcon, TrendingUp, TrendingDown, PieChart as PieChartIcon, BarChart3, Percent } from "lucide-react"
import { cn, convertFinancialAmount, formatCurrencyAmount } from "@/lib/utils"
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider"
import { format } from "date-fns"

interface ReportData {
  currency: string
  activityCount: number
  totalIncome: number
  totalExpenses: number
  netCashFlow: number
  savingsRate: number
  categoryTotal: number
  categoryBreakdown: Array<{ category: string; amount: number; percentage: number }>
  monthlyTrends: Array<{ month: string; income: number; expenses: number }>
  loanSummary: {
    totalDebt: number
    totalPaid: number
    averageProgress: number
  }
  transferSummary: {
    totalSent: number
    totalFees: number
    averageRate: number
  }
}

const reportTypes = [
  { value: "monthly", label: "Monthly Report" },
  { value: "quarterly", label: "Quarterly Report" },
  { value: "yearly", label: "Yearly Report" },
  { value: "custom", label: "Custom Date Range" },
]

const exportFormats = [
  { value: "pdf", label: "PDF Report — coming soon", icon: FileText },
  { value: "excel", label: "Excel Spreadsheet — coming soon", icon: BarChart3 },
  { value: "csv", label: "CSV Data", icon: TrendingUp },
]

interface FinancialReportRow {
  metric: string
  category: string
  currency: string
  totalAmount: number
  recordCount: number
  snapshotDate: string | null
}
interface FinancialTrendRow {
  period: string
  metric: string
  currency: string
  totalAmount: number
  recordCount: number
}
interface LoanReportRow {
  id: string
  currentBalance: number
  principalAmount: number
  currency: string
  exchangeRate?: number | null
}
interface TransferReportRow {
  transferDate: string
  amountSent: number
  currencySent: string
  transferFee: number | null
  exchangeRate: number
  usdToInrRate?: number | null
  inrEquivalent?: number | null
  status?: string | null
}

const INCOME_METRICS = new Set(["INCOME", "TRANSACTION_INCOME"])
const SPENDING_METRICS = new Set(["MONTHLY_EXPENSE", "TRANSACTION_EXPENSE", "SCHEDULED_PAYMENT"])
const REPORT_CHART_COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
]

export default function ExportReportsPage() {
  const { accessToken, isLoading: authLoading } = useAuth()
  const { displayCurrency, setDisplayCurrency } = useDisplayCurrency()
  const [reportData, setReportData] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [selectedReportType, setSelectedReportType] = useState("monthly")
  const [selectedFormat, setSelectedFormat] = useState("csv")
  const [currencyOverride, setCurrencyOverride] = useState<string | null>(null)
  const [availableCurrencies, setAvailableCurrencies] = useState<string[]>(["USD", "INR"])
  const [dateFrom, setDateFrom] = useState<Date>()
  const [dateTo, setDateTo] = useState<Date>()
  const [reportError, setReportError] = useState("")
  const [exportNotice, setExportNotice] = useState("")
  const requestedCurrency = currencyOverride ?? displayCurrency

  const generateReport = useCallback(async () => {
    if (authLoading) return
    if (!accessToken) {
      setLoading(false)
      setReportData(null)
      setReportError("Sign in again to load your financial report.")
      return
    }
    setLoading(true)
    setReportError("")
    try {
      let startDate: Date
      let endDate = new Date()
      switch (selectedReportType) {
        case "monthly":
          startDate = new Date(endDate.getFullYear(), endDate.getMonth(), 1)
          break
        case "quarterly": {
          const quarter = Math.floor(endDate.getMonth() / 3)
          startDate = new Date(endDate.getFullYear(), quarter * 3, 1)
          break
        }
        case "yearly":
          startDate = new Date(endDate.getFullYear(), 0, 1)
          break
        case "custom":
          startDate = dateFrom || new Date(endDate.getFullYear(), 0, 1)
          endDate = dateTo || endDate
          break
        default:
          startDate = new Date(endDate.getFullYear(), endDate.getMonth(), 1)
      }
      const asLocalDate = (date: Date) => {
        const year = date.getFullYear()
        const month = String(date.getMonth() + 1).padStart(2, "0")
        const day = String(date.getDate()).padStart(2, "0")
        return `${year}-${month}-${day}`
      }
      const query = `?from=${asLocalDate(startDate)}&to=${asLocalDate(endDate)}`
      const [summaryRows, trendRows, loanPage, transferPage] = await Promise.all([
        apiRequest<FinancialReportRow[]>(`${API.reportsSummary}${query}`, accessToken),
        apiRequest<FinancialTrendRow[]>(`${API.analyticsMonthlyTrends}${query}`, accessToken),
        apiGetAllPages<LoanReportRow>(`${API.loans}?sort=createdAt,desc`, accessToken),
        apiGetAllPages<TransferReportRow>(`${API.transfers}?sort=transferDate,desc`, accessToken),
      ])

      const currencies = Array.from(new Set([
        ...summaryRows.map((row) => row.currency),
        ...trendRows.map((row) => row.currency),
        ...loanPage.map((loan) => loan.currency),
        ...transferPage.map((transfer) => transfer.currencySent),
      ].filter(Boolean))).sort()
      setAvailableCurrencies(Array.from(new Set(["USD", "INR", ...currencies])))
      const currency = currencies.includes(requestedCurrency) || requestedCurrency === "USD" || requestedCurrency === "INR"
        ? requestedCurrency
        : currencies[0] || "USD"
      const convertAmount = (amount: number, sourceCurrency: string, exchangeRate?: number | null, inrEquivalent?: number | null) => {
        if (currency === "USD" || currency === "INR") {
          return convertFinancialAmount({ amount, currency: sourceCurrency, exchangeRate, inrEquivalent }, currency)
        }
        return sourceCurrency === currency ? amount : null
      }

      const incomeRows = summaryRows.filter((row) => row.currency === currency && INCOME_METRICS.has(row.metric))
      const expenseRows = summaryRows.filter((row) => row.currency === currency && SPENDING_METRICS.has(row.metric))
      const totalIncome = incomeRows.reduce((sum, row) => sum + Number(row.totalAmount), 0)
      const totalExpenses = expenseRows.reduce((sum, row) => sum + Number(row.totalAmount), 0)
      // Loan payments are tracking-only. Completed transfers reduce cash flow,
      // but neither transfers nor loan payments belong in everyday spending.
      const completedTransferRows = summaryRows.filter((row) => row.currency === currency && row.metric === "TRANSFER")
      const completedTransferTotal = completedTransferRows.reduce((sum, row) => sum + Number(row.totalAmount), 0)
      const netCashFlow = totalIncome - totalExpenses - completedTransferTotal

      const categoryMap = new Map<string, number>()
      expenseRows.filter((row) => row.category !== "Cashback & Rewards").forEach((row) => {
        const category = row.category || "Other"
        categoryMap.set(category, (categoryMap.get(category) || 0) + Number(row.totalAmount))
      })
      const categoryAmounts = Array.from(categoryMap.values())
      const categoryTotal = categoryAmounts.reduce((sum, amount) => sum + amount, 0)
      const positiveCategoryTotal = categoryAmounts.reduce((sum, amount) => sum + Math.max(0, amount), 0)
      const categoryBreakdown = Array.from(categoryMap.entries())
        .map(([category, amount]) => ({
          category,
          amount,
          percentage: positiveCategoryTotal > 0 ? (Math.max(0, amount) / positiveCategoryTotal) * 100 : 0,
        }))
        .sort((left, right) => Math.abs(right.amount) - Math.abs(left.amount))

      const loanBalances = loanPage.map((loan) => ({
        current: convertAmount(Number(loan.currentBalance), loan.currency, loan.exchangeRate),
        principal: convertAmount(Number(loan.principalAmount), loan.currency, loan.exchangeRate),
      }))
      const totalDebt = loanBalances.reduce((sum, loan) => sum + (loan.current ?? 0), 0)
      const totalPrincipal = loanBalances.reduce((sum, loan) => sum + (loan.principal ?? 0), 0)
      const totalPaid = Math.max(0, totalPrincipal - totalDebt)
      const averageProgress = totalPrincipal > 0 ? (totalPaid / totalPrincipal) * 100 : 0

      const transfersInRange = transferPage.filter((transfer) =>
        transfer.status?.toUpperCase() === "COMPLETED" &&
        transfer.transferDate >= asLocalDate(startDate) && transfer.transferDate <= asLocalDate(endDate)
      )
      const totalSent = transfersInRange.reduce((sum, item) => sum + (convertAmount(
        Number(item.amountSent), item.currencySent, item.usdToInrRate, item.inrEquivalent,
      ) ?? 0), 0)
      const totalFees = transfersInRange.reduce((sum, item) => sum + (convertAmount(
        Number(item.transferFee ?? 0), item.currencySent, item.usdToInrRate,
      ) ?? 0), 0)
      const averageRate = transfersInRange.length > 0
        ? transfersInRange.reduce((sum, item) => sum + Number(item.exchangeRate), 0) / transfersInRange.length
        : 0

      const monthlyMap = new Map<string, { income: number; expenses: number }>()
      trendRows.forEach((row) => {
        if (row.currency !== currency) return
        const current = monthlyMap.get(row.period) ?? { income: 0, expenses: 0 }
        const amount = Number(row.totalAmount)
        if (INCOME_METRICS.has(row.metric)) current.income += amount
        else if (SPENDING_METRICS.has(row.metric)) current.expenses += amount
        monthlyMap.set(row.period, current)
      })
      const monthlyTrends = Array.from(monthlyMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([period, values]) => ({
        month: new Date(`${period}-01T00:00:00`).toLocaleDateString("en-US", { month: "short" }),
        income: values.income,
        expenses: values.expenses,
      }))

      setReportData({
        currency,
        activityCount: [...incomeRows, ...expenseRows, ...completedTransferRows].reduce((sum, row) => sum + row.recordCount, 0),
        totalIncome,
        totalExpenses,
        netCashFlow,
        savingsRate: totalIncome > 0 ? (netCashFlow / totalIncome) * 100 : 0,
        categoryTotal,
        categoryBreakdown,
        monthlyTrends,
        loanSummary: { totalDebt, totalPaid, averageProgress },
        transferSummary: { totalSent, totalFees, averageRate },
      })
    } catch (error) {
      console.error("Error generating report:", error)
      setReportData(null)
      setReportError(error instanceof Error ? error.message : "We couldn't load your report.")
    } finally {
      setLoading(false)
    }
  }, [accessToken, authLoading, selectedReportType, dateFrom, dateTo, requestedCurrency])

  useEffect(() => {
    void generateReport()
  }, [generateReport])

  /**
   * Downloads the complete report currently shown on screen.
   *
   * CSV is the only enabled export format today. Keep the export honest:
   * include every report section rather than exporting only categories.
   */
  const handleExport = async () => {
    if (!reportData) return
    setGenerating(true)
    setExportNotice("")
    try {
      const escapeCsvCell = (value: string | number) => {
        const text = String(value)
        return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
      }
      const rows: Array<Array<string | number>> = [
        ["Section", "Metric", "Value", "Currency", "Details"],
        ["Summary", "Total income", reportData.totalIncome, reportData.currency, ""],
        ["Summary", "Total expenses", reportData.totalExpenses, reportData.currency, ""],
        ["Summary", "Net cash flow", reportData.netCashFlow, reportData.currency, ""],
        ...reportData.categoryBreakdown.map((item) => [
          "Category breakdown", item.category, item.amount, reportData.currency, `${item.percentage.toFixed(2)}% of expenses`,
        ]),
        ...reportData.monthlyTrends.map((item) => [
          "Monthly trend", item.month, `Income: ${item.income}; Expenses: ${item.expenses}`, reportData.currency, "",
        ]),
        ["Loans", "Remaining debt", reportData.loanSummary.totalDebt, reportData.currency, ""],
        ["Loans", "Total paid off", reportData.loanSummary.totalPaid, reportData.currency, ""],
        ["Loans", "Average progress", `${reportData.loanSummary.averageProgress.toFixed(2)}%`, "", ""],
        ["Transfers", "Total sent", reportData.transferSummary.totalSent, reportData.currency, ""],
        ["Transfers", "Total fees", reportData.transferSummary.totalFees, reportData.currency, ""],
        ["Transfers", "Average exchange rate", reportData.transferSummary.averageRate.toFixed(4), "", ""],
      ]
      const csvContent = "\uFEFF" + rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n")
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
      const url = window.URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = `fintracker-report-${format(new Date(), "yyyy-MM-dd")}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000)
      setExportNotice("CSV report downloaded.")
    } catch (error) {
      console.error("Error exporting report:", error)
      setExportNotice("We couldn't export this report. Please try again.")
    } finally {
      setGenerating(false)
    }
  }

  if (loading) {
    return (
      <div className="ft-page-workspace ft-reports-page space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reports</h1>
          <p className="text-muted-foreground">A clear view of income, spending, and current obligations.</p>
        </div>
        <div className="ft-report-kpi-grid">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="ft-report-kpi"><CardContent className="space-y-3 p-5"><div className="h-3 w-24 animate-pulse rounded bg-muted" /><div className="h-8 w-36 animate-pulse rounded bg-muted" /><div className="h-3 w-28 animate-pulse rounded bg-muted" /></CardContent></Card>
          ))}
        </div>
        <Card className="ft-report-panel"><CardContent className="h-[340px] animate-pulse bg-muted/40" /></Card>
      </div>
    )
  }

  const categoryChartData = reportData?.categoryBreakdown.filter((category) => category.amount > 0) ?? []

  return (
    <div className="ft-page-workspace ft-reports-page space-y-6">
      <header className="ft-reports-heading">
        <div>
          <span className="ft-analytics-kicker">FINANCIAL OVERVIEW / SELECTED PERIOD</span>
          <h1>Reports</h1>
          <p>See the movement behind your money, with transfers and loan tracking kept clear.</p>
        </div>
        <div className="ft-reports-period-chip"><CalendarIcon size={14} /><span>{reportData?.currency ?? requestedCurrency} · {reportTypes.find((item) => item.value === selectedReportType)?.label}</span></div>
      </header>

      {/* Report Configuration */}
      <Card className="ft-report-controls">
        <CardHeader className="ft-report-controls-heading">
          <div><CardTitle>Reporting period</CardTitle><CardDescription>Choose a time window and display currency. USD/INR views use saved per-record rates; rows without a rate and other currencies stay separate.</CardDescription></div>
          {reportData && <Button onClick={handleExport} disabled={generating} className="ft-report-export">
            {generating ? <><span className="mr-2 h-4 w-4 animate-spin rounded-full border-b-2 border-current" />Preparing CSV…</> : <><Download className="mr-2 h-4 w-4" />Export CSV</>}
          </Button>}
        </CardHeader>
        <CardContent className="pt-0">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Report Type</label>
              <Select value={selectedReportType} onValueChange={setSelectedReportType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reportTypes.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="report-display-currency">Display currency</label>
              <Select value={currencyOverride ?? displayCurrency} onValueChange={(value) => { if (value === "USD" || value === "INR") { setCurrencyOverride(null); setDisplayCurrency(value) } else setCurrencyOverride(value) }}>
                <SelectTrigger id="report-display-currency" aria-label="Display currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {availableCurrencies.map((currency) => (
                    <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Export Format</label>
              <Select value={selectedFormat} onValueChange={setSelectedFormat}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {exportFormats.map((format) => (
                    <SelectItem key={format.value} value={format.value} disabled={format.value !== "csv"}>
                      <div className="flex items-center gap-2">
                        <format.icon className="h-4 w-4" />
                        {format.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedReportType === "custom" && (
              <>
                <div className="space-y-2">
                  <label className="text-sm font-medium">From Date</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !dateFrom && "text-muted-foreground",
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {dateFrom ? format(dateFrom, "PPP") : "Pick a date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} initialFocus />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">To Date</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn("w-full justify-start text-left font-normal", !dateTo && "text-muted-foreground")}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {dateTo ? format(dateTo, "PPP") : "Pick a date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar mode="single" selected={dateTo} onSelect={setDateTo} initialFocus />
                    </PopoverContent>
                  </Popover>
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {reportData && reportData.activityCount === 0 && <div className="ft-analytics-empty-note" role="status">
        No income, expenses, or completed transfers are recorded in {reportData.currency} for this period. Choose another recorded currency or period to view activity.
      </div>}

      {exportNotice && <p className="ft-report-export-notice" role={exportNotice.startsWith("We couldn't") ? "alert" : "status"}>{exportNotice}</p>}
      {!reportData && <Card className="ft-report-empty"><CardContent className="py-12 text-center"><FileText className="mx-auto mb-3 h-7 w-7 text-muted-foreground" /><h2 className="text-lg font-semibold">Your report is unavailable</h2><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{reportError || "There is no report data to show right now."}</p><Button variant="outline" className="mt-5" onClick={() => void generateReport()}>Try again</Button></CardContent></Card>}

      {reportData && (
        <>
          {/* Financial Summary */}
          <section className="ft-report-kpi-grid" aria-label="Financial summary">
            <Card className="ft-report-kpi ft-report-kpi-income">
              <CardHeader className="ft-report-kpi-header">
                <CardTitle>Income</CardTitle>
                <TrendingUp />
              </CardHeader>
              <CardContent className="ft-report-kpi-content">
                <strong><AnimatedFinancialValue value={reportData.totalIncome} currency={reportData.currency} /></strong>
                <span>Recorded in this period</span>
              </CardContent>
            </Card>

            <Card className="ft-report-kpi ft-report-kpi-expenses">
              <CardHeader className="ft-report-kpi-header">
                <CardTitle>Expenses</CardTitle>
                <TrendingDown />
              </CardHeader>
              <CardContent className="ft-report-kpi-content">
                <strong><AnimatedFinancialValue value={reportData.totalExpenses} currency={reportData.currency} /></strong>
                <span>Net of refunds · paid bills included</span>
              </CardContent>
            </Card>

            <Card className="ft-report-kpi ft-report-kpi-net">
              <CardHeader className="ft-report-kpi-header">
                <CardTitle>Net cash flow</CardTitle>
                <BarChart3 />
              </CardHeader>
              <CardContent className="ft-report-kpi-content">
                <strong className={reportData.netCashFlow >= 0 ? "is-positive" : "is-negative"}><AnimatedFinancialValue value={reportData.netCashFlow} currency={reportData.currency} /></strong>
                <span>After completed transfers</span>
              </CardContent>
            </Card>

            <Card className="ft-report-kpi ft-report-kpi-savings">
              <CardHeader className="ft-report-kpi-header">
                <CardTitle>Net retained</CardTitle>
                <Percent />
              </CardHeader>
              <CardContent className="ft-report-kpi-content">
                <strong className={reportData.savingsRate >= 0 ? "is-positive" : "is-negative"}>{reportData.totalIncome > 0 ? `${reportData.savingsRate.toFixed(1)}%` : "—"}</strong>
                <span>Net cash flow ÷ recorded income</span>
              </CardContent>
            </Card>
          </section>

          <section className="ft-report-visual-grid">
            <Card className="ft-report-panel ft-report-cashflow">
              <CardHeader className="ft-report-panel-heading"><div><span className="ft-analytics-kicker">01 / PERIOD MOVEMENT</span><CardTitle>Income vs expenses</CardTitle><CardDescription>Recorded income and net expenses by month. Loan payments remain separate.</CardDescription></div><Badge variant="outline">{reportData.currency}</Badge></CardHeader>
              <CardContent className="ft-report-chart-content">
                {reportData.monthlyTrends.length > 0 ? <div className="ft-report-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={reportData.monthlyTrends} margin={{ top: 12, right: 8, left: -14, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ftReportIncomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--chart-2))" stopOpacity={0.24} /><stop offset="100%" stopColor="hsl(var(--chart-2))" stopOpacity={0} /></linearGradient>
                    <linearGradient id="ftReportExpenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--chart-3))" stopOpacity={0.18} /><stop offset="100%" stopColor="hsl(var(--chart-3))" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tickMargin={10} />
                  <YAxis axisLine={false} tickLine={false} tickMargin={8} tickFormatter={(value) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value))} />
                  <Tooltip formatter={(value) => formatCurrencyAmount(Number(value ?? 0), reportData.currency)} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} />
                  <Area type="monotone" dataKey="income" name="Income" stroke="hsl(var(--chart-2))" strokeWidth={2.5} fill="url(#ftReportIncomeFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
                  <Area type="monotone" dataKey="expenses" name="Expenses" stroke="hsl(var(--chart-3))" strokeWidth={2.25} fill="url(#ftReportExpenseFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
                </AreaChart></ResponsiveContainer></div> : <div className="ft-report-no-data"><BarChart3 /><strong>No monthly activity in this period</strong><span>Income and expenses will appear when records are available.</span></div>}
              </CardContent>
            </Card>

            <Card className="ft-report-panel ft-report-categories">
              <CardHeader className="ft-report-panel-heading"><div><span className="ft-analytics-kicker">02 / SPENDING MIX</span><CardTitle>Expense categories</CardTitle><CardDescription>Category totals in {reportData.currency}; refunds reduce recorded expenses.</CardDescription></div></CardHeader>
              <CardContent className="ft-report-category-content">
                {categoryChartData.length > 0 ? <>
                  <div className="ft-report-donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryChartData} dataKey="amount" nameKey="category" innerRadius={65} outerRadius={91} paddingAngle={3} stroke="none">{categoryChartData.map((category, index) => <Cell key={category.category} fill={REPORT_CHART_COLORS[index % REPORT_CHART_COLORS.length]} />)}</Pie><Tooltip formatter={(value) => formatCurrencyAmount(Number(value ?? 0), reportData.currency)} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} /></PieChart></ResponsiveContainer><div className="ft-report-donut-center"><span>NET CATEGORIES</span><strong>{formatCurrencyAmount(reportData.categoryTotal, reportData.currency)}</strong></div></div>
                  <div className="ft-report-category-list">{reportData.categoryBreakdown.map((category, index) => <div className="ft-report-category-row" key={category.category}><div className="ft-report-category-main"><span className="ft-report-category-dot" style={{ backgroundColor: REPORT_CHART_COLORS[index % REPORT_CHART_COLORS.length] }} /><span className="ft-report-category-name">{category.category}</span><strong className={category.amount < 0 ? "is-negative" : ""}>{formatCurrencyAmount(category.amount, reportData.currency)}</strong></div><div className="ft-report-category-track"><i style={{ width: `${Math.min(100, category.percentage)}%`, backgroundColor: REPORT_CHART_COLORS[index % REPORT_CHART_COLORS.length] }} /></div><small>{category.percentage.toFixed(1)}% of positive category totals</small></div>)}</div>
                </> : <div className="ft-report-no-data"><PieChartIcon /><strong>No expense categories in this period</strong><span>Category analysis will appear once expenses are recorded.</span></div>}
                {reportData.categoryBreakdown.some((category) => category.amount < 0) && <p className="ft-report-category-note">Refund-led categories are listed below and reduce net expenses; negative values are not drawn as pie slices.</p>}
              </CardContent>
            </Card>
          </section>

          {/* Loan Summary */}
          <div className="ft-report-detail-grid grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Loan Summary</CardTitle>
                <CardDescription>Overview of your debt situation</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between items-center">
                  <span>Total Debt Remaining</span>
                  <span className="font-semibold text-red-600">{formatCurrencyAmount(reportData.loanSummary.totalDebt, reportData.currency)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Total Paid Off</span>
                  <span className="font-semibold text-green-600">
                    {formatCurrencyAmount(reportData.loanSummary.totalPaid, reportData.currency)}
                  </span>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span>Average Progress</span>
                    <span className="font-semibold">{reportData.loanSummary.averageProgress.toFixed(1)}%</span>
                  </div>
                  <Progress value={reportData.loanSummary.averageProgress} className="h-2" />
                </div>
              </CardContent>
            </Card>

            <Card className="ft-report-panel">
              <CardHeader>
                <CardTitle>International Transfers</CardTitle>
                <CardDescription>Summary of your international transactions</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between items-center">
                  <span>Total Sent</span>
                  <span className="font-semibold text-blue-600">
                    {formatCurrencyAmount(reportData.transferSummary.totalSent, reportData.currency)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Total Fees</span>
                  <span className="font-semibold text-orange-600">
                    {formatCurrencyAmount(reportData.transferSummary.totalFees, reportData.currency)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Average Exchange Rate</span>
                  <span className="font-semibold">{reportData.transferSummary.averageRate.toFixed(4)}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

