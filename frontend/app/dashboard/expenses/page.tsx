"use client"

export const dynamic = "force-dynamic"

import { useCallback, useState, useEffect } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { API, apiGetAllPages, apiRequest } from "@/lib/api"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ArrowLeft, ArrowRight, Pencil, Plus, ReceiptText, Trash2, TrendingDown, Wallet } from "lucide-react"
import { formatCurrencyAmount, formatDate, getCurrentExchangeRate, calculateINREquivalent, roundCurrencyAmount, isValidExchangeRate, formatFinancialAmount, aggregateFinancialAmounts, getHistoricalExchangeRate, getTodayDateString, convertFinancialAmount } from "@/lib/utils"
import { SortableTableHead } from "@/components/dashboard/sortable-table-head"
import { sortTableRows, type TableSortDirection } from "@/lib/table-sorting"
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider"
import { TablePagination } from "@/components/dashboard/table-pagination"
import { WorkflowTableToolbar } from "@/components/dashboard/workflow-table-toolbar"
import { ConfirmDeleteDialog } from "@/components/dashboard/confirm-delete-dialog"
import { format, subMonths, addMonths, startOfMonth, endOfMonth } from "date-fns"

interface Expense {
  id: string
  category: string
  amount: number
  currency: string
  date: string
  description: string
  createdAt: string
  exchangeRate: number | null
  inrEquivalent: number | null
  expenseKind?: string
  transactionStatus?: "PENDING" | "POSTED" | "CANCELLED" | "REVERSED"
  sourceAccountCode?: string | null
  paymentAccountCode?: string | null
  paymentMethod?: string | null
}

interface MonthlyStats {
  spentByCurrency: Record<string, number>
  averageByCurrency: Record<string, number>
}

const STATEMENT_ACCOUNT_LABELS: Record<string, string> = {
  BOFA_DEBIT: "BofA Debit Card",
  BOFA_CREDIT: "BofA Credit Card",
  CHASE_CREDIT: "Chase Credit Card",
  CASH_OTHER: "Cash / Other",
}

const EXPENSE_CATEGORIES = [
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
]

const PURCHASE_CATEGORIES = EXPENSE_CATEGORIES.filter((category) => category !== "Cashback & Rewards")

