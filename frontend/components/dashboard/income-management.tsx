"use client"

import type React from "react"

import { useCallback, useEffect, useState } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { API, apiGetAllPages, apiRequest } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Plus,
  Edit,
  Trash2,
  DollarSign,
  Calendar,
  Repeat,
  AlertCircle,
  IndianRupee,
  Info,
  RefreshCw,
} from "lucide-react"
import { formatUSD, formatINR, calculateINREquivalent, getCurrentExchangeRate, getHistoricalExchangeRate, isValidExchangeRate, formatCurrencyAmount, formatFinancialAmount, aggregateFinancialAmounts, formatDate, getTodayDateString, convertFinancialAmount } from "@/lib/utils"
import { SortableTableHead } from "@/components/dashboard/sortable-table-head"
import { sortTableRows, type TableSortDirection } from "@/lib/table-sorting"
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider"
import { TablePagination } from "@/components/dashboard/table-pagination"
import { WorkflowTableToolbar } from "@/components/dashboard/workflow-table-toolbar"
import { ConfirmDeleteDialog } from "@/components/dashboard/confirm-delete-dialog"

interface Income {
  id: string
  source: string
  amount: number
  currency: string
  category: string | null
  description: string | null
  date: string
  recurring: boolean | null
  recurringFrequency: string | null
  exchangeRate: number | null
  inrEquivalent: number | null
  transactionStatus?: "PENDING" | "POSTED" | "CANCELLED" | "REVERSED"
}

const incomeCategories = ["Salary", "Freelance", "Business", "Investment", "Rental", "Bonus", "Commission", "Other"]

const frequencies = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
]

