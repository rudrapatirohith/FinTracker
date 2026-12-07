"use client"

import type React from "react"

import { useCallback, useEffect, useState } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { API, apiGetAllPages, apiRequest } from "@/lib/api"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Plus,
  CreditCard,
  TrendingDown,
  Calendar,
  DollarSign,
  Edit,
  Trash2,
  AlertCircle,
  Info,
} from "lucide-react"
import { roundCurrencyAmount, aggregateFinancialAmounts, formatFinancialAmount, formatCurrencyAmount, getCurrentExchangeRate, getHistoricalExchangeRate, isValidExchangeRate, calculateINREquivalent, formatDate, getTodayDateString, convertFinancialAmount } from "@/lib/utils"
import { AnimatedCurrencyValue } from "@/components/dashboard/animated-currency-value"
import { SortableTableHead } from "@/components/dashboard/sortable-table-head"
import { sortTableRows, type TableSortDirection } from "@/lib/table-sorting"
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider"
import { TablePagination } from "@/components/dashboard/table-pagination"
import { WorkflowTableToolbar } from "@/components/dashboard/workflow-table-toolbar"
import { ConfirmDeleteDialog } from "@/components/dashboard/confirm-delete-dialog"

interface Loan {
  id: string
  loanName: string
  principalAmount: number
  currentBalance: number
  interestRate: number | null
  monthlyPayment: number | null
  startDate: string
  endDate: string | null
  lender: string | null
  loanType: string | null
  currency: "INR" | "USD"
  exchangeRate: number | null
  status: string
}

interface Payment {
  id: string
  loanId: string
  amount: number
  principalAmount: number
  interestAmount: number
  paymentDate: string
  paymentMethod?: string | null
  currency: string
  exchangeRate: number | null
  inrEquivalent: number | null
  notes?: string
  loan?: Loan
}

