"use client"

export const dynamic = "force-dynamic"

import { useCallback, useEffect, useState } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { API, apiGetAllPages } from "@/lib/api"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Search, Filter, Download, CalendarIcon, TrendingUp, TrendingDown } from "lucide-react"
import { formatDate, formatDateOnly, cn, formatCurrencyAmount, formatFinancialAmount, aggregateFinancialAmounts, getHistoricalExchangeRate, isValidExchangeRate, convertFinancialAmount } from "@/lib/utils"
import { SortableTableHead } from "@/components/dashboard/sortable-table-head"
import { sortTableRows, type TableSortDirection } from "@/lib/table-sorting"
import { TablePagination } from "@/components/dashboard/table-pagination"
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider"
import { format } from "date-fns"

interface Transaction {
  id: string
  type: string
  category: string
  amount: number
  currency: string
  description: string | null
  date: string
  source?: string
  recipient?: string | null
  status?: string
  exchangeRate?: number | null
  inrEquivalent?: number | null
}

const transactionTypes = ["All", "Income", "Expense", "Refund", "Transfer", "Loan Payment", "International Transfer"]

// Keep these values aligned with the category values persisted by the
// financial workspaces. Filtering uses exact category equality, so display
// labels must not silently differ from the values stored on real records.
const statementAccountLabels: Record<string, string> = {
  BOFA_DEBIT: "BofA Debit Card",
  BOFA_CREDIT: "BofA Credit Card",
  CHASE_CREDIT: "Chase Credit Card",
}

const categories = [
  "All",
  // Current expense categories used by Expense Tracker.
  "Rent",
  "Bills & Utilities",
  "Groceries",
  "Dining",
  "Transportation",
  "Travel",
  "Shopping",
  "Health",
  "Insurance",
  "Personal Care",
  "Education & Professional",
  "Entertainment",
  "Subscriptions",
  "Taxes & Government Fees",
  "Fees & Interest",
  "Gifts & Donations",
  "Cashback & Rewards",
  "Other",
  // Retain legacy values so older records remain filterable.
  "Salary",
  "Freelance",
  "Business",
  "Investment",
  "Food & Dining",
  "Food",
  "Healthcare",
  "Credit Card Payment",
  "Education",
  "Utilities",
]

type IncomeHistoryRow = { id: string; category: string | null; amount: number; currency: string | null; exchangeRate: number | null; inrEquivalent: number | null; description: string | null; date: string; source: string; sourceAccountCode?: string | null }
type TransferHistoryRow = { id: string; amountSent: number; currencySent: string; usdToInrRate: number | null; inrEquivalent: number | null; recipientName: string; recipientCountry: string; transferDate: string; status: string }
type LoanHistoryRow = { id: string; loanName: string }
type LoanPaymentHistoryRow = { id: string; loanId: string; amount: number; currency: string; exchangeRate: number | null; inrEquivalent: number | null; paymentDate: string }
type ScheduledPaymentHistoryRow = { id: string; category: string | null; amount: number; currency: string; exchangeRate: number | null; inrEquivalent: number | null; paymentName: string; dueDate: string; recipient: string | null; status: string }
type MonthlyExpenseHistoryRow = { id: string; category: string | null; amount: number; currency: string; exchangeRate: number | null; inrEquivalent: number | null; expenseName: string; expenseDate: string; notes: string | null; expenseKind?: string; sourceAccountCode?: string | null }