export default function ExpenseTrackerPage() {
  const { accessToken } = useAuth()
  const { displayCurrency } = useDisplayCurrency()
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [historicalRates, setHistoricalRates] = useState<Record<string, number>>({})
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortConfig, setSortConfig] = useState<{ field: "date" | "amount"; direction: TableSortDirection }>({ field: "date", direction: "desc" })
  const [loading, setLoading] = useState(true)
  const [currentDate, setCurrentDate] = useState(new Date())
  const [actionError, setActionError] = useState("")
  const [searchTerm, setSearchTerm] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null)
  const [editTarget, setEditTarget] = useState<Expense | null>(null)
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [editExpense, setEditExpense] = useState({ category: "", amount: "", currency: "USD", exchangeRate: "", date: getTodayDateString(), description: "", paymentAccountCode: "UNSPECIFIED" })

  // Add Expense Dialog state
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [currentExchangeRate, setCurrentExchangeRate] = useState("")
  const [newExpense, setNewExpense] = useState({
    category: "Dining",
    amount: "",
    currency: "USD",
    exchangeRate: "",
    date: getTodayDateString(),
    description: "",
    paymentAccountCode: "UNSPECIFIED",
  })

  // Load current exchange rate on mount
  useEffect(() => {
    let cancelled = false
    void getCurrentExchangeRate().then((rate) => {
      if (cancelled) return
      setCurrentExchangeRate(rate.toString())
      setNewExpense((prev) => ({ ...prev, exchangeRate: rate.toString() }))
    }).catch((error) => {
      if (!cancelled) setActionError(error instanceof Error ? error.message : "Unable to load the USD/INR rate. Enter it manually.")
    })
    return () => {
      cancelled = true
    }
  }, [])

  const fetchExpensesForMonth = useCallback(async () => {
    setLoading(true)
    if (!accessToken) {
      setExpenses([])
      setLoading(false)
      return
    }
    try {
      const start = startOfMonth(currentDate)
      const end = endOfMonth(currentDate)
      const page = await apiGetAllPages<{
        id: string; category: string | null; amount: number; currency: string
        expenseDate: string; expenseName: string; notes: string | null; createdAt: string
        exchangeRate: number | null; inrEquivalent: number | null; expenseKind?: string; transactionStatus?: "PENDING" | "POSTED" | "CANCELLED" | "REVERSED"; sourceAccountCode?: string | null; paymentAccountCode?: string | null; paymentMethod?: string | null
      }>(`${API.monthlyExpenses}?sort=expenseDate,desc`, accessToken)
      const startDate = format(start, "yyyy-MM-dd")
      const endDate = format(end, "yyyy-MM-dd")
      const monthExpenses: Expense[] = page
        .filter((item) => item.expenseDate >= startDate && item.expenseDate <= endDate)
        .map((item) => ({
          id: item.id, category: item.category || "Other", amount: Number(item.amount),
          currency: item.currency, date: item.expenseDate,
          description: item.notes || item.expenseName, createdAt: item.createdAt,
          exchangeRate: item.exchangeRate, inrEquivalent: item.inrEquivalent,
          expenseKind: item.expenseKind || "PURCHASE", transactionStatus: item.transactionStatus || "POSTED", sourceAccountCode: item.sourceAccountCode, paymentAccountCode: item.paymentAccountCode, paymentMethod: item.paymentMethod,
        }))
      setExpenses(monthExpenses)

      // Resolve historical rates for imported USD rows without changing their stored source amounts.
      const missingRateDates = Array.from(new Set(monthExpenses
        .filter((expense) => !isValidExchangeRate(Number(expense.exchangeRate)) &&
          (expense.currency.toUpperCase() === "USD" || expense.currency.toUpperCase() === "INR"))
        .map((expense) => expense.date.slice(0, 10))))
      void Promise.all(missingRateDates.map(async (date) => {
        try {
          const result = await getHistoricalExchangeRate(date)
          return [date, result.rate] as const
        } catch (rateError) {
          console.warn("Historical USD/INR rate unavailable for " + date + ":", rateError)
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
      console.error("Error fetching expenses:", error)
      setExpenses([])
    } finally {
      setLoading(false)
    }
  }, [accessToken, currentDate])

  // Fetch expenses for current month
  useEffect(() => {
    void fetchExpensesForMonth()
    setCurrentPage(1)
  }, [fetchExpensesForMonth])

  const filteredExpenses = expenses.filter((expense) => {
    const query = searchTerm.trim().toLowerCase()
    const matchesSearch = !query || [expense.description, expense.category, expense.date, expense.paymentAccountCode || "", expense.sourceAccountCode || ""]
      .some((value) => value.toLowerCase().includes(query))
    const matchesCategory = categoryFilter === "all" || expense.category === categoryFilter
    const matchesFrom = !dateFrom || expense.date >= dateFrom
    const matchesTo = !dateTo || expense.date <= dateTo
    return matchesSearch && matchesCategory && matchesFrom && matchesTo
  })
  const availableExpenseCategories = Array.from(new Set([...EXPENSE_CATEGORIES, ...expenses.map((expense) => expense.category).filter(Boolean)])).sort((left, right) => left.localeCompare(right))
  const sortedFilteredExpenses = sortTableRows(filteredExpenses, sortConfig.direction, (expense) => sortConfig.field === "date" ? expense.date : convertFinancialAmount(expense, displayCurrency))
  const pageCount = Math.max(1, Math.ceil(sortedFilteredExpenses.length / pageSize))
  const safePage = Math.min(currentPage, pageCount)
  const visibleExpenses = sortedFilteredExpenses.slice((safePage - 1) * pageSize, safePage * pageSize)
  const toggleSort = (field: "date" | "amount") => {
    setSortConfig((current) => ({ field, direction: current.field === field ? (current.direction === "asc" ? "desc" : "asc") : field === "date" ? "desc" : "asc" }))
    setCurrentPage(1)
  }


  const handleAddExpense = async () => {
    setActionError("")
    const enteredAmount = Number.parseFloat(newExpense.amount)
    if (!Number.isFinite(enteredAmount) || enteredAmount <= 0) {
      setActionError("Enter an expense amount greater than zero.")
      return
    }
    const exchangeRate = Number.parseFloat(newExpense.exchangeRate)
    if (!isValidExchangeRate(exchangeRate)) {
      setActionError("Enter a valid USD-to-INR reference rate between 1 and 200.")
      return
    }
    if (!accessToken) {
      setActionError("Your session has expired. Please sign in again.")
      return
    }
    try {
      // Save the reference rate for both currencies so this record can be
      // displayed in either currency later without using a future market rate.
      const inrEquivalent = newExpense.currency === "INR"
        ? roundCurrencyAmount(enteredAmount)
        : calculateINREquivalent(enteredAmount, exchangeRate)
      await apiRequest(API.monthlyExpenses, accessToken, {
        method: "POST",
        body: JSON.stringify({
          expenseName: newExpense.description.trim() || newExpense.category,
          amount: roundCurrencyAmount(enteredAmount),
          currency: newExpense.currency,
          exchangeRate,
          inrEquivalent,
          category: newExpense.category,
          expenseDate: newExpense.date,
          paymentMethod: null,
          paymentAccountCode: newExpense.paymentAccountCode === "UNSPECIFIED" ? null : newExpense.paymentAccountCode,
          notes: newExpense.description || null,
        }),
      })
      setNewExpense({
        category: "Dining", amount: "", currency: "USD",
        exchangeRate: currentExchangeRate, date: getTodayDateString(), description: "", paymentAccountCode: "UNSPECIFIED",
      })
      setIsAddDialogOpen(false)
      await fetchExpensesForMonth()
    } catch (error) {
      console.error("Error adding expense:", error)
      setActionError(error instanceof Error ? error.message : "Failed to add expense.")
    }
  }

  const openEditExpense = (expense: Expense) => {
    setActionError("")
    setEditTarget(expense)
    setEditExpense({
      category: expense.category,
      amount: String(Math.abs(expense.amount)),
      currency: expense.currency,
      exchangeRate: String(expense.exchangeRate ?? historicalRates[expense.date.slice(0, 10)] ?? ""),
      date: expense.date.slice(0, 10),
      description: expense.description,
      paymentAccountCode: expense.paymentAccountCode ?? "UNSPECIFIED",
    })
    setIsEditDialogOpen(true)
  }

  const handleUpdateExpense = async () => {
    if (!editTarget) return
    setActionError("")
    const amount = Number.parseFloat(editExpense.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      setActionError("Enter an expense amount greater than zero.")
      return
    }
    const enteredExchangeRate = Number.parseFloat(editExpense.exchangeRate)
    const historicalRate = editTarget.exchangeRate ?? historicalRates[editTarget.date.slice(0, 10)] ?? null
    const exchangeRate = isValidExchangeRate(enteredExchangeRate) ? enteredExchangeRate : historicalRate
    const amountAndCurrencyUnchanged = amount === Math.abs(editTarget.amount) && editExpense.currency === editTarget.currency
    const referenceRateUnchanged = !isValidExchangeRate(enteredExchangeRate) || enteredExchangeRate === historicalRate
    const canPreserveOriginalConversion = amountAndCurrencyUnchanged && referenceRateUnchanged
    if (editExpense.currency === "USD" && !isValidExchangeRate(exchangeRate) && !canPreserveOriginalConversion) {
      setActionError("Enter a valid historical USD-to-INR rate before changing a USD amount.")
      return
    }
    if (!accessToken) {
      setActionError("Your session has expired. Please sign in again.")
      return
    }
    try {
      setIsSavingEdit(true)
      const inrEquivalent = canPreserveOriginalConversion
        ? editTarget.inrEquivalent
        : editExpense.currency === "INR"
          ? roundCurrencyAmount(amount)
          : calculateINREquivalent(amount, exchangeRate as number)
      await apiRequest(`${API.monthlyExpenses}/${editTarget.id}`, accessToken, {
        method: "PUT",
        body: JSON.stringify({
          expenseName: editExpense.description.trim() || editExpense.category,
          amount: roundCurrencyAmount(amount),
          currency: editExpense.currency,
          exchangeRate,
          inrEquivalent,
          category: editExpense.category,
          expenseDate: editExpense.date,
          paymentMethod: editTarget.paymentMethod ?? null,
          paymentAccountCode: editExpense.paymentAccountCode === "UNSPECIFIED" ? null : editExpense.paymentAccountCode,
          notes: editExpense.description.trim() || null,
        }),
      })
      setIsEditDialogOpen(false)
      setEditTarget(null)
      await fetchExpensesForMonth()
    } catch (error) {
      console.error("Error updating expense:", error)
      setActionError(error instanceof Error ? error.message : "Failed to update expense.")
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleDeleteExpense = async () => {
    const target = deleteTarget
    if (!target) return
    if (!accessToken) {
      setActionError("Your session has expired. Please sign in again.")
      return
    }
    try {
      setActionError("")
      await apiRequest<void>(`${API.monthlyExpenses}/${target.id}`, accessToken, { method: "DELETE" })
      setExpenses((current) => current.filter((expense) => expense.id !== target.id))
      setDeleteTarget(null)
      await fetchExpensesForMonth()
    } catch (error) {
      console.error("Error deleting expense:", error)
      setActionError(error instanceof Error ? error.message : "Failed to delete expense.")
    }
  }

  const expensesWithRates = expenses.map((expense) => ({
    ...expense,
    exchangeRate: expense.exchangeRate ?? historicalRates[expense.date.slice(0, 10)],
  }))
  // Pending rows remain visible in the ledger, but only posted rows contribute to final totals.
  const postedExpenses = expensesWithRates.filter((expense) => (expense.transactionStatus || "POSTED") === "POSTED")
  const pendingExpenses = expensesWithRates.filter((expense) => (expense.transactionStatus || "POSTED") === "PENDING")
  // Refund rows reduce net spending but are never counted as new income.
  const grossExpenses = aggregateFinancialAmounts(postedExpenses
    .filter((expense) => expense.expenseKind !== "REFUND")
    .map((expense) => ({ ...expense, amount: Math.abs(expense.amount) })), displayCurrency)
  const netMonthlySpending = aggregateFinancialAmounts(postedExpenses
    .map((expense) => ({
      ...expense,
      amount: expense.expenseKind === "REFUND" ? -Math.abs(expense.amount) : Math.abs(expense.amount),
    })), displayCurrency)
  const totalRefunds = aggregateFinancialAmounts(postedExpenses
    .filter((expense) => expense.expenseKind === "REFUND")
    .map((expense) => ({ ...expense, amount: Math.abs(expense.amount) })), displayCurrency)

  const goToPreviousMonth = () => {
    setCurrentDate(subMonths(currentDate, 1))
  }

  const goToNextMonth = () => {
    setCurrentDate(addMonths(currentDate, 1))
  }

  const goToCurrentMonth = () => {
    setCurrentDate(new Date())
  }

  const goToSelectedMonth = (value: string) => {
    if (!/^\d{4}-\d{2}$/.test(value)) return
    const [year, month] = value.split("-").map(Number)
    setCurrentDate(new Date(year, month - 1, 1))
    setCurrentPage(1)
  }

  return (
    <div className="ft-page-workspace ft-expenses-page space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Expense Management</h1>
        <p className="text-muted-foreground">Viewing: {format(currentDate, "MMMM yyyy")}</p>
        <div className="max-w-[190px]"><Input aria-label="Choose expense month" type="month" value={format(currentDate, "yyyy-MM")} max={format(new Date(), "yyyy-MM")} onChange={(event) => goToSelectedMonth(event.target.value)} /></div>
      </div>

      {/* Month Navigation */}
      <div className="ft-expense-month-nav flex items-center justify-between gap-4">
        <div className="ft-expense-month-controls flex gap-2">
          <Button variant="outline" size="sm" onClick={goToPreviousMonth}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Previous
          </Button>
          <Button variant="outline" size="sm" onClick={goToCurrentMonth}>
            Current
          </Button>
          <Button variant="outline" size="sm" onClick={goToNextMonth}>
            Next
            <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        </div>

        <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-2">
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Add New Expense</DialogTitle>
            </DialogHeader>
            {isAddDialogOpen && actionError && <div role="alert" className="ft-inline-error">{actionError}</div>}
            <div className="space-y-4">
              {/* Category */}
              <div className="space-y-2">
                <Label htmlFor="expense-category">Category</Label>
                <Select
                  value={newExpense.category}
                  onValueChange={(v) => setNewExpense({ ...newExpense, category: v })}
                >
                  <SelectTrigger id="expense-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PURCHASE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Payment Account */}
              <div className="space-y-2">
                <Label htmlFor="expense-payment-account">Payment Account</Label>
                <Select value={newExpense.paymentAccountCode} onValueChange={(value) => setNewExpense((previous) => ({ ...previous, paymentAccountCode: value }))}>
                  <SelectTrigger id="expense-payment-account"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UNSPECIFIED">Not specified</SelectItem>
                    <SelectItem value="BOFA_DEBIT">BofA Debit Card</SelectItem>
                    <SelectItem value="BOFA_CREDIT">BofA Credit Card</SelectItem>
                    <SelectItem value="CHASE_CREDIT">Chase Credit Card</SelectItem>
                    <SelectItem value="CASH_OTHER">Cash / Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Amount & Currency */}
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-2">
                  <Label htmlFor="expense-amount">Amount</Label>
                  <Input
                    id="expense-amount"
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={newExpense.amount}
                    onChange={(e) => setNewExpense({ ...newExpense, amount: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expense-currency">Currency</Label>
                  <Select
                    value={newExpense.currency}
                    onValueChange={(v) => setNewExpense({ ...newExpense, currency: v })}
                  >
                    <SelectTrigger id="expense-currency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USD">USD</SelectItem>
                      <SelectItem value="INR">INR</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Store the rate on every record so either display currency can be selected later. */}
              <div className="space-y-2">
                  <Label htmlFor="expense-exchange-rate">USD/INR reference rate *</Label>
                  <Input
                    id="expense-exchange-rate"
                    type="number"
                    step="0.000001"
                    min="0.000001"
                    max="199.999999"
                    placeholder="83.25"
                    value={newExpense.exchangeRate}
                    onChange={(e) => setNewExpense({ ...newExpense, exchangeRate: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    {Number.isFinite(Number.parseFloat(newExpense.exchangeRate)) ? `$1 = ₹${Number.parseFloat(newExpense.exchangeRate).toFixed(4)}` : "Enter the USD/INR reference rate for this record."}
                  </p>
              </div>

              {/* Date */}
              <div className="space-y-2">
                <Label htmlFor="expense-date">Date</Label>
                <Input
                  id="expense-date"
                  type="date"
                  value={newExpense.date}
                  onChange={(e) => setNewExpense({ ...newExpense, date: e.target.value })}
                />
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label htmlFor="expense-description">Description (Optional)</Label>
                <Textarea
                  id="expense-description"
                  placeholder="Add notes..."
                  value={newExpense.description}
                  onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                  className="resize-none"
                  rows={3}
                />
              </div>

              {/* Submit Button */}
              <Button onClick={handleAddExpense} className="w-full">
                Add Expense
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {!isAddDialogOpen && !isEditDialogOpen && actionError && <div role="alert" className="ft-inline-error">{actionError}</div>}

      {/* Monthly totals are converted record-by-record using saved historical rates. */}
      <div className="ft-expense-summary grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="ft-expense-total">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Gross expenses ({displayCurrency})</CardTitle>
            <TrendingDown className="h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight">{formatCurrencyAmount(grossExpenses.total, displayCurrency)}</div>
            <p className="mt-1 text-xs text-muted-foreground">{grossExpenses.unavailableCount > 0 ? `${grossExpenses.unavailableCount} record(s) have no available historical rate` : `Recorded in ${format(currentDate, "MMMM yyyy")}`}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Net monthly spending ({displayCurrency})</CardTitle>
            <ReceiptText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight">{formatCurrencyAmount(netMonthlySpending.total, displayCurrency)}</div>
            <p className="mt-1 text-xs text-muted-foreground">Gross expenses minus refunds</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total refunds ({displayCurrency})</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight text-green-600">{formatCurrencyAmount(totalRefunds.total, displayCurrency)}</div>
            <p className="mt-1 text-xs text-muted-foreground">Money returned or credited back</p>
          </CardContent>
        </Card>
      </div>

      {pendingExpenses.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Pending transactions</CardTitle>
            <CardDescription>{pendingExpenses.length} transaction(s) awaiting bank posting. Excluded from final monthly totals.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {formatCurrencyAmount(aggregateFinancialAmounts(pendingExpenses.map((expense) => ({ ...expense, amount: expense.expenseKind === "REFUND" ? -Math.abs(expense.amount) : Math.abs(expense.amount) })), displayCurrency).total, displayCurrency)} pending net activity
          </CardContent>
        </Card>
      )}

      {/* Expenses Table */}
      <Card>
        <CardHeader>
          <CardTitle>Expenses</CardTitle>
          <CardDescription>{format(currentDate, "MMMM yyyy")} transactions</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center py-8 text-muted-foreground">Loading expenses...</div>
          ) : expenses.length === 0 ? (
            <div className="text-center py-8">
              <TrendingDown className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
              <h3 className="mt-2 text-sm font-semibold text-foreground">No expenses recorded</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Start tracking your expenses for {format(currentDate, "MMMM yyyy")}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <WorkflowTableToolbar
                searchValue={searchTerm}
                onSearchChange={(value) => { setSearchTerm(value); setCurrentPage(1) }}
                searchPlaceholder="Search description, category or account..."
                filterValue={categoryFilter}
                onFilterChange={(value) => { setCategoryFilter(value); setCurrentPage(1) }}
                filterOptions={availableExpenseCategories.map((category) => ({ label: category, value: category }))}
                filterPlaceholder="All categories"
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={(value) => { setDateFrom(value); setCurrentPage(1) }}
                onDateToChange={(value) => { setDateTo(value); setCurrentPage(1) }}
                onClear={() => { setSearchTerm(""); setCategoryFilter("all"); setDateFrom(""); setDateTo(""); setCurrentPage(1) }}
              />
              {filteredExpenses.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">No expenses match these search and filter settings.</div> : <>
              <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead label="Date" field="date" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                  <TableHead>Category</TableHead>
                  <TableHead>Description</TableHead>
                  <SortableTableHead label={`Amount (${displayCurrency})`} field="amount" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} className="text-right" />
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleExpenses.map((expense) => (
                  <TableRow key={expense.id}>
                    <TableCell className="font-medium">{formatDate(expense.date)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="outline">{expense.expenseKind === "REFUND" ? `Refund · ${expense.category}` : expense.category}</Badge>
                        {(expense.transactionStatus || "POSTED") === "PENDING" && <Badge variant="secondary">Pending</Badge>}
                      </div>
                      {(expense.paymentAccountCode || expense.sourceAccountCode) && <p className="text-xs text-muted-foreground">{STATEMENT_ACCOUNT_LABELS[expense.paymentAccountCode || expense.sourceAccountCode || ""] || expense.paymentAccountCode || expense.sourceAccountCode}</p>}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{expense.description || "-"}</TableCell>
                    <TableCell className={`text-right font-semibold ${expense.expenseKind === "REFUND" ? "text-green-600" : "text-red-600"}`}>
                      {expense.expenseKind === "REFUND" ? "+" : "-"}{formatFinancialAmount({ ...expense, amount: Math.abs(expense.amount), exchangeRate: expense.exchangeRate ?? historicalRates[expense.date.slice(0, 10)] }, displayCurrency)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditExpense(expense)}
                        className="h-8 w-8 p-0"
                        aria-label={`Edit expense: ${expense.description || expense.category}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(expense)}
                        className="h-8 w-8 p-0"
                        aria-label={`Delete expense: ${expense.description || expense.category}`}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              </Table>
              <TablePagination
                page={safePage}
                pageSize={pageSize}
                totalItems={filteredExpenses.length}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
              />
              </>}
            </div>
          )}
        </CardContent>
      </Card>
      <Dialog open={isEditDialogOpen} onOpenChange={(open) => { setIsEditDialogOpen(open); if (!open) { setEditTarget(null); setActionError("") } }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Edit Expense</DialogTitle></DialogHeader>
          {isEditDialogOpen && actionError && <div role="alert" className="ft-inline-error">{actionError}</div>}
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="edit-expense-category">Category</Label>
              <Select value={editExpense.category} onValueChange={(value) => setEditExpense((previous) => ({ ...previous, category: value }))}>
                <SelectTrigger id="edit-expense-category"><SelectValue /></SelectTrigger>
                <SelectContent>{availableExpenseCategories.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label htmlFor="edit-expense-payment-account">Payment Account</Label>
              <Select value={editExpense.paymentAccountCode} onValueChange={(value) => setEditExpense((previous) => ({ ...previous, paymentAccountCode: value }))}>
                <SelectTrigger id="edit-expense-payment-account"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="UNSPECIFIED">Not specified</SelectItem>
                  <SelectItem value="BOFA_DEBIT">BofA Debit Card</SelectItem>
                  <SelectItem value="BOFA_CREDIT">BofA Credit Card</SelectItem>
                  <SelectItem value="CHASE_CREDIT">Chase Credit Card</SelectItem>
                  <SelectItem value="CASH_OTHER">Cash / Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><Label htmlFor="edit-expense-amount">Amount</Label><Input id="edit-expense-amount" type="number" min="0.01" step="0.01" value={editExpense.amount} onChange={(event) => setEditExpense((previous) => ({ ...previous, amount: event.target.value }))} /></div>
              <div className="space-y-2"><Label htmlFor="edit-expense-currency">Currency</Label>
                <Select value={editExpense.currency} onValueChange={(value) => setEditExpense((previous) => ({ ...previous, currency: value }))}>
                  <SelectTrigger id="edit-expense-currency"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="INR">INR</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2"><Label htmlFor="edit-expense-rate">USD/INR reference rate *</Label><Input id="edit-expense-rate" type="number" step="0.000001" min="1" max="200" value={editExpense.exchangeRate} onChange={(event) => setEditExpense((previous) => ({ ...previous, exchangeRate: event.target.value }))} /></div>
            <div className="space-y-2"><Label htmlFor="edit-expense-date">Date</Label><Input id="edit-expense-date" type="date" value={editExpense.date} onChange={(event) => setEditExpense((previous) => ({ ...previous, date: event.target.value }))} /></div>
            <div className="space-y-2"><Label htmlFor="edit-expense-description">Description</Label><Textarea id="edit-expense-description" rows={3} value={editExpense.description} onChange={(event) => setEditExpense((previous) => ({ ...previous, description: event.target.value }))} /></div>
            <Button className="w-full" onClick={() => void handleUpdateExpense()} disabled={isSavingEdit}>{isSavingEdit ? "Saving..." : "Save Changes"}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        onConfirm={() => { void handleDeleteExpense() }}
        title="Delete this expense?"
        description={deleteTarget ? `Delete “${deleteTarget.description || deleteTarget.category}” dated ${formatDate(deleteTarget.date)}? This action cannot be undone.` : "This action cannot be undone."}
      />
    </div>
  )
}