function formatLoanStatus(status: string): string {
  return status
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

export default function LoanTracker() {
  const { user, accessToken } = useAuth()
  const { displayCurrency } = useDisplayCurrency()
  const [currentExchangeRate, setCurrentExchangeRate] = useState(0)
  const [loans, setLoans] = useState<Loan[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [loanSearchTerm, setLoanSearchTerm] = useState("")
  const [loanStatusFilter, setLoanStatusFilter] = useState("all")
  const [paymentSearchTerm, setPaymentSearchTerm] = useState("")
  const [paymentLoanFilter, setPaymentLoanFilter] = useState("all")
  const [paymentDateFrom, setPaymentDateFrom] = useState("")
  const [paymentDateTo, setPaymentDateTo] = useState("")
  const [deleteLoanTarget, setDeleteLoanTarget] = useState<Loan | null>(null)
  const [deletePaymentTarget, setDeletePaymentTarget] = useState<Payment | null>(null)
  const [historicalRates, setHistoricalRates] = useState<Record<string, { rate: number; rateDate: string }>>({})
  const [currentPaymentPage, setCurrentPaymentPage] = useState(1)
  const [paymentPageSize, setPaymentPageSize] = useState(10)
  const [paymentSortConfig, setPaymentSortConfig] = useState<{ field: "date" | "amount"; direction: TableSortDirection }>({ field: "date", direction: "desc" })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [formError, setFormError] = useState("")
  const [success, setSuccess] = useState("")

  // Form states
  const [isAddingLoan, setIsAddingLoan] = useState(false)
  const [isAddingPayment, setIsAddingPayment] = useState(false)
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null)
  const [loanForm, setLoanForm] = useState({
    loan_name: "",
    principal_amount: "",
    interest_rate: "",
    currency: "INR" as "INR" | "USD",
    exchange_rate: "",
  })
  const [paymentForm, setPaymentForm] = useState({
    loan_id: "",
    total_amount: "",
    principal_amount: "",
    interest_amount: "",
    payment_date: getTodayDateString(),
    notes: "",
  })

  useEffect(() => {
    let cancelled = false
    void getCurrentExchangeRate().then((rate) => {
      if (cancelled) return
      setCurrentExchangeRate(rate)
      setLoanForm((previous) => ({ ...previous, exchange_rate: rate.toString() }))
    }).catch((error) => {
      if (!cancelled) setFormError(error instanceof Error ? error.message : "Unable to load the USD/INR rate. Enter it manually.")
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    // Auto-calculate total amount when principal or interest changes
    const principal = Number.parseFloat(paymentForm.principal_amount) || 0
    const interest = Number.parseFloat(paymentForm.interest_amount) || 0
    const total = roundCurrencyAmount(principal + interest)

    if (total > 0) {
      setPaymentForm((prev) => ({
        ...prev,
        total_amount: total.toString(),
      }))
    }
  }, [paymentForm.principal_amount, paymentForm.interest_amount])

  const fetchData = useCallback(async () => {
    if (!accessToken) {
      setError("Please sign in to view loans.")
      setLoading(false)
      return
    }
    try {
      setError("")
      const loanPage = await apiGetAllPages<Loan>(`${API.loans}?sort=createdAt,desc`, accessToken)
      const loansData = loanPage
      // Payments are a nested resource because the backend verifies ownership
      // of both the loan and each payment before returning or mutating records.
      const paymentPages = await Promise.all(
        loansData.map(async (loan) => {
          const page = await apiGetAllPages<Payment>(
            `${API.loans}/${loan.id}/payments?sort=paymentDate,desc`,
            accessToken
          )
          return page.map((payment) => ({ ...payment, loan }))
        })
      )
      // Merge payments from every loan into one globally newest-first history.
      const paymentsData = paymentPages.flat().sort((left, right) =>
        right.paymentDate.localeCompare(left.paymentDate)
      )
      setLoans(loansData)
      setPayments(paymentsData)
      setCurrentPaymentPage(1)
    } catch (error) {
      console.error("Error fetching loan data:", error)
      setError(error instanceof Error ? error.message : "Failed to fetch loans and payments")
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  useEffect(() => {
    let cancelled = false

    // Legacy rows may predate persisted exchange rates. Resolve each distinct
    // record date once; the helper caches requests and reports the actual
    // observation date when the requested date was a weekend or holiday.
    const missingRateDates = Array.from(new Set([
      ...loans
        .filter((loan) => !isValidExchangeRate(Number(loan.exchangeRate)))
        .map((loan) => loan.startDate),
      ...payments
        .filter((payment) => !isValidExchangeRate(Number(payment.exchangeRate)))
        .map((payment) => payment.paymentDate),
    ])).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))

    if (missingRateDates.length === 0) return () => { cancelled = true }

    void Promise.all(missingRateDates.map(async (date) => {
      try {
        const historicalRate = await getHistoricalExchangeRate(date)
        return [date, { rate: historicalRate.rate, rateDate: historicalRate.rateDate }] as const
      } catch (rateError) {
        console.warn(`Historical USD/INR rate unavailable for ${date}:`, rateError)
        return null
      }
    })).then((results) => {
      if (cancelled) return
      setHistoricalRates((previous) => {
        const next = { ...previous }
        for (const result of results) {
          if (result) next[result[0]] = result[1]
        }
        return next
      })
    })

    return () => { cancelled = true }
  }, [loans, payments])

  const handleAddLoan = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setFormError("")
    if (!accessToken) {
      setFormError("Your session has expired. Please sign in again.")
      setLoading(false)
      return
    }
    try {
      const principalAmount = roundCurrencyAmount(Number.parseFloat(loanForm.principal_amount))
      const exchangeRate = Number.parseFloat(loanForm.exchange_rate)
      if (!isValidExchangeRate(exchangeRate)) {
        setFormError("Enter a valid USD/INR reference rate between 1 and 200.")
        setLoading(false)
        return
      }
      const payload = {
        loanName: loanForm.loan_name,
        principalAmount,
        currentBalance: principalAmount,
        interestRate: Number.parseFloat(loanForm.interest_rate) || 0,
        monthlyPayment: null,
        startDate: getTodayDateString(),
        endDate: null,
        lender: null,
        loanType: "personal",
        currency: loanForm.currency,
        exchangeRate,
        status: "active",
      }
      await apiRequest<Loan>(API.loans, accessToken, {
        method: "POST", body: JSON.stringify(payload),
      })
      setSuccess("Loan added successfully!")
      setIsAddingLoan(false)
      setLoanForm({ loan_name: "", principal_amount: "", interest_rate: "", currency: "INR", exchange_rate: currentExchangeRate.toString() })
      await fetchData()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Failed to add loan")
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteLoan = async () => {
    const loan = deleteLoanTarget
    if (!loan) return
    // Deleting a loan also deletes its associated payment history through the database's ON DELETE CASCADE constraint.
    if (!accessToken) {
      setError("Your session has expired. Please sign in again.")
      return
    }

    setLoading(true)
    setError("")
    setSuccess("")
    try {
      await apiRequest<void>(`${API.loans}/${loan.id}`, accessToken, {
        method: "DELETE",
      })
      setDeleteLoanTarget(null)
      setSuccess("Loan and its payment history deleted successfully.")
      await fetchData()
    } catch (error) {
      setError(error instanceof Error ? error.message : "Failed to delete loan")
    } finally {
      setLoading(false)
    }
  }

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setFormError("")
    if (!accessToken) {
      setFormError("Your session has expired. Please sign in again.")
      setLoading(false)
      return
    }
    try {
      const principalAmount = roundCurrencyAmount(Number.parseFloat(paymentForm.principal_amount) || 0)
      const interestAmount = roundCurrencyAmount(Number.parseFloat(paymentForm.interest_amount) || 0)
      const totalAmount = roundCurrencyAmount(principalAmount + interestAmount)
      if (principalAmount < 0 || interestAmount < 0) {
        setFormError("Principal and interest amounts cannot be negative.")
        return
      }
      if (totalAmount <= 0 || Math.abs(Number.parseFloat(paymentForm.total_amount) - totalAmount) > 0.005) {
        setFormError("Payment amount must equal principal + interest and be greater than zero.")
        return
      }
      const loan = loans.find((item) => item.id === paymentForm.loan_id)
      if (!loan) {
        setFormError("Select a valid loan before recording a payment.")
        return
      }
      if (principalAmount > loan.currentBalance + 0.005) {
        setFormError(`Principal payment cannot exceed the remaining loan balance of ${loan.currency} ${loan.currentBalance.toLocaleString()}.`)
        return
      }
      // Capture the rate for the payment's own date, not today's quote.
      // If Frankfurter has no usable observation, do not silently substitute
      // a current rate and misrepresent the historical conversion.
      let paymentRate: number
      try {
        paymentRate = (await getHistoricalExchangeRate(paymentForm.payment_date)).rate
      } catch (rateError) {
        setFormError(rateError instanceof Error
          ? rateError.message
          : "Unable to retrieve the historical USD/INR rate for this payment date.")
        return
      }
      const payload = {
        amount: totalAmount,
        principalAmount,
        interestAmount,
        paymentDate: paymentForm.payment_date,
        paymentMethod: null,
        notes: paymentForm.notes || null,
        currency: loan.currency,
        exchangeRate: paymentRate,
        inrEquivalent: loan.currency === "INR" ? totalAmount : paymentRate != null && isValidExchangeRate(paymentRate) ? calculateINREquivalent(totalAmount, paymentRate) : null,
      }
      await apiRequest<Payment>(`${API.loans}/${loan.id}/payments`, accessToken, {
        method: "POST", body: JSON.stringify(payload),
      })
      setSuccess("Payment recorded successfully!")
      setIsAddingPayment(false)
      setPaymentForm({
        loan_id: "", total_amount: "", principal_amount: "", interest_amount: "",
        payment_date: getTodayDateString(), notes: "",
      })
      await fetchData()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Failed to record payment")
    } finally {
      setLoading(false)
    }
  }

  const handleEditPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingPayment || !accessToken) return
    setLoading(true)
    setFormError("")
    try {
      const principalAmount = roundCurrencyAmount(Number.parseFloat(paymentForm.principal_amount) || 0)
      const interestAmount = roundCurrencyAmount(Number.parseFloat(paymentForm.interest_amount) || 0)
      const totalAmount = roundCurrencyAmount(principalAmount + interestAmount)
      if (principalAmount < 0 || interestAmount < 0) {
        setFormError("Principal and interest amounts cannot be negative.")
        return
      }
      if (totalAmount <= 0) {
        setFormError("Payment amount must be greater than zero.")
        return
      }
      const loan = loans.find((item) => item.id === editingPayment.loanId)
      if (!loan) {
        setFormError("The parent loan for this payment could not be found.")
        return
      }
      const availablePrincipal = loan.currentBalance + editingPayment.principalAmount
      if (principalAmount > availablePrincipal + 0.005) {
        setFormError(`Principal payment cannot exceed the available balance of ${loan.currency} ${availablePrincipal.toLocaleString()}.`)
        return
      }
      // Keep an already-saved rate when the payment date is unchanged.
      // If its date changes or the legacy row has no rate, resolve the rate
      // for the date being saved rather than borrowing today's market quote.
      let paymentRate = editingPayment.exchangeRate
      if (!isValidExchangeRate(Number(paymentRate)) || paymentForm.payment_date !== editingPayment.paymentDate) {
        try {
          paymentRate = (await getHistoricalExchangeRate(paymentForm.payment_date)).rate
        } catch (rateError) {
          setFormError(rateError instanceof Error
            ? rateError.message
            : "Unable to retrieve the historical USD/INR rate for this payment date.")
          return
        }
      }
      const payload = {
        amount: totalAmount,
        principalAmount,
        interestAmount,
        paymentDate: paymentForm.payment_date,
        paymentMethod: editingPayment.paymentMethod ?? null,
        notes: paymentForm.notes || null,
        currency: loan.currency,
        exchangeRate: paymentRate,
        inrEquivalent: loan.currency === "INR" ? totalAmount : paymentRate != null && isValidExchangeRate(paymentRate) ? calculateINREquivalent(totalAmount, paymentRate) : null,
      }
      await apiRequest<Payment>(
        `${API.loans}/${loan.id}/payments/${editingPayment.id}`,
        accessToken,
        { method: "PUT", body: JSON.stringify(payload) }
      )
      setSuccess("Payment updated successfully!")
      setEditingPayment(null)
      setPaymentForm({
        loan_id: "", total_amount: "", principal_amount: "", interest_amount: "",
        payment_date: getTodayDateString(), notes: "",
      })
      await fetchData()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Failed to update payment")
    } finally {
      setLoading(false)
    }
  }

  const handleDeletePayment = async () => {
    const payment = deletePaymentTarget
    if (!payment) return
    if (!accessToken) {
      setError("Your session has expired. Please sign in again.")
      return
    }
    setLoading(true)
    setError("")
    try {
      // The backend reverses the principal reduction in the same transaction.
      await apiRequest<void>(
        `${API.loans}/${payment.loanId}/payments/${payment.id}`,
        accessToken,
        { method: "DELETE" }
      )
      setDeletePaymentTarget(null)
      setSuccess("Payment deleted successfully!")
      await fetchData()
    } catch (error) {
      setError(error instanceof Error ? error.message : "Failed to delete payment")
    } finally {
      setLoading(false)
    }
  }

  const startEditPayment = (payment: Payment) => {
    setEditingPayment(payment)
    setPaymentForm({
      loan_id: payment.loanId,
      total_amount: payment.amount.toString(),
      principal_amount: payment.principalAmount.toString(),
      interest_amount: payment.interestAmount.toString(),
      payment_date: payment.paymentDate,
      notes: payment.notes || "",
    })
  }

  const totalDebt = aggregateFinancialAmounts(
    loans.map((loan) => ({
      amount: loan.currentBalance,
      currency: loan.currency,
      exchangeRate: loan.exchangeRate ?? historicalRates[loan.startDate]?.rate,
    })),
    displayCurrency,
  )
  const totalInterestPaid = aggregateFinancialAmounts(
    payments.map((payment) => ({
      amount: payment.interestAmount,
      currency: payment.currency,
      exchangeRate: payment.exchangeRate ?? historicalRates[payment.paymentDate]?.rate,
    })),
    displayCurrency,
  )
  const filteredLoans = loans.filter((loan) => {
    const query = loanSearchTerm.trim().toLowerCase()
    return (!query || [loan.loanName, loan.lender || "", loan.loanType || ""].some((value) => value.toLowerCase().includes(query))) &&
      (loanStatusFilter === "all" || loan.status === loanStatusFilter)
  })
  const filteredPayments = payments.filter((payment) => {
    const query = paymentSearchTerm.trim().toLowerCase()
    const matchesSearch = !query || [payment.loan?.loanName || "", payment.paymentDate, payment.notes || "", payment.paymentMethod || "", String(payment.amount)]
      .some((value) => value.toLowerCase().includes(query))
    return matchesSearch && (paymentLoanFilter === "all" || payment.loanId === paymentLoanFilter) &&
      (!paymentDateFrom || payment.paymentDate >= paymentDateFrom) && (!paymentDateTo || payment.paymentDate <= paymentDateTo)
  })
  const sortedFilteredPayments = sortTableRows(filteredPayments, paymentSortConfig.direction, (payment) => paymentSortConfig.field === "date" ? payment.paymentDate : convertFinancialAmount(payment, displayCurrency))
  const paymentPageCount = Math.max(1, Math.ceil(sortedFilteredPayments.length / paymentPageSize))
  const safePaymentPage = Math.min(currentPaymentPage, paymentPageCount)
  const visiblePayments = sortedFilteredPayments.slice((safePaymentPage - 1) * paymentPageSize, safePaymentPage * paymentPageSize)
  const togglePaymentSort = (field: "date" | "amount") => {
    setPaymentSortConfig((current) => ({ field, direction: current.field === field ? (current.direction === "asc" ? "desc" : "asc") : field === "date" ? "desc" : "asc" }))
    setCurrentPaymentPage(1)
  }

  if (loading && loans.length === 0) {
    return (
      <div className="ft-page-workspace ft-loans-page space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Card key={i}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <div className="h-4 bg-muted rounded w-24 animate-pulse" />
                <div className="h-4 w-4 bg-muted rounded animate-pulse" />
              </CardHeader>
              <CardContent>
                <div className="h-8 bg-muted rounded w-32 animate-pulse mb-2" />
                <div className="h-3 bg-muted rounded w-20 animate-pulse" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="ft-page-workspace ft-loans-page space-y-6">
      <div className="flex items-center justify-end">
        <div className="flex gap-2">
          <Dialog open={isAddingLoan} onOpenChange={(open) => { setIsAddingLoan(open); setFormError("") }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Add Loan
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add New Loan</DialogTitle>
                <DialogDescription>Enter the details of your new loan</DialogDescription>
              </DialogHeader>
              <form onSubmit={handleAddLoan} className="space-y-4">
                {formError && <Alert variant="destructive" role="alert"><AlertCircle className="h-4 w-4" /><AlertDescription>{formError}</AlertDescription></Alert>}
                <div className="space-y-2">
                  <Label htmlFor="loan_name">Loan Name</Label>
                  <Input
                    id="loan_name"
                    value={loanForm.loan_name}
                    onChange={(e) => setLoanForm({ ...loanForm, loan_name: e.target.value })}
                    placeholder="e.g., Home Loan, Car Loan"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="principal_amount">Principal Amount</Label>
                    <Input
                      id="principal_amount"
                      type="number"
                      step="0.01"
                      value={loanForm.principal_amount}
                      onChange={(e) => setLoanForm({ ...loanForm, principal_amount: e.target.value })}
                      placeholder="0.00"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="currency">Currency</Label>
                    <Select
                      value={loanForm.currency}
                      onValueChange={(value: "INR" | "USD") => setLoanForm({ ...loanForm, currency: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INR">INR (₹)</SelectItem>
                        <SelectItem value="USD">USD ($)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="loan_exchange_rate">USD/INR reference rate saved with this loan</Label>
                  <Input id="loan_exchange_rate" type="number" step="0.000001" min="0.000001" max="199.999999" value={loanForm.exchange_rate} onChange={(e) => setLoanForm({ ...loanForm, exchange_rate: e.target.value })} required />
                  <p className="text-xs text-muted-foreground">$1 = ₹{Number.parseFloat(loanForm.exchange_rate || "0").toFixed(4)}. Used only when displaying this loan in the other currency.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="interest_rate">Interest Rate (%)</Label>
                  <Input
                    id="interest_rate"
                    type="number"
                    step="0.01"
                    value={loanForm.interest_rate}
                    onChange={(e) => setLoanForm({ ...loanForm, interest_rate: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsAddingLoan(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={loading}>
                    Add Loan
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={isAddingPayment} onOpenChange={(open) => { setIsAddingPayment(open); setFormError("") }}>
            <DialogTrigger asChild>
              <Button variant="outline">
                <DollarSign className="mr-2 h-4 w-4" />
                Record Payment
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Record Loan Payment</DialogTitle>
                <DialogDescription>Enter payment details</DialogDescription>
              </DialogHeader>

              <Alert>
                <Info className="h-4 w-4" />
                <AlertDescription>
                  <strong>Principal</strong> reduces your loan balance. <strong>Interest</strong> is tracked separately
                  and doesn&apos;t reduce the balance.
                </AlertDescription>
              </Alert>

              <form onSubmit={handleAddPayment} className="space-y-4">
                {formError && <Alert variant="destructive" role="alert"><AlertCircle className="h-4 w-4" /><AlertDescription>{formError}</AlertDescription></Alert>}
                <div className="space-y-2">
                  <Label htmlFor="loan_select">Select Loan</Label>
                  <Select
                    value={paymentForm.loan_id}
                    onValueChange={(value) => setPaymentForm({ ...paymentForm, loan_id: value })}
                    required
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a loan" />
                    </SelectTrigger>
                    <SelectContent>
                      {loans
                        .filter((loan) => loan.status === "active")
                        .map((loan) => (
                          <SelectItem key={loan.id} value={loan.id}>
                            {loan.loanName} - {loan.currency === "INR" ? "₹" : "$"}
                            {loan.currentBalance.toLocaleString()}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-xs text-muted-foreground">Payment conversion rate captured now: {isValidExchangeRate(currentExchangeRate) ? `$1 = ₹${currentExchangeRate.toFixed(4)}` : "Unavailable — refresh the page or try again before recording a payment."}</p>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="principal_amount">
                      Principal Amount
                      <Badge variant="secondary" className="ml-2 text-xs">
                        Reduces Balance
                      </Badge>
                    </Label>
                    <Input
                      id="principal_amount"
                      type="number"
                      step="0.01"
                      value={paymentForm.principal_amount}
                      onChange={(e) => setPaymentForm({ ...paymentForm, principal_amount: e.target.value })}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="interest_amount">
                      Interest Amount
                      <Badge variant="outline" className="ml-2 text-xs text-orange-600 border-orange-200">
                        Interest Only
                      </Badge>
                    </Label>
                    <Input
                      id="interest_amount"
                      type="number"
                      step="0.01"
                      value={paymentForm.interest_amount}
                      onChange={(e) => setPaymentForm({ ...paymentForm, interest_amount: e.target.value })}
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="total_amount">Total Payment Amount</Label>
                  <Input
                    id="total_amount"
                    type="number"
                    step="0.01"
                    value={paymentForm.total_amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, total_amount: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="payment_date">Payment Date</Label>
                  <Input
                    id="payment_date"
                    type="date"
                    value={paymentForm.payment_date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="notes">Notes (Optional)</Label>
                  <Input
                    id="notes"
                    value={paymentForm.notes}
                    onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                    placeholder="Payment notes..."
                  />
                </div>

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsAddingPayment(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={loading}>
                    Record Payment
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Error and Success Messages */}
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Debt ({displayCurrency})</CardTitle>
            <CreditCard className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600"><AnimatedCurrencyValue value={totalDebt.total} currency={displayCurrency} resetKey={`${user?.id ?? "anonymous"}:${displayCurrency}`} /></div>
            <p className="text-xs text-muted-foreground">
              {loans.filter((loan) => loan.status === "active").length} active loans · {totalDebt.unavailableCount} without a usable rate
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Interest Paid ({displayCurrency})</CardTitle>
            <TrendingDown className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600"><AnimatedCurrencyValue value={totalInterestPaid.total} currency={displayCurrency} resetKey={`${user?.id ?? "anonymous"}:${displayCurrency}`} /></div>
            <p className="text-xs text-muted-foreground">From {payments.length} payments · {totalInterestPaid.unavailableCount} without a usable rate</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Loans</CardTitle>
            <Calendar className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {loans.filter((loan) => loan.status === "active").length}
            </div>
            <p className="text-xs text-muted-foreground">
              {loans.filter((loan) => loan.status === "paid_off").length} paid off
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Loans List */}
      <Card>
        <CardHeader>
          <CardTitle>Your Loans</CardTitle>
          <CardDescription>Overview of all your loans and their current status</CardDescription>
        </CardHeader>
        <CardContent>
          {loans.length === 0 ? (
            <div className="text-center py-8">
              <CreditCard className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-semibold">No loans found</h3>
              <p className="text-muted-foreground">Add your first loan to start tracking</p>
            </div>
          ) : (
            <div className="space-y-4">
              <WorkflowTableToolbar
                searchValue={loanSearchTerm}
                onSearchChange={(value) => setLoanSearchTerm(value)}
                searchPlaceholder="Search loan name or lender..."
                filterValue={loanStatusFilter}
                onFilterChange={setLoanStatusFilter}
                filterOptions={[{ label: "Active", value: "active" }, { label: "Paid off", value: "paid_off" }]}
                filterPlaceholder="All loan statuses"
                onClear={() => { setLoanSearchTerm(""); setLoanStatusFilter("all") }}
              />
              {filteredLoans.length === 0 ? <p className="py-5 text-center text-sm text-muted-foreground">No loans match these filters.</p> : filteredLoans.map((loan) => (
                <div key={loan.id} className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="flex items-center space-x-4">
                    <div className="flex-shrink-0">
                      <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                        <CreditCard className="h-5 w-5 text-primary" />
                      </div>
                    </div>
                    <div>
                      <h3 className="font-medium">{loan.loanName}</h3>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span>
                          {formatFinancialAmount({ amount: loan.currentBalance, currency: loan.currency, exchangeRate: loan.exchangeRate ?? historicalRates[loan.startDate]?.rate }, displayCurrency)} remaining
                        </span>
                        <Badge variant={loan.status === "active" ? "default" : "secondary"}>{formatLoanStatus(loan.status)}</Badge>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-sm font-medium">{loan.interestRate}% interest</div>
                      <div className="text-xs text-muted-foreground">
                        Principal: {formatFinancialAmount({ amount: loan.principalAmount, currency: loan.currency, exchangeRate: loan.exchangeRate ?? historicalRates[loan.startDate]?.rate }, displayCurrency)}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete ${loan.loanName}`}
                      title="Delete loan and its payment history"
                      onClick={() => setDeleteLoanTarget(loan)}
                      disabled={loading}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Payments */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Payments</CardTitle>
          <CardDescription>
            {payments.length} payments · newest first
          </CardDescription>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <div className="text-center py-8">
              <DollarSign className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-semibold">No payments recorded</h3>
              <p className="text-muted-foreground">Record your first payment to see it here</p>
            </div>
          ) : (
            <>
              <WorkflowTableToolbar
                searchValue={paymentSearchTerm}
                onSearchChange={(value) => { setPaymentSearchTerm(value); setCurrentPaymentPage(1) }}
                searchPlaceholder="Search loan, notes or payment date..."
                filterValue={paymentLoanFilter}
                onFilterChange={(value) => { setPaymentLoanFilter(value); setCurrentPaymentPage(1) }}
                filterOptions={loans.map((loan) => ({ label: loan.loanName, value: loan.id }))}
                filterPlaceholder="All loans"
                dateFrom={paymentDateFrom}
                dateTo={paymentDateTo}
                onDateFromChange={(value) => { setPaymentDateFrom(value); setCurrentPaymentPage(1) }}
                onDateToChange={(value) => { setPaymentDateTo(value); setCurrentPaymentPage(1) }}
                onClear={() => { setPaymentSearchTerm(""); setPaymentLoanFilter("all"); setPaymentDateFrom(""); setPaymentDateTo(""); setCurrentPaymentPage(1) }}
              />
              {filteredPayments.length === 0 ? <p className="py-5 text-center text-sm text-muted-foreground">No payments match these filters.</p> : <>
              <div className="ft-mobile-table-hint" aria-hidden="true">Swipe horizontally to view all payment details <span>→</span></div>
              <Table className="ft-mobile-ledger-table ft-loan-payment-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Loan</TableHead>
                  <SortableTableHead label="Date" field="date" activeField={paymentSortConfig.field} direction={paymentSortConfig.direction} onSort={togglePaymentSort} />
                  <TableHead>Principal</TableHead>
                  <TableHead>Interest</TableHead>
                  <SortableTableHead label={`Total (${displayCurrency})`} field="amount" activeField={paymentSortConfig.field} direction={paymentSortConfig.direction} onSort={togglePaymentSort} />
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiblePayments.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="font-medium">{payment.loan?.loanName || "Unknown Loan"}</TableCell>
                    <TableCell>{formatDate(payment.paymentDate)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span title={historicalRates[payment.paymentDate]
                          ? `Historical USD/INR observation: ${historicalRates[payment.paymentDate].rateDate}`
                          : undefined}>
                          {formatFinancialAmount({
                            amount: payment.principalAmount,
                            currency: payment.currency,
                            exchangeRate: payment.exchangeRate ?? historicalRates[payment.paymentDate]?.rate,
                          }, displayCurrency)}
                        </span>
                        <Badge variant="secondary" className="text-xs">
                          Reduces Balance
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span title={historicalRates[payment.paymentDate]
                          ? `Historical USD/INR observation: ${historicalRates[payment.paymentDate].rateDate}`
                          : undefined}>
                          {formatFinancialAmount({
                            amount: payment.interestAmount,
                            currency: payment.currency,
                            exchangeRate: payment.exchangeRate ?? historicalRates[payment.paymentDate]?.rate,
                          }, displayCurrency)}
                        </span>
                        {payment.interestAmount > 0 && (
                          <Badge variant="outline" className="text-xs text-orange-600 border-orange-200">
                            Interest
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">
                      {formatFinancialAmount({
                        amount: payment.amount,
                        currency: payment.currency,
                        exchangeRate: payment.exchangeRate ?? historicalRates[payment.paymentDate]?.rate,
                        inrEquivalent: payment.inrEquivalent,
                      }, displayCurrency)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" onClick={() => startEditPayment(payment)}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeletePaymentTarget(payment)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              </Table>
              </>}
            </>
          )}
          {payments.some((payment) => !isValidExchangeRate(Number(payment.exchangeRate))) && (
            <p className="mt-3 text-xs text-muted-foreground">
              Payments without a saved rate use Frankfurter&apos;s historical USD/INR observation for the payment date when available.
              Hover over converted Principal or Interest amounts to see the actual rate date used.
            </p>
          )}
          {payments.length > 0 && (
            <TablePagination
              page={safePaymentPage}
              pageSize={paymentPageSize}
              totalItems={filteredPayments.length}
              onPageChange={setCurrentPaymentPage}
              onPageSizeChange={setPaymentPageSize}
            />
          )}
        </CardContent>
      </Card>

      {/* Edit Payment Dialog */}
      <Dialog open={!!editingPayment} onOpenChange={(open) => { if (!open) setEditingPayment(null); setFormError("") }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Payment</DialogTitle>
            <DialogDescription>Update payment details</DialogDescription>
          </DialogHeader>

          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              <strong>Principal</strong> reduces your loan balance. <strong>Interest</strong> is tracked separately.
            </AlertDescription>
          </Alert>

          <form onSubmit={handleEditPayment} className="space-y-4">
            {formError && <Alert variant="destructive" role="alert"><AlertCircle className="h-4 w-4" /><AlertDescription>{formError}</AlertDescription></Alert>}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit_principal_amount">
                  Principal Amount
                  <Badge variant="secondary" className="ml-2 text-xs">
                    Reduces Balance
                  </Badge>
                </Label>
                <Input
                  id="edit_principal_amount"
                  type="number"
                  step="0.01"
                  value={paymentForm.principal_amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, principal_amount: e.target.value })}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit_interest_amount">
                  Interest Amount
                  <Badge variant="outline" className="ml-2 text-xs text-orange-600 border-orange-200">
                    Interest Only
                  </Badge>
                </Label>
                <Input
                  id="edit_interest_amount"
                  type="number"
                  step="0.01"
                  value={paymentForm.interest_amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, interest_amount: e.target.value })}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit_total_amount">Total Payment Amount</Label>
              <Input
                id="edit_total_amount"
                type="number"
                step="0.01"
                value={paymentForm.total_amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, total_amount: e.target.value })}
                placeholder="0.00"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit_payment_date">Payment Date</Label>
              <Input
                id="edit_payment_date"
                type="date"
                value={paymentForm.payment_date}
                onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit_notes">Notes (Optional)</Label>
              <Input
                id="edit_notes"
                value={paymentForm.notes}
                onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                placeholder="Payment notes..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingPayment(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={loading}>
                Update Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDeleteDialog
        open={Boolean(deleteLoanTarget)}
        onOpenChange={(open) => { if (!open) setDeleteLoanTarget(null) }}
        onConfirm={() => { void handleDeleteLoan() }}
        title="Delete this loan and its history?"
        description={deleteLoanTarget ? `Permanently delete “${deleteLoanTarget.loanName}” and all recorded payments against it? This cannot be undone.` : "This action cannot be undone."}
      />
      <ConfirmDeleteDialog
        open={Boolean(deletePaymentTarget)}
        onOpenChange={(open) => { if (!open) setDeletePaymentTarget(null) }}
        onConfirm={() => { void handleDeletePayment() }}
        title="Delete this loan payment?"
        description={deletePaymentTarget ? `Delete the ${formatDate(deletePaymentTarget.paymentDate)} payment of ${formatFinancialAmount({ amount: deletePaymentTarget.amount, currency: deletePaymentTarget.currency, exchangeRate: deletePaymentTarget.exchangeRate }, displayCurrency)}? The loan balance will be recalculated.` : "This action cannot be undone."}
      />
    </div>
  )
}
