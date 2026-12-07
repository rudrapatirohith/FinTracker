"use client"

export const dynamic = "force-dynamic"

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
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Plus, Edit, Trash2, CalendarIcon, Clock, Bell, CheckCircle } from "lucide-react"
import { formatDate, formatFinancialAmount, aggregateFinancialAmounts, getCurrentExchangeRate, calculateINREquivalent, isValidExchangeRate, parseDateOnly, formatDateOnly, getTodayDateString, addDaysToDateOnly, convertFinancialAmount } from "@/lib/utils"
import { AnimatedCurrencyValue } from "@/components/dashboard/animated-currency-value"
import { SortableTableHead } from "@/components/dashboard/sortable-table-head"
import { sortTableRows, type TableSortDirection } from "@/lib/table-sorting"
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider"
import { TablePagination } from "@/components/dashboard/table-pagination"
import { WorkflowTableToolbar } from "@/components/dashboard/workflow-table-toolbar"
import { ConfirmDeleteDialog } from "@/components/dashboard/confirm-delete-dialog"
import { cn } from "@/lib/utils"

interface ScheduledPayment {
  id: string
  paymentName: string
  amount: number
  currency: string
  category: string | null
  recipient: string | null
  dueDate: string
  frequency: string | null
  recurring: boolean
  autoPay: boolean
  status: string
  exchangeRate: number | null
  inrEquivalent: number | null
  reminderDays: number
  notes: string | null
}

const paymentCategories = [
  "Utilities",
  "Rent/Mortgage",
  "Insurance",
  "Loan Payment",
  "Subscription",
  "Credit Card",
  "Tax Payment",
  "Other",
]