export default function IncomeManagement() {
  const { accessToken } = useAuth()
  const { displayCurrency } = useDisplayCurrency()
  const [incomes, setIncomes] = useState<Income[]>([])
  const [historicalRates, setHistoricalRates] = useState<Record<string, number>>({})
  const [searchTerm, setSearchTerm] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<Income | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortConfig, setSortConfig] = useState<{ field: "date" | "amount"; direction: TableSortDirection }>({ field: "date", direction: "desc" })
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingIncome, setEditingIncome] = useState<Income | null>(null)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [currentExchangeRate, setCurrentExchangeRate] = useState<number>(0)
  const [fetchingRate, setFetchingRate] = useState(false)

  const [formData, setFormData] = useState({
    source: "",
    amount: "",
    currency: "USD",
    category: "",
    description: "",
    date: getTodayDateString(),
    is_recurring: false,
    recurring_frequency: "",
    exchange_rate: "",
  })

  const fetchCurrentExchangeRate = useCallback(async () => {
    setFetchingRate(true)
    try {
      const rate = await getCurrentExchangeRate()
      setCurrentExchangeRate(rate)
      setFormData((prev) => ({ ...prev, exchange_rate: rate.toString() }))
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load a current USD/INR reference rate. Enter one manually.")
    } finally {
      setFetchingRate(false)
    }
  }, [])

  const fetchIncomes = useCallback(async () => {
    if (!accessToken) {
      setError("Please sign in to view income.")
      setLoading(false)
      return
    }

    try {
      setError("")
      const page = await apiGetAllPages<Income>(`${API.income}?sort=date,desc`, accessToken)
      setIncomes(page)

      // Imported statement income has no saved FX rate. Resolve a historical
      // observation for display without changing the original stored amount.
      const missingRateDates = Array.from(new Set(page
        .filter((income) => !isValidExchangeRate(Number(income.exchangeRate)) &&
          (income.currency.toUpperCase() === "USD" || income.currency.toUpperCase() === "INR"))
        .map((income) => income.date.slice(0, 10))))
      void Promise.all(missingRateDates.map(async (date) => {
        try {
          const result = await getHistoricalExchangeRate(date)
          return [date, result.rate] as const
        } catch (rateError) {
          console.warn("Historical USD/INR rate unavailable for income on " + date + ":", rateError)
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
      console.error("Error fetching incomes:", error)
      setError(error instanceof Error ? error.message : "Failed to fetch income data")
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void fetchIncomes()
    void fetchCurrentExchangeRate()
  }, [fetchIncomes, fetchCurrentExchangeRate])

  const incomesWithRates = incomes.map((income) => ({
    ...income,
    exchangeRate: income.exchangeRate ?? historicalRates[income.date.slice(0, 10)],
  }))
  const postedIncomes = incomesWithRates.filter((income) => (income.transactionStatus || "POSTED") === "POSTED")
  const pendingIncomes = incomesWithRates.filter((income) => (income.transactionStatus || "POSTED") === "PENDING")
  const filteredIncomes = incomesWithRates.filter((income) => {
    const query = searchTerm.trim().toLowerCase()
    const matchesSearch = !query || [income.source, income.category || "", income.description || "", income.date]
      .some((value) => value.toLowerCase().includes(query))
    const matchesCategory = categoryFilter === "all" || income.category === categoryFilter
    return matchesSearch && matchesCategory && (!dateFrom || income.date >= dateFrom) && (!dateTo || income.date <= dateTo)
  })
  const sortedFilteredIncomes = sortTableRows(filteredIncomes, sortConfig.direction, (income) => sortConfig.field === "date" ? income.date : convertFinancialAmount(income, displayCurrency))
  const pageCount = Math.max(1, Math.ceil(sortedFilteredIncomes.length / pageSize))
  const safePage = Math.min(currentPage, pageCount)
  const visibleIncomes = sortedFilteredIncomes.slice((safePage - 1) * pageSize, safePage * pageSize)
  const toggleSort = (field: "date" | "amount") => {
    setSortConfig((current) => ({ field, direction: current.field === field ? (current.direction === "asc" ? "desc" : "asc") : field === "date" ? "desc" : "asc" }))
    setCurrentPage(1)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setSuccess("")

    if (!accessToken) {
      setError("Your session has expired. Please sign in again.")
      return
    }

    try {
      const amount = Number.parseFloat(formData.amount)
      const rate = Number.parseFloat(formData.exchange_rate)
      if (!isValidExchangeRate(rate)) {
        setError("Please enter a valid USD/INR reference rate between 1 and 200")
        return
      }
      const exchangeRate = rate
      const inrEquivalent = formData.currency === "INR" ? amount : calculateINREquivalent(amount, rate)

      const incomeData = {
        source: formData.source,
        amount,
        currency: formData.currency,
        category: formData.category || null,
        description: formData.description || null,
        date: formData.date,
        recurring: formData.is_recurring,
        recurringFrequency: formData.is_recurring ? formData.recurring_frequency : null,
        exchangeRate,
        inrEquivalent,
      }

      if (editingIncome) {
        await apiRequest<Income>(`${API.income}/${editingIncome.id}`, accessToken, {
          method: "PUT",
          body: JSON.stringify(incomeData),
        })
      } else {
        await apiRequest<Income>(API.income, accessToken, {
          method: "POST",
          body: JSON.stringify(incomeData),
        })
      }

      setSuccess(editingIncome ? "Income updated successfully!" : "Income added successfully!")
      await fetchIncomes()
      setDialogOpen(false)
      resetForm()
      setTimeout(() => setSuccess(""), 3000)
    } catch (error) {
      console.error("Error saving income:", error)
      setError(error instanceof Error ? error.message : "Failed to save income")
    }
  }

  const handleEdit = (income: Income) => {
    setEditingIncome(income)
    setFormData({
      source: income.source,
      amount: income.amount.toString(),
      currency: income.currency,
      category: income.category || "",
      description: income.description || "",
      date: income.date,
      is_recurring: Boolean(income.recurring),
      recurring_frequency: income.recurringFrequency || "",
      exchange_rate: income.exchangeRate?.toString() || "",
    })
    setDialogOpen(true)
  }

  const handleDelete = async () => {
    const target = deleteTarget
    if (!target) return
    if (!accessToken) {
      setError("Your session has expired. Please sign in again.")
      return
    }

    try {
      setError("")
      await apiRequest<void>(`${API.income}/${target.id}`, accessToken, { method: "DELETE" })
      setDeleteTarget(null)
      setSuccess("Income deleted successfully!")
      await fetchIncomes()
      setTimeout(() => setSuccess(""), 3000)
    } catch (error) {
      console.error("Error deleting income:", error)
      setError(error instanceof Error ? error.message : "Failed to delete income")
    }
  }

  const resetForm = () => {
    setFormData({
      source: "",
      amount: "",
      currency: "USD",
      category: "",
      description: "",
      date: getTodayDateString(),
      is_recurring: false,
      recurring_frequency: "",
      exchange_rate: currentExchangeRate.toString(),
    })
    setEditingIncome(null)
    setError("")
  }

  // Convert each source record with its own saved historical rate before summing.
  const totalIncome = aggregateFinancialAmounts(postedIncomes, displayCurrency)
  const pendingIncomeTotal = aggregateFinancialAmounts(pendingIncomes, displayCurrency)
  const monthlyRecurringIncome = aggregateFinancialAmounts(
    postedIncomes.filter((income) => income.recurring && income.recurringFrequency === "monthly"),
    displayCurrency,
  )

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <div className="h-6 bg-muted rounded w-32 animate-pulse" />
          <div className="h-4 bg-muted rounded w-48 animate-pulse" />
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-16 bg-muted rounded animate-pulse" />
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="ft-page-workspace ft-income-page space-y-6">
      {/* Error and Success Messages */}
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert>
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}

      {/* Currency Info Alert */}
      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription>
          <strong>Historical conversion:</strong> Every new income record saves its USD/INR reference rate, including INR entries. Switching display currency uses that record&apos;s saved rate, never today&apos;s rate. {currentExchangeRate > 0 ? `Current reference: ₹${currentExchangeRate} per $1.` : "Current reference rate unavailable; enter a verified rate before saving."}
        </AlertDescription>
      </Alert>

      {pendingIncomes.length > 0 && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            {pendingIncomes.length} pending income transaction(s) totaling {formatCurrencyAmount(pendingIncomeTotal.total, displayCurrency)}. They remain visible below but are excluded from posted income.
          </AlertDescription>
        </Alert>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Income ({displayCurrency})</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{formatCurrencyAmount(totalIncome.total, displayCurrency)}</div>
            <div className="text-sm text-muted-foreground">{totalIncome.unavailableCount > 0 ? `${totalIncome.unavailableCount} record(s) have no available historical rate` : "Converted using each record’s saved rate"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Monthly Recurring ({displayCurrency})</CardTitle>
            <Repeat className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{formatCurrencyAmount(monthlyRecurringIncome.total, displayCurrency)}</div>
            <div className="text-sm text-muted-foreground">{monthlyRecurringIncome.unavailableCount > 0 ? `${monthlyRecurringIncome.unavailableCount} record(s) need a saved rate` : "Monthly recurring income"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Income Sources</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{incomes.length}</div>
            <div className="text-sm text-muted-foreground">Active sources</div>
          </CardContent>
        </Card>
      </div>

      {/* Income Management */}
      <Card className="ft-ledger-card">
        <CardHeader className="ft-ledger-header">
          <div className="flex items-center justify-between gap-5">
            <div>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Income Management
              </CardTitle>
              <CardDescription className="ft-ledger-description">Track income with accurate exchange rates for historical transparency</CardDescription>
            </div>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={resetForm}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Income
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                  <DialogTitle>{editingIncome ? "Edit Income" : "Add New Income"}</DialogTitle>
                  <DialogDescription>
                    {editingIncome
                      ? "Update your income details"
                      : "Add a new income source with accurate exchange rate"}
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="source">Income Source *</Label>
                    <Input
                      id="source"
                      placeholder="e.g., Salary, Freelance Project, Business Income"
                      value={formData.source}
                      onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="amount">Amount *</Label>
                      <Input
                        id="amount"
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={formData.amount}
                        onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="currency">Currency *</Label>
                      <Select
                        value={formData.currency}
                        onValueChange={(value) => setFormData({ ...formData, currency: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USD">USD ($)</SelectItem>
                          <SelectItem value="INR">INR (₹)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {true && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="exchange_rate">USD/INR reference rate *</Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={fetchCurrentExchangeRate}
                          disabled={fetchingRate}
                        >
                          <RefreshCw className={`mr-2 h-4 w-4 ${fetchingRate ? "animate-spin" : ""}`} />
                          Refresh rate
                        </Button>
                      </div>
                      <Input
                        id="exchange_rate"
                        type="number"
                        step="0.000001"
                        placeholder="83.25"
                        value={formData.exchange_rate}
                        onChange={(e) => setFormData({ ...formData, exchange_rate: e.target.value })}
                        required
                      />
                      {formData.amount &&
                        formData.exchange_rate &&
                        Number.parseFloat(formData.amount) > 0 &&
                        Number.parseFloat(formData.exchange_rate) > 0 && (
                          <div className="text-sm text-muted-foreground bg-muted p-2 rounded">
                            <div className="flex items-center gap-1">
                              <IndianRupee className="h-3 w-3" />
                              <span>
                                INR Equivalent:{" "}
                                {formatINR(
                                  calculateINREquivalent(
                                    Number.parseFloat(formData.amount),
                                    Number.parseFloat(formData.exchange_rate),
                                  ),
                                )}
                              </span>
                            </div>
                            <div className="text-xs mt-1">
                              Saved with this record: $1 = ₹{formData.exchange_rate}
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="category">Category</Label>
                    <Select
                      value={formData.category}
                      onValueChange={(value) => setFormData({ ...formData, category: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        {incomeCategories.map((category) => (
                          <SelectItem key={category} value={category}>
                            {category}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="date">Date *</Label>
                    <Input
                      id="date"
                      type="date"
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      required
                    />
                  </div>

                  <div className="flex items-center space-x-2">
                    <Switch
                      id="recurring"
                      checked={formData.is_recurring}
                      onCheckedChange={(checked) => setFormData({ ...formData, is_recurring: checked })}
                    />
                    <Label htmlFor="recurring">Recurring Income</Label>
                  </div>

                  {formData.is_recurring && (
                    <div className="space-y-2">
                      <Label htmlFor="frequency">Frequency</Label>
                      <Select
                        value={formData.recurring_frequency}
                        onValueChange={(value) => setFormData({ ...formData, recurring_frequency: value })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select frequency" />
                        </SelectTrigger>
                        <SelectContent>
                          {frequencies.map((freq) => (
                            <SelectItem key={freq.value} value={freq.value}>
                              {freq.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="description">Description (Optional)</Label>
                    <Textarea
                      id="description"
                      placeholder="Additional notes about this income"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    />
                  </div>

                  <div className="flex justify-end space-x-2">
                    <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit">{editingIncome ? "Update" : "Add"} Income</Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {incomes.length === 0 ? (
            <div className="text-center py-12">
              <DollarSign className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No income recorded</h3>
              <p className="text-sm text-gray-500 mb-4">Get started by adding your first income source.</p>
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Add Your First Income
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <WorkflowTableToolbar
                searchValue={searchTerm}
                onSearchChange={(value) => { setSearchTerm(value); setCurrentPage(1) }}
                searchPlaceholder="Search source, category or description..."
                filterValue={categoryFilter}
                onFilterChange={(value) => { setCategoryFilter(value); setCurrentPage(1) }}
                filterOptions={incomeCategories.map((category) => ({ label: category, value: category }))}
                filterPlaceholder="All categories"
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={(value) => { setDateFrom(value); setCurrentPage(1) }}
                onDateToChange={(value) => { setDateTo(value); setCurrentPage(1) }}
                onClear={() => { setSearchTerm(""); setCategoryFilter("all"); setDateFrom(""); setDateTo(""); setCurrentPage(1) }}
              />
              {filteredIncomes.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">No income records match these search and filter settings.</div> : <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Source</TableHead>
                    <TableHead>Category</TableHead>
                    <SortableTableHead label={`Amount (${displayCurrency})`} field="amount" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                    <TableHead>Original Amount</TableHead>
                    <TableHead>Exchange Rate</TableHead>
                    <SortableTableHead label="Date" field="date" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleIncomes.map((income) => (
                    <TableRow key={income.id}>
                      <TableCell className="font-medium">{income.source}</TableCell>
                      <TableCell>{income.category && <Badge variant="secondary">{income.category}</Badge>}</TableCell>
                      <TableCell className="font-semibold">
                        {formatFinancialAmount(income, displayCurrency)}
                      </TableCell>
                      <TableCell className="text-green-600 font-semibold">
                        {formatCurrencyAmount(income.amount, income.currency)}
                      </TableCell>
                      <TableCell>
                        {income.exchangeRate ? (
                          <Badge variant="outline">₹{income.exchangeRate}</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>{formatDate(income.date)}</TableCell>
                      <TableCell>
                        {(income.transactionStatus || "POSTED") === "PENDING" && <Badge variant="secondary">Pending</Badge>}
                        {income.recurring ? (
                          <Badge variant="default">
                            <Repeat className="mr-1 h-3 w-3" />
                            {income.recurringFrequency}
                          </Badge>
                        ) : (
                          <Badge variant="outline">One-time</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end space-x-2">
                          <Button variant="ghost" size="sm" onClick={() => handleEdit(income)}>
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(income)}>
                            <Trash2 className="h-4 w-4" />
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
                totalItems={filteredIncomes.length}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
              />
              </>}
            </div>
          )}
        </CardContent>
      </Card>
      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        onConfirm={() => { void handleDelete() }}
        title="Delete this income record?"
        description={deleteTarget ? `Delete “${deleteTarget.source}” (${formatDate(deleteTarget.date)})? This action cannot be undone.` : "This action cannot be undone."}
      />
    </div>
  )
}