export default function TransactionHistoryPage() {
  const { accessToken, isLoading: authLoading } = useAuth()
  const { displayCurrency } = useDisplayCurrency()
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [filteredTransactions, setFilteredTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedType, setSelectedType] = useState("All")
  const [selectedCategory, setSelectedCategory] = useState("All")
  const [dateFrom, setDateFrom] = useState<Date>()
  const [dateTo, setDateTo] = useState<Date>()
  const [historicalRates, setHistoricalRates] = useState<Record<string, { rate: number; rateDate: string }>>({})
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortConfig, setSortConfig] = useState<{ field: "date" | "amount"; direction: TableSortDirection }>({ field: "date", direction: "desc" })

  useEffect(() => {
    let filtered = [...transactions]

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(
        (transaction) =>
          transaction.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          transaction.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
          transaction.source?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          transaction.recipient?.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    }

    // Filter by type
    if (selectedType !== "All") {
      filtered = filtered.filter((transaction) => transaction.type === selectedType)
    }

    // Filter by category
    if (selectedCategory !== "All") {
      filtered = filtered.filter((transaction) => transaction.category === selectedCategory)
    }

    // Filter by date range
    if (dateFrom) {
      filtered = filtered.filter((transaction) => transaction.date >= formatDateOnly(dateFrom))
    }
    if (dateTo) {
      filtered = filtered.filter((transaction) => transaction.date <= formatDateOnly(dateTo))
    }

    setFilteredTransactions(filtered)
    setCurrentPage(1)
  }, [transactions, searchTerm, selectedType, selectedCategory, dateFrom, dateTo])

  const fetchTransactions = useCallback(async () => {
    if (!accessToken) {
      setLoading(false)
      return
    }
    try {
      const [incomePage, transferPage, loanPage, scheduledPage, expensePage] = await Promise.all([
        apiGetAllPages<IncomeHistoryRow>(`${API.income}?sort=date,desc`, accessToken),
        apiGetAllPages<TransferHistoryRow>(`${API.transfers}?sort=transferDate,desc`, accessToken),
        apiGetAllPages<LoanHistoryRow>(`${API.loans}?sort=createdAt,desc`, accessToken),
        apiGetAllPages<ScheduledPaymentHistoryRow>(`${API.scheduledPayments}?sort=dueDate,desc`, accessToken),
        apiGetAllPages<MonthlyExpenseHistoryRow>(`${API.monthlyExpenses}?sort=expenseDate,desc`, accessToken),
      ])

      // Loan payments are nested under their parent loan so the API can enforce
      // ownership of both resources. Fetch each loan's page and merge locally.
      const paymentGroups = await Promise.all(loanPage.map(async (loan) => {
        const page = await apiGetAllPages<LoanPaymentHistoryRow>(
          `${API.loans}/${loan.id}/payments?sort=paymentDate,desc`,
          accessToken
        )
        return page.map((payment) => ({ ...payment, loanName: loan.loanName }))
      }))

      const allTransactions: Transaction[] = []
      incomePage.forEach((income) => allTransactions.push({
        id: income.id, type: "Income", category: income.category || "Income",
        amount: Number(income.amount), currency: income.currency || "USD",
        description: income.description || (income.source ? `Income from ${income.source}` : `${income.category || "General"} income`),
        date: income.date, source: income.sourceAccountCode ? `${income.source} · ${statementAccountLabels[income.sourceAccountCode] || income.sourceAccountCode}` : income.source, status: "Received",
        exchangeRate: income.exchangeRate, inrEquivalent: income.inrEquivalent,
      }))
      transferPage.forEach((transfer) => allTransactions.push({
        id: transfer.id, type: "International Transfer", category: "Transfer",
        amount: -Number(transfer.amountSent), currency: transfer.currencySent,
        exchangeRate: transfer.usdToInrRate, inrEquivalent: transfer.inrEquivalent,
        description: `Transfer to ${transfer.recipientName} in ${transfer.recipientCountry}`,
        date: transfer.transferDate, recipient: transfer.recipientName, status: transfer.status || "Recorded",
      }))
      paymentGroups.flat().forEach((payment) => allTransactions.push({
        id: payment.id, type: "Loan Payment", category: "Loan Payment",
        amount: -Number(payment.amount), currency: payment.currency || "INR",
        exchangeRate: payment.exchangeRate, inrEquivalent: payment.inrEquivalent,
        description: `Loan payment — ${payment.loanName || "Loan"}`, date: payment.paymentDate, status: "Paid",
      }))
      scheduledPage.filter((payment) => payment.status === "paid").forEach((payment) => allTransactions.push({
        id: payment.id, type: "Expense", category: payment.category || "Other",
        amount: -Number(payment.amount), currency: payment.currency,
        exchangeRate: payment.exchangeRate, inrEquivalent: payment.inrEquivalent,
        description: payment.paymentName || `${payment.category || "Scheduled"} payment`,
        date: payment.dueDate, recipient: payment.recipient, status: payment.status,
      }))
      expensePage.forEach((expense) => allTransactions.push({
        id: expense.id, type: expense.expenseKind === "REFUND" ? "Refund" : "Expense", category: expense.category || "Other",
        amount: expense.expenseKind === "REFUND" ? Number(expense.amount) : -Number(expense.amount), currency: expense.currency,
        exchangeRate: expense.exchangeRate, inrEquivalent: expense.inrEquivalent,
        description: expense.notes || expense.expenseName || `${expense.category || "General"} expense`,
        date: expense.expenseDate, source: expense.sourceAccountCode ? statementAccountLabels[expense.sourceAccountCode] || expense.sourceAccountCode : undefined, status: expense.expenseKind === "REFUND" ? "Refund" : "Paid",
      }))

      allTransactions.sort((left, right) => right.date.localeCompare(left.date))

      // Resolve missing USD/INR reference rates from the transaction's own date.
      // The actual published observation date is retained for transparent UI disclosure.
      const missingRateDates = Array.from(new Set(allTransactions
        .filter((transaction) =>
          !isValidExchangeRate(Number(transaction.exchangeRate)) &&
          (transaction.currency.toUpperCase() === "USD" || transaction.currency.toUpperCase() === "INR")
        )
        .map((transaction) => transaction.date)
        .filter((date) => /^\d{4}-\d{2}-\d{2}/.test(date))
        .map((date) => date.slice(0, 10))))

      setTransactions(allTransactions)
      void Promise.all(missingRateDates.map(async (date) => {
        try {
          const result = await getHistoricalExchangeRate(date)
          return [date, { rate: result.rate, rateDate: result.rateDate }] as const
        } catch (rateError) {
          console.warn(`Historical USD/INR rate unavailable for ${date}:`, rateError)
          return null
        }
      })).then((rateResults) => {
        setHistoricalRates((previous) => {
          const next = { ...previous }
          for (const result of rateResults) {
            if (result) next[result[0]] = result[1]
          }
          return next
        })
      })
    } catch (error) {
      console.error("Error fetching transactions:", error)
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    if (!authLoading) void fetchTransactions()
  }, [authLoading, fetchTransactions])

  // Apply record-specific stored or date-resolved rates before calculating totals.
  const transactionsWithRates = filteredTransactions.map((transaction) => ({
    ...transaction,
    exchangeRate: transaction.exchangeRate ?? historicalRates[transaction.date.slice(0, 10)]?.rate,
  }))
  const incomeTotal = aggregateFinancialAmounts(transactionsWithRates.filter((transaction) => transaction.amount > 0 && transaction.type !== "Refund" && transaction.type !== "International Transfer" && transaction.type !== "Loan Payment"), displayCurrency)
  // Refunds are positive expense adjustments: they reduce net outflow without inflating earned income.
  const expenseTotal = aggregateFinancialAmounts(transactionsWithRates.filter((transaction) => transaction.type === "Refund" || (transaction.amount < 0 && transaction.type !== "International Transfer" && transaction.type !== "Loan Payment")), displayCurrency)
  // Match Analytics: loan payments are tracked separately; transfers reduce net cash flow.
  const netTotal = aggregateFinancialAmounts(transactionsWithRates.filter((transaction) => transaction.type !== "Loan Payment"), displayCurrency)
  const sortedFilteredTransactions = sortTableRows(filteredTransactions, sortConfig.direction, (transaction) => sortConfig.field === "date" ? transaction.date : convertFinancialAmount({ ...transaction, exchangeRate: transaction.exchangeRate ?? historicalRates[transaction.date.slice(0, 10)]?.rate }, displayCurrency))
  const pageCount = Math.max(1, Math.ceil(sortedFilteredTransactions.length / pageSize))
  const safePage = Math.min(currentPage, pageCount)
  const visibleTransactions = sortedFilteredTransactions.slice((safePage - 1) * pageSize, safePage * pageSize)
  const toggleSort = (field: "date" | "amount") => {
    setSortConfig((current) => ({ field, direction: current.field === field ? (current.direction === "asc" ? "desc" : "asc") : field === "date" ? "desc" : "asc" }))
    setCurrentPage(1)
  }

  if (loading) {
    return (
      <div className="ft-page-workspace ft-history-page space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Transaction History</h1>
          <p className="text-muted-foreground">View and filter your financial transactions</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <div className="h-4 bg-muted rounded w-20 animate-pulse" />
              </CardHeader>
              <CardContent>
                <div className="h-8 bg-muted rounded w-24 animate-pulse" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="ft-page-workspace ft-history-page space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Transaction History</h1>
        <p className="text-muted-foreground">View and filter your financial transactions</p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Income ({displayCurrency})</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{formatCurrencyAmount(incomeTotal.total, displayCurrency)}
            <p className="text-xs text-muted-foreground">{incomeTotal.unavailableCount} record(s) still need a rate</p></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Expenses ({displayCurrency})</CardTitle>
            <TrendingDown className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{formatCurrencyAmount(expenseTotal.total, displayCurrency)}
            <p className="text-xs text-muted-foreground">{expenseTotal.unavailableCount} record(s) still need a rate</p></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Net ({displayCurrency})</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {formatCurrencyAmount(netTotal.total, displayCurrency)}
              <p className="text-xs text-muted-foreground">{netTotal.unavailableCount} record(s) still need a rate</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Transactions</CardTitle>
            <Filter className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{filteredTransactions.length}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Filter transactions by various criteria</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-2">
              <Label htmlFor="search">Search</Label>
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Search transactions..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={selectedType} onValueChange={setSelectedType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {transactionTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Category</Label>
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>From Date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn("w-full justify-start text-left font-normal", !dateFrom && "text-muted-foreground")}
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
              <Label>To Date</Label>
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
          </div>

          <div className="flex justify-between items-center mt-4">
            <Button
              variant="outline"
              onClick={() => {
                setSearchTerm("")
                setSelectedType("All")
                setSelectedCategory("All")
                setDateFrom(undefined)
                setDateTo(undefined)
              }}
            >
              Clear Filters
            </Button>
            <Button variant="outline">
              <Download className="mr-2 h-4 w-4" />
              Export CSV
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Transactions Table */}
      <Card>
        <CardHeader>
          <CardTitle>Transactions</CardTitle>
          <CardDescription>
            {filteredTransactions.length} matching transactions from {transactions.length} total
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredTransactions.length === 0 ? (
            <div className="text-center py-8">
              <Search className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-2 text-sm font-semibold text-foreground">No transactions found</h3>
              <p className="mt-1 text-sm text-muted-foreground">Try adjusting your filters or search terms.</p>
            </div>
          ) : (
            <>
              <div className="ft-mobile-table-hint" aria-hidden="true">Swipe horizontally to view all transaction details <span>→</span></div>
              <Table className="ft-mobile-ledger-table ft-history-ledger-table">
              <TableHeader>
                <TableRow>
                  <SortableTableHead label="Date" field="date" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                  <TableHead>Type</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Category</TableHead>
                  <SortableTableHead label={`Amount (${displayCurrency})`} field="amount" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleTransactions.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell>{formatDate(transaction.date)}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{transaction.type}</Badge>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">{transaction.description || "—"}</p>
                        {transaction.source && (
                          <p className="text-sm text-muted-foreground">From: {transaction.source}</p>
                        )}
                        {transaction.recipient && (
                          <p className="text-sm text-muted-foreground">To: {transaction.recipient}</p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{transaction.category}</Badge>
                    </TableCell>
                    <TableCell>
                      <span className={`font-semibold ${transaction.amount > 0 ? "text-green-600" : "text-red-600"}`}>
                        {transaction.amount > 0 ? "+" : ""}
                        <span title={historicalRates[transaction.date.slice(0, 10)]
                          ? `Historical USD/INR observation: ${historicalRates[transaction.date.slice(0, 10)].rateDate}`
                          : undefined}>
                          {formatFinancialAmount({
                            ...transaction,
                            exchangeRate: transaction.exchangeRate ?? historicalRates[transaction.date.slice(0, 10)]?.rate,
                          }, displayCurrency)}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          transaction.status === "completed" || transaction.status === "Received" || transaction.status === "Paid"
                            ? "default"
                            : transaction.status === "pending"
                              ? "secondary"
                              : "outline"
                        }
                      >
                        {(transaction.status || "Recorded").replace(/[_-]+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase())}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              </Table>
            </>
          )}
          {filteredTransactions.length > 0 && (
            <TablePagination
              page={safePage}
              pageSize={pageSize}
              totalItems={filteredTransactions.length}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