const frequencies = [
  { value: "once", label: "One-time" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
]

export default function ScheduledPaymentsPage() {
  const { user, accessToken } = useAuth()
  const { displayCurrency } = useDisplayCurrency()
  const [currentExchangeRate, setCurrentExchangeRate] = useState(0)
  const [payments, setPayments] = useState<ScheduledPayment[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<ScheduledPayment | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortConfig, setSortConfig] = useState<{ field: "date" | "amount"; direction: TableSortDirection }>({ field: "date", direction: "desc" })
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingPayment, setEditingPayment] = useState<ScheduledPayment | null>(null)
  const [selectedDate, setSelectedDate] = useState<Date>()
  const [formError, setFormError] = useState("")

  const [formData, setFormData] = useState({
    paymentName: "",
    amount: "",
    currency: "USD",
    exchangeRate: "",
    category: "",
    recipient: "",
    dueDate: getTodayDateString(),
    frequency: "once",
    recurring: false,
    autoPay: false,
    reminderDays: 3,
    notes: "",
  })

  const fetchPayments = useCallback(async () => {
    if (!accessToken) { setLoading(false); return }
    try {
      const page = await apiGetAllPages<ScheduledPayment>(
        `${API.scheduledPayments}?sort=dueDate,asc`, accessToken
      )
      setPayments(page)
    } catch (error) {
      console.error("Error fetching scheduled payments:", error)
    } finally { setLoading(false) }
  }, [accessToken])

  useEffect(() => {
    void fetchPayments()
    let cancelled = false
    void getCurrentExchangeRate().then((rate) => {
      if (cancelled) return
      setCurrentExchangeRate(rate)
      setFormData((previous) => ({ ...previous, exchangeRate: rate.toString() }))
    }).catch((error) => {
      console.error("Unable to load the USD/INR reference rate:", error)
    })
    return () => { cancelled = true }
  }, [fetchPayments])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError("")
    if (!accessToken) return
    try {
      const amount = Number.parseFloat(formData.amount)
      const parsedRate = Number.parseFloat(formData.exchangeRate)
      const needsUsdInrRate = formData.currency === "USD" || formData.currency === "INR"
      if (needsUsdInrRate && !isValidExchangeRate(parsedRate)) throw new Error("Enter a valid USD/INR reference rate between 1 and 200.")
      const exchangeRate = isValidExchangeRate(parsedRate) ? parsedRate : null
      const paymentData = {
        paymentName: formData.paymentName,
        amount,
        currency: formData.currency,
        exchangeRate,
        inrEquivalent: formData.currency === "INR" ? amount : formData.currency === "USD" && exchangeRate != null ? calculateINREquivalent(amount, exchangeRate) : null,
        category: formData.category || null,
        recipient: formData.recipient || null,
        dueDate: formData.dueDate,
        frequency: formData.frequency,
        recurring: formData.recurring,
        autoPay: formData.autoPay,
        status: editingPayment?.status ?? "pending",
        reminderDays: formData.reminderDays,
        notes: formData.notes || null,
      }
      if (editingPayment) {
        await apiRequest<ScheduledPayment>(`${API.scheduledPayments}/${editingPayment.id}`, accessToken, {
          method: "PUT", body: JSON.stringify(paymentData),
        })
      } else {
        await apiRequest<ScheduledPayment>(API.scheduledPayments, accessToken, {
          method: "POST", body: JSON.stringify(paymentData),
        })
      }
      await fetchPayments()
      setDialogOpen(false)
      resetForm()
    } catch (error) {
      console.error("Error saving scheduled payment:", error)
      setFormError(error instanceof Error ? error.message : "Unable to save this scheduled payment.")
    }
  }

  const handleEdit = (payment: ScheduledPayment) => {
    setEditingPayment(payment)
    setFormData({
      paymentName: payment.paymentName,
      amount: payment.amount.toString(),
      currency: payment.currency,
      exchangeRate: payment.exchangeRate?.toString() || "",
      category: payment.category || "",
      recipient: payment.recipient || "",
      dueDate: payment.dueDate,
      frequency: payment.frequency || "once",
      recurring: payment.recurring,
      autoPay: payment.autoPay,
      reminderDays: payment.reminderDays,
      notes: payment.notes || "",
    })
    setDialogOpen(true)
  }

  const handleDelete = async () => {
    const target = deleteTarget
    if (!target || !accessToken) return
    try {
      await apiRequest<void>(`${API.scheduledPayments}/${target.id}`, accessToken, { method: "DELETE" })
      setDeleteTarget(null)
      await fetchPayments()
    } catch (error) {
      console.error("Error deleting scheduled payment:", error)
    }
  }

  const handleMarkPaid = async (id: string) => {
    if (!accessToken) return
    const payment = payments.find((item) => item.id === id)
    if (!payment) return
    try {
      // PUT is a full replacement in the backend contract; preserve all fields
      // so changing the status cannot accidentally clear the user's reminder data.
      const payload = {
        paymentName: payment.paymentName,
        amount: payment.amount,
        currency: payment.currency,
        exchangeRate: payment.exchangeRate,
        inrEquivalent: payment.inrEquivalent,
        category: payment.category,
        recipient: payment.recipient,
        dueDate: payment.dueDate,
        frequency: payment.frequency,
        recurring: payment.recurring,
        autoPay: payment.autoPay,
        status: "paid",
        reminderDays: payment.reminderDays,
        notes: payment.notes,
      }
      await apiRequest<ScheduledPayment>(`${API.scheduledPayments}/${id}`, accessToken, {
        method: "PUT", body: JSON.stringify(payload),
      })
      await fetchPayments()
    } catch (error) {
      console.error("Error marking scheduled payment as paid:", error)
    }
  }

  const resetForm = () => {
    setFormData({
      paymentName: "",
      amount: "",
      currency: "USD",
      exchangeRate: currentExchangeRate.toString(),
      category: "",
      recipient: "",
      dueDate: getTodayDateString(),
      frequency: "once",
      recurring: false,
      autoPay: false,
      reminderDays: 3,
      notes: "",
    })
    setEditingPayment(null)
    setFormError("")
  }

  const upcomingPayments = payments.filter((p) => p.status === "pending")
  const totalUpcoming = aggregateFinancialAmounts(upcomingPayments, displayCurrency)
  const today = getTodayDateString()
  const overduePayments = payments.filter((p) => p.status === "pending" && p.dueDate < today).length
  const filteredPayments = payments.filter((payment) => {
    const query = searchTerm.trim().toLowerCase()
    const matchesSearch = !query || [payment.paymentName, payment.recipient || "", payment.category || "", payment.notes || "", payment.dueDate]
      .some((value) => value.toLowerCase().includes(query))
    return matchesSearch && (statusFilter === "all" || payment.status === statusFilter) &&
      (!dateFrom || payment.dueDate >= dateFrom) && (!dateTo || payment.dueDate <= dateTo)
  })
  const sortedFilteredPayments = sortTableRows(filteredPayments, sortConfig.direction, (payment) => sortConfig.field === "date" ? payment.dueDate : convertFinancialAmount(payment, displayCurrency))
  const pageCount = Math.max(1, Math.ceil(sortedFilteredPayments.length / pageSize))
  const safePage = Math.min(currentPage, pageCount)
  const visiblePayments = sortedFilteredPayments.slice((safePage - 1) * pageSize, safePage * pageSize)
  const toggleSort = (field: "date" | "amount") => {
    setSortConfig((current) => ({ field, direction: current.field === field ? (current.direction === "asc" ? "desc" : "asc") : field === "date" ? "desc" : "asc" }))
    setCurrentPage(1)
  }

  if (loading) {
    return (
      <div className="ft-page-workspace ft-payments-page space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Scheduled Payments</h1>
          <p className="text-muted-foreground">Manage your upcoming payments and reminders</p>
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
    <div className="ft-page-workspace ft-payments-page space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Scheduled Payments</h1>
        <p className="text-muted-foreground">Manage your upcoming payments and reminders</p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Upcoming Total ({displayCurrency})</CardTitle>
            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600"><AnimatedCurrencyValue value={totalUpcoming.total} currency={displayCurrency} resetKey={`${user?.id ?? "anonymous"}:${displayCurrency}`} />
            <p className="text-xs text-muted-foreground">{totalUpcoming.unavailableCount} record(s) without a saved rate</p></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Payments</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{upcomingPayments.length}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Overdue</CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{overduePayments}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Auto Pay</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{payments.filter((p) => p.autoPay).length}</div>
          </CardContent>
        </Card>
      </div>

      {/* Payments Management */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Scheduled Payments</CardTitle>
              <CardDescription>Manage your upcoming payments and set reminders</CardDescription>
            </div>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={resetForm}>
                  <Plus className="mr-2 h-4 w-4" />
                  Schedule Payment
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                  <DialogTitle>{editingPayment ? "Edit Payment" : "Schedule New Payment"}</DialogTitle>
                  <DialogDescription>
                    {editingPayment ? "Update payment details" : "Schedule a new payment with reminders"}
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  {formError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{formError}</p>}
                  <div className="space-y-2">
                    <Label htmlFor="paymentName">Payment Name</Label>
                    <Input
                      id="paymentName"
                      placeholder="e.g., Electric Bill, Rent"
                      value={formData.paymentName}
                      onChange={(e) => setFormData({ ...formData, paymentName: e.target.value })}
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="amount">Amount</Label>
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
                      <Label htmlFor="currency">Currency</Label>
                      <Select
                        value={formData.currency}
                        onValueChange={(value) => setFormData({ ...formData, currency: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USD">USD</SelectItem>
                          <SelectItem value="EUR">EUR</SelectItem>
                          <SelectItem value="GBP">GBP</SelectItem>
                          <SelectItem value="CAD">CAD</SelectItem>
                          <SelectItem value="AUD">AUD</SelectItem>
                          <SelectItem value="INR">INR</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {(formData.currency === "USD" || formData.currency === "INR") && <div className="space-y-2">
                    <Label htmlFor="payment_exchange_rate">USD/INR reference rate saved with this payment</Label>
                    <Input id="payment_exchange_rate" type="number" step="0.000001" min="0.000001" max="199.999999" value={formData.exchangeRate} onChange={(e) => setFormData({ ...formData, exchangeRate: e.target.value })} required />
                    <p className="text-xs text-muted-foreground">$1 = ₹{Number.parseFloat(formData.exchangeRate || "0").toFixed(4)}. Non-USD/INR currencies remain in their original currency.</p>
                  </div>}

                  <div className="grid grid-cols-2 gap-4">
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
                          {paymentCategories.map((category) => (
                            <SelectItem key={category} value={category.toLowerCase()}>
                              {category}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="recipient">Recipient</Label>
                      <Input
                        id="recipient"
                        placeholder="e.g., Electric Company"
                        value={formData.recipient}
                        onChange={(e) => setFormData({ ...formData, recipient: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="payment-due-date">Due Date</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          id="payment-due-date"
                          data-testid="payment-due-date-trigger"
                          variant="outline"
                          className={cn(
                            "w-full justify-start text-left font-normal",
                            !formData.dueDate && "text-muted-foreground",
                          )}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {formData.dueDate ? formatDate(formData.dueDate, "PPP") : "Pick a date"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0">
                        <Calendar
                          mode="single"
                          selected={formData.dueDate ? parseDateOnly(formData.dueDate) : undefined}
                          onSelect={(date) =>
                            setFormData({ ...formData, dueDate: date ? formatDateOnly(date) : "" })
                          }
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Switch
                      id="recurring"
                      checked={formData.recurring}
                      onCheckedChange={(checked) => setFormData({ ...formData, recurring: checked })}
                    />
                    <Label htmlFor="recurring">Recurring Payment</Label>
                  </div>

                  {formData.recurring && (
                    <div className="space-y-2">
                      <Label htmlFor="frequency">Frequency</Label>
                      <Select
                        value={formData.frequency}
                        onValueChange={(value) => setFormData({ ...formData, frequency: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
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

                  <div className="flex items-center space-x-2">
                    <Switch
                      id="autoPay"
                      checked={formData.autoPay}
                      onCheckedChange={(checked) => setFormData({ ...formData, autoPay: checked })}
                    />
                    <Label htmlFor="autoPay">Auto Pay (when available)</Label>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="reminderDays">Reminder Days Before</Label>
                    <Select
                      value={formData.reminderDays.toString()}
                      onValueChange={(value) => setFormData({ ...formData, reminderDays: Number.parseInt(value) })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 day</SelectItem>
                        <SelectItem value="3">3 days</SelectItem>
                        <SelectItem value="7">1 week</SelectItem>
                        <SelectItem value="14">2 weeks</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="notes">Notes (Optional)</Label>
                    <Textarea
                      id="notes"
                      placeholder="Additional notes about this payment"
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    />
                  </div>

                  <div className="flex justify-end space-x-2">
                    <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit">{editingPayment ? "Update" : "Schedule"} Payment</Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <div className="text-center py-8">
              <CalendarIcon className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-2 text-sm font-semibold text-foreground">No payments scheduled</h3>
              <p className="mt-1 text-sm text-muted-foreground">Get started by scheduling your first payment.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <WorkflowTableToolbar
                searchValue={searchTerm}
                onSearchChange={(value) => { setSearchTerm(value); setCurrentPage(1) }}
                searchPlaceholder="Search payment, recipient, category or notes..."
                filterValue={statusFilter}
                onFilterChange={(value) => { setStatusFilter(value); setCurrentPage(1) }}
                filterOptions={[{ label: "Pending", value: "pending" }, { label: "Paid", value: "paid" }]}
                filterPlaceholder="All statuses"
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={(value) => { setDateFrom(value); setCurrentPage(1) }}
                onDateToChange={(value) => { setDateTo(value); setCurrentPage(1) }}
                onClear={() => { setSearchTerm(""); setStatusFilter("all"); setDateFrom(""); setDateTo(""); setCurrentPage(1) }}
              />
              {filteredPayments.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">No scheduled payments match these filters.</div> : <>
              <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Payment</TableHead>
                  <TableHead>Recipient</TableHead>
                  <SortableTableHead label={`Amount (${displayCurrency})`} field="amount" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                  <SortableTableHead label="Due Date" field="date" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                  <TableHead>Status</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiblePayments.map((payment) => {
                  const isOverdue = payment.dueDate < today && payment.status === "pending"
                  const isDueSoon =
                    payment.dueDate <= addDaysToDateOnly(today, payment.reminderDays) &&
                    payment.status === "pending"

                  return (
                    <TableRow key={payment.id} className={isOverdue ? "bg-red-50 dark:bg-red-950/30" : isDueSoon ? "bg-yellow-50 dark:bg-yellow-950/30" : ""}>
                      <TableCell>
                        <div>
                          <p className="font-medium">{payment.paymentName}</p>
                          {payment.category && <p className="text-sm text-muted-foreground">{payment.category}</p>}
                        </div>
                      </TableCell>
                      <TableCell>{payment.recipient || "—"}</TableCell>
                      <TableCell className="font-semibold">
                        {formatFinancialAmount(payment, displayCurrency)}
                      </TableCell>
                      <TableCell>
                        <div>
                          <p>{formatDate(payment.dueDate)}</p>
                          {isOverdue && <p className="text-xs text-red-600">Overdue</p>}
                          {isDueSoon && !isOverdue && <p className="text-xs text-yellow-600">Due soon</p>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            payment.status === "paid"
                              ? "default"
                              : isOverdue
                                ? "destructive"
                                : isDueSoon
                                  ? "secondary"
                                  : "outline"
                          }
                        >
                          {payment.status === "paid" ? "Paid" : isOverdue ? "Overdue" : "Pending"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {payment.recurring && <Badge variant="outline">Recurring</Badge>}
                          {payment.autoPay && <Badge variant="secondary">Auto Pay</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end space-x-2">
                          {payment.status === "pending" && (
                            <Button variant="ghost" size="sm" onClick={() => handleMarkPaid(payment.id)}>
                              <CheckCircle className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" onClick={() => handleEdit(payment)}>
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(payment)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
              </Table>
              <TablePagination
                page={safePage}
                pageSize={pageSize}
                totalItems={filteredPayments.length}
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
        title="Delete this scheduled payment?"
        description={deleteTarget ? `Delete “${deleteTarget.paymentName}” due ${formatDate(deleteTarget.dueDate)}? This action cannot be undone.` : "This action cannot be undone."}
      />
    </div>
  )
}
