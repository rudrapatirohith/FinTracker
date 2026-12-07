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
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Plus,
  Edit,
  Trash2,
  Send,
  Globe,
  TrendingUp,
  RefreshCw,
  AlertCircle,
  DollarSign,
  IndianRupee,
  Info,
} from "lucide-react"
import { formatUSD, formatINR, calculateINREquivalent, getCurrentExchangeRate, isValidExchangeRate, aggregateFinancialAmounts, formatCurrencyAmount, formatFinancialAmount, formatDate, getTodayDateString, convertFinancialAmount } from "@/lib/utils"
import { AnimatedCurrencyValue } from "@/components/dashboard/animated-currency-value"
import { SortableTableHead } from "@/components/dashboard/sortable-table-head"
import { sortTableRows, type TableSortDirection } from "@/lib/table-sorting"
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider"
import { TablePagination } from "@/components/dashboard/table-pagination"
import { WorkflowTableToolbar } from "@/components/dashboard/workflow-table-toolbar"
import { ConfirmDeleteDialog } from "@/components/dashboard/confirm-delete-dialog"

interface Transfer {
  id: string
  recipientName: string
  recipientCountry: string
  amountSent: number
  currencySent: string
  amountReceived: number
  currencyReceived: string
  exchangeRate: number
  transferFee: number
  transferMethod: string | null
  purpose: string | null
  status: string
  transferDate: string
  completionDate: string | null
  referenceNumber: string | null
  usdToInrRate: number | null
  inrEquivalent: number | null
}

// Countries with focus on India
const countries = [
  { code: "IN", name: "India", currency: "INR", flag: "🇮🇳" },
  { code: "IT", name: "Italy", currency: "EUR", flag: "🇮🇹" },
  { code: "CA", name: "Canada", currency: "CAD", flag: "🇨🇦" },
  { code: "GB", name: "United Kingdom", currency: "GBP", flag: "🇬🇧" },
  { code: "AU", name: "Australia", currency: "AUD", flag: "🇦🇺" },
]

const transferMethods = [
  "Wire Transfer",
  "Remittance Service (Wise, Remitly)",
  "Digital Wallet (PayPal, Skrill)",
  "Bank Transfer",
  "Money Order",
  "Cryptocurrency",
  "Other",
]

const transferPurposes = [
  "Family Support",
  "Education Fees",
  "Medical Expenses",
  "Property Investment",
  "Business Investment",
  "Personal Savings",
  "Gift",
  "Other",
]

export default function InternationalTransfers() {
  const { user, accessToken } = useAuth()
  const { displayCurrency } = useDisplayCurrency()
  const [transfers, setTransfers] = useState<Transfer[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<Transfer | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortConfig, setSortConfig] = useState<{ field: "date" | "amount"; direction: TableSortDirection }>({ field: "date", direction: "desc" })
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingTransfer, setEditingTransfer] = useState<Transfer | null>(null)
  const [currentExchangeRate, setCurrentExchangeRate] = useState<number>(0)
  const [fetchingRate, setFetchingRate] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  const [formData, setFormData] = useState({
    recipientName: "",
    recipientCountry: "India",
    amountSent: "",
    currencySent: "USD",
    amountReceived: "",
    currencyReceived: "INR",
    exchangeRate: "",
    transferFee: "",
    transferMethod: "",
    purpose: "",
    status: "pending",
    transferDate: getTodayDateString(),
    referenceNumber: "",
    usdToInrRate: "",
  })

  const fetchCurrentExchangeRate = useCallback(async () => {
    setFetchingRate(true)
    try {
      const rate = await getCurrentExchangeRate()
      setCurrentExchangeRate(rate)
      setFormData((prev) => ({
        ...prev,
        exchangeRate: rate.toString(),
        usdToInrRate: rate.toString(),
      }))
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load a current USD/INR reference rate. Enter one manually.")
    } finally {
      setFetchingRate(false)
    }
  }, [])

  const fetchTransfers = useCallback(async () => {
    if (!accessToken) {
      setError("Please sign in to view transfers.")
      setLoading(false)
      return
    }
    try {
      setError("")
      const page = await apiGetAllPages<Transfer>(`${API.transfers}?sort=transferDate,desc`, accessToken)
      setTransfers(page)
    } catch (error) {
      console.error("Error fetching transfers:", error)
      setError(error instanceof Error ? error.message : "Failed to fetch transfers")
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void fetchTransfers()
    void fetchCurrentExchangeRate()
  }, [fetchTransfers, fetchCurrentExchangeRate])

  const calculateReceived = (sent: string, rate: string) => {
    const sentAmount = Number.parseFloat(sent)
    const exchangeRate = Number.parseFloat(rate)
    if (sentAmount && exchangeRate) {
      return (sentAmount * exchangeRate).toFixed(2)
    }
    return ""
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
      const exchangeRate = Number.parseFloat(formData.exchangeRate)
      if (!isValidExchangeRate(exchangeRate)) {
        setError("Please enter a valid exchange rate")
        return
      }
      const usdToInrRate = Number.parseFloat(formData.usdToInrRate)
      if (!isValidExchangeRate(usdToInrRate)) {
        setError("Please enter a valid USD/INR reference rate")
        return
      }
      const sentAmount = Number.parseFloat(formData.amountSent)
      const receivedAmount = Number.parseFloat(formData.amountReceived)
      const inrEquivalent = formData.currencySent === "USD"
        ? calculateINREquivalent(sentAmount, usdToInrRate)
        : formData.currencySent === "INR"
          ? sentAmount
          : formData.currencyReceived === "INR"
            ? calculateINREquivalent(sentAmount, exchangeRate)
            : formData.currencyReceived === "USD"
              ? calculateINREquivalent(receivedAmount, usdToInrRate)
              : null
      if (inrEquivalent != null && (!Number.isFinite(inrEquivalent) || inrEquivalent < 0 || inrEquivalent > 9_999_999_999_999.99)) {
        setError("The INR equivalent exceeds the supported amount. Please reduce the transfer amount.")
        return
      }
      const transferData = {
        recipientName: formData.recipientName,
        recipientCountry: formData.recipientCountry,
        amountSent: Number.parseFloat(formData.amountSent),
        currencySent: formData.currencySent,
        amountReceived: Number.parseFloat(formData.amountReceived),
        currencyReceived: formData.currencyReceived,
        exchangeRate,
        transferFee: Number.parseFloat(formData.transferFee) || 0,
        transferMethod: formData.transferMethod || null,
        purpose: formData.purpose || null,
        status: formData.status,
        transferDate: formData.transferDate,
        completionDate: null,
        referenceNumber: formData.referenceNumber || null,
        usdToInrRate,
        inrEquivalent,
      }
      if (editingTransfer) {
        await apiRequest<Transfer>(`${API.transfers}/${editingTransfer.id}`, accessToken, {
          method: "PUT", body: JSON.stringify(transferData),
        })
      } else {
        await apiRequest<Transfer>(API.transfers, accessToken, {
          method: "POST", body: JSON.stringify(transferData),
        })
      }
      setSuccess(editingTransfer ? "Transfer updated successfully!" : "Transfer added successfully!")
      await fetchTransfers()
      setDialogOpen(false)
      resetForm()
      setTimeout(() => setSuccess(""), 3000)
    } catch (error) {
      console.error("Error saving transfer:", error)
      setError(error instanceof Error ? error.message : "Failed to save transfer")
    }
  }

  const handleEdit = (transfer: Transfer) => {
    setEditingTransfer(transfer)
    setFormData({
      recipientName: transfer.recipientName,
      recipientCountry: transfer.recipientCountry,
      amountSent: transfer.amountSent.toString(),
      currencySent: transfer.currencySent,
      amountReceived: transfer.amountReceived.toString(),
      currencyReceived: transfer.currencyReceived,
      exchangeRate: transfer.exchangeRate.toString(),
      transferFee: transfer.transferFee.toString(),
      transferMethod: transfer.transferMethod || "",
      purpose: transfer.purpose || "",
      status: transfer.status,
      transferDate: transfer.transferDate,
      referenceNumber: transfer.referenceNumber || "",
      usdToInrRate: transfer.usdToInrRate?.toString() || "",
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
      await apiRequest<void>(`${API.transfers}/${target.id}`, accessToken, { method: "DELETE" })
      setDeleteTarget(null)
      setSuccess("Transfer deleted successfully!")
      await fetchTransfers()
      setTimeout(() => setSuccess(""), 3000)
    } catch (error) {
      console.error("Error deleting transfer:", error)
      setError(error instanceof Error ? error.message : "Failed to delete transfer")
    }
  }

  const resetForm = () => {
    setFormData({
      recipientName: "",
      recipientCountry: "India",
      amountSent: "",
      currencySent: "USD",
      amountReceived: "",
      currencyReceived: "INR",
      exchangeRate: currentExchangeRate.toString(),
      transferFee: "",
      transferMethod: "",
      purpose: "",
      status: "pending",
      transferDate: getTodayDateString(),
      referenceNumber: "",
      usdToInrRate: currentExchangeRate.toString(),
    })
    setEditingTransfer(null)
    setError("")
  }

  // Each transfer uses its own saved USD/INR rate; cross-currency pairs without
  // an INR anchor remain in their original currency instead of being guessed.
  const totalSent = aggregateFinancialAmounts(transfers.map((transfer) => ({
    amount: transfer.amountSent,
    currency: transfer.currencySent,
    exchangeRate: transfer.usdToInrRate,
    inrEquivalent: transfer.inrEquivalent,
  })), displayCurrency)
  const totalFees = aggregateFinancialAmounts(transfers.map((transfer) => ({
    amount: transfer.transferFee,
    currency: transfer.currencySent,
    exchangeRate: transfer.usdToInrRate,
  })), displayCurrency)
  const pendingTransfers = transfers.filter((t) => t.status === "pending").length
  const filteredTransfers = transfers.filter((transfer) => {
    const query = searchTerm.trim().toLowerCase()
    const matchesSearch = !query || [transfer.recipientName, transfer.recipientCountry, transfer.purpose || "", transfer.transferMethod || "", transfer.referenceNumber || "", String(transfer.amountSent), transfer.transferDate]
      .some((value) => value.toLowerCase().includes(query))
    const matchesStatus = statusFilter === "all" || transfer.status === statusFilter
    return matchesSearch && matchesStatus && (!dateFrom || transfer.transferDate >= dateFrom) && (!dateTo || transfer.transferDate <= dateTo)
  })
  const sortedFilteredTransfers = sortTableRows(filteredTransfers, sortConfig.direction, (transfer) => sortConfig.field === "date" ? transfer.transferDate : convertFinancialAmount({ amount: transfer.amountSent, currency: transfer.currencySent, exchangeRate: transfer.usdToInrRate, inrEquivalent: transfer.inrEquivalent }, displayCurrency))
  const pageCount = Math.max(1, Math.ceil(sortedFilteredTransfers.length / pageSize))
  const safePage = Math.min(currentPage, pageCount)
  const visibleTransfers = sortedFilteredTransfers.slice((safePage - 1) * pageSize, safePage * pageSize)
  const toggleSort = (field: "date" | "amount") => {
    setSortConfig((current) => ({ field, direction: current.field === field ? (current.direction === "asc" ? "desc" : "asc") : field === "date" ? "desc" : "asc" }))
    setCurrentPage(1)
  }
  const totalToIndia = aggregateFinancialAmounts(transfers
    .filter((t) => t.recipientCountry === "India")
    .map((transfer) => ({
      amount: transfer.amountReceived,
      currency: transfer.currencyReceived,
      exchangeRate: transfer.usdToInrRate,
      inrEquivalent: transfer.currencyReceived === "INR" ? transfer.amountReceived : null,
    })), displayCurrency)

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
    <div className="ft-page-workspace ft-transfers-page space-y-6">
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

      {/* Exchange Rate Info */}
      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription>
          <strong>Exchange Rate Policy:</strong> Enter the actual exchange rate used for each transfer to maintain
          historical accuracy. Current reference USD/INR rate: ₹{currentExchangeRate} per $1. New transfers save this rate for later display conversion.
        </AlertDescription>
      </Alert>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Sent ({displayCurrency})</CardTitle>
            <IndianRupee className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600"><AnimatedCurrencyValue value={totalSent.total} currency={displayCurrency} resetKey={`${user?.id ?? "anonymous"}:${displayCurrency}`} /></div>
            <div className="text-sm text-muted-foreground">{totalSent.unavailableCount > 0 ? `${totalSent.unavailableCount} transfer(s) lack a convertible INR/USD rate` : "Converted with each transfer’s saved rate"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Sent to India</CardTitle>
            <span className="text-lg">🇮🇳</span>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              <AnimatedCurrencyValue value={totalToIndia.total} currency={displayCurrency} resetKey={`${user?.id ?? "anonymous"}:${displayCurrency}`} />
            </div>
            <div className="text-sm text-muted-foreground">Indian Rupees received</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Transfer Fees ({displayCurrency})</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600"><AnimatedCurrencyValue value={totalFees.total} currency={displayCurrency} resetKey={`${user?.id ?? "anonymous"}:${displayCurrency}`} /></div>
            <div className="text-sm text-muted-foreground">{totalFees.unavailableCount > 0 ? `${totalFees.unavailableCount} fee(s) lack a saved rate` : "Total fees paid"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Transfers</CardTitle>
            <Globe className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">{pendingTransfers}</div>
            <div className="text-sm text-muted-foreground">Awaiting completion</div>
          </CardContent>
        </Card>
      </div>

      {/* Transfer Management */}
      <Card className="ft-ledger-card">
        <CardHeader className="ft-ledger-header">
          <div className="flex items-center justify-between gap-5">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Send className="h-5 w-5" />
                International Money Transfers
              </CardTitle>
              <CardDescription className="ft-ledger-description">
                Track international transfers with accurate exchange rates for historical transparency
              </CardDescription>
            </div>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={resetForm}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Transfer
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingTransfer ? "Edit Transfer" : "Add New Transfer"}</DialogTitle>
                  <DialogDescription>
                    {editingTransfer
                      ? "Update transfer details"
                      : "Record a new international money transfer with accurate exchange rates"}
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  {error && (
                    <Alert variant="destructive" role="alert">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>{error}</AlertDescription>
                    </Alert>
                  )}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="recipientName">Recipient Name *</Label>
                      <Input
                        id="recipientName"
                        placeholder="Enter recipient's full name"
                        value={formData.recipientName}
                        onChange={(e) => setFormData({ ...formData, recipientName: e.target.value })}
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="recipientCountry">Recipient Country *</Label>
                      <Select
                        value={formData.recipientCountry}
                        onValueChange={(value) => {
                          const country = countries.find((c) => c.name === value)
                          setFormData({
                            ...formData,
                            recipientCountry: value,
                            currencyReceived: country?.currency || "INR",
                          })
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select country" />
                        </SelectTrigger>
                        <SelectContent>
                          {countries.map((country) => (
                            <SelectItem key={country.code} value={country.name}>
                              <div className="flex items-center gap-2">
                                <span>{country.flag}</span>
                                <span>{country.name}</span>
                                <span className="text-muted-foreground">({country.currency})</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="amountSent">Amount Sent (USD) *</Label>
                      <div className="relative">
                        <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="amountSent"
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="9999999999.99"
                          placeholder="0.00"
                          className="pl-10"
                          value={formData.amountSent}
                          onChange={(e) => {
                            const newFormData = { ...formData, amountSent: e.target.value }
                            if (formData.exchangeRate) {
                              newFormData.amountReceived = calculateReceived(e.target.value, formData.exchangeRate)
                            }
                            setFormData(newFormData)
                          }}
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="exchangeRate">Exchange Rate ({formData.currencySent} to {formData.currencyReceived}) *</Label>
                      <div className="flex gap-2">
                        <Input
                          id="exchangeRate"
                          type="number"
                          step="0.000001"
                          placeholder="0.000000"
                          value={formData.exchangeRate}
                          onChange={(e) => {
                            const newFormData = { ...formData, exchangeRate: e.target.value }
                            if (formData.amountSent) {
                              newFormData.amountReceived = calculateReceived(formData.amountSent, e.target.value)
                            }
                            setFormData(newFormData)
                          }}
                          required
                        />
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
                    </div>
                  </div>

                  {true && (
                    <div className="space-y-2">
                      <Label htmlFor="usdToInrRate">USD/INR reference rate saved with this transfer *</Label>
                      <Input
                        id="usdToInrRate"
                        type="number"
                        step="0.000001"
                        min="0.000001"
                        max="199.999999"
                        placeholder="83.25"
                        value={formData.usdToInrRate}
                        onChange={(e) => setFormData({ ...formData, usdToInrRate: e.target.value })}
                        required
                      />
                      {formData.amountSent &&
                        formData.usdToInrRate &&
                        Number.parseFloat(formData.amountSent) > 0 &&
                        Number.parseFloat(formData.usdToInrRate) > 0 && (
                          <div className="text-sm text-muted-foreground bg-muted p-2 rounded">
                            <div className="flex items-center gap-1">
                              <IndianRupee className="h-3 w-3" />
                              <span>
                                INR Equivalent:{" "}
                                {formatINR(
                                  calculateINREquivalent(
                                    Number.parseFloat(formData.amountSent),
                                    Number.parseFloat(formData.usdToInrRate),
                                  ),
                                )}
                              </span>
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="amountReceived">Amount Received *</Label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground text-sm">
                          {formData.currencyReceived === "INR" ? "₹" : formData.currencyReceived}
                        </span>
                        <Input
                          id="amountReceived"
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          className="pl-10"
                          value={formData.amountReceived}
                          onChange={(e) => setFormData({ ...formData, amountReceived: e.target.value })}
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="transferFee">Transfer Fee (USD)</Label>
                      <div className="relative">
                        <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="transferFee"
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          className="pl-10"
                          value={formData.transferFee}
                          onChange={(e) => setFormData({ ...formData, transferFee: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="transferMethod">Transfer Method</Label>
                      <Select
                        value={formData.transferMethod}
                        onValueChange={(value) => setFormData({ ...formData, transferMethod: value })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select method" />
                        </SelectTrigger>
                        <SelectContent>
                          {transferMethods.map((method) => (
                            <SelectItem key={method} value={method}>
                              {method}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="purpose">Purpose</Label>
                      <Select
                        value={formData.purpose}
                        onValueChange={(value) => setFormData({ ...formData, purpose: value })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select purpose" />
                        </SelectTrigger>
                        <SelectContent>
                          {transferPurposes.map((purpose) => (
                            <SelectItem key={purpose} value={purpose}>
                              {purpose}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="transferDate">Transfer Date *</Label>
                      <Input
                        id="transferDate"
                        type="date"
                        value={formData.transferDate}
                        onChange={(e) => setFormData({ ...formData, transferDate: e.target.value })}
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="status">Status</Label>
                      <Select
                        value={formData.status}
                        onValueChange={(value) => setFormData({ ...formData, status: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pending">Pending</SelectItem>
                          <SelectItem value="completed">Completed</SelectItem>
                          <SelectItem value="failed">Failed</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="referenceNumber">Reference Number</Label>
                    <Input
                      id="referenceNumber"
                      placeholder="Transfer reference number (optional)"
                      value={formData.referenceNumber}
                      onChange={(e) => setFormData({ ...formData, referenceNumber: e.target.value })}
                    />
                  </div>

                  <div className="flex justify-end space-x-2 pt-4">
                    <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit">{editingTransfer ? "Update" : "Add"} Transfer</Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {transfers.length === 0 ? (
            <div className="text-center py-12">
              <Send className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No transfers recorded</h3>
              <p className="text-sm text-gray-500 mb-4">Start tracking your international money transfers</p>
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Add Your First Transfer
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <WorkflowTableToolbar
                searchValue={searchTerm}
                onSearchChange={(value) => { setSearchTerm(value); setCurrentPage(1) }}
                searchPlaceholder="Search recipient, country, purpose or reference..."
                filterValue={statusFilter}
                onFilterChange={(value) => { setStatusFilter(value); setCurrentPage(1) }}
                filterOptions={[{ label: "Pending", value: "pending" }, { label: "Completed", value: "completed" }, { label: "Failed", value: "failed" }]}
                filterPlaceholder="All statuses"
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={(value) => { setDateFrom(value); setCurrentPage(1) }}
                onDateToChange={(value) => { setDateTo(value); setCurrentPage(1) }}
                onClear={() => { setSearchTerm(""); setStatusFilter("all"); setDateFrom(""); setDateTo(""); setCurrentPage(1) }}
              />
              {filteredTransfers.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">No transfers match these search and filter settings.</div> : <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Recipient & Country</TableHead>
                    <SortableTableHead label="Amount Sent" field="amount" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                    <TableHead>Amount Received</TableHead>
                    <TableHead>Exchange Rate</TableHead>
                    <TableHead>INR Equivalent</TableHead>
                    <TableHead>Status</TableHead>
                    <SortableTableHead label="Date" field="date" activeField={sortConfig.field} direction={sortConfig.direction} onSort={toggleSort} />
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleTransfers.map((transfer) => {
                    const country = countries.find((c) => c.name === transfer.recipientCountry)
                    return (
                      <TableRow key={transfer.id}>
                        <TableCell>
                          <div>
                            <p className="font-medium">{transfer.recipientName}</p>
                            <div className="flex items-center gap-1 text-sm text-muted-foreground">
                              <span>{country?.flag}</span>
                              <span>{transfer.recipientCountry}</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-red-600 font-semibold">{formatFinancialAmount({ amount: transfer.amountSent, currency: transfer.currencySent, exchangeRate: transfer.usdToInrRate, inrEquivalent: transfer.inrEquivalent }, displayCurrency)}</TableCell>
                        <TableCell className="text-green-600 font-semibold">
                          {transfer.currencyReceived === "INR"
                            ? `₹${transfer.amountReceived.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                            : `${transfer.currencyReceived} ${transfer.amountReceived.toLocaleString()}`}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {transfer.exchangeRate.toFixed(transfer.currencyReceived === "INR" ? 2 : 4)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-blue-600 font-semibold">
                          {transfer.inrEquivalent != null ? formatINR(transfer.inrEquivalent) : "—"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              transfer.status === "completed"
                                ? "default"
                                : transfer.status === "pending"
                                  ? "secondary"
                                  : "destructive"
                            }
                          >
                            {transfer.status.charAt(0).toUpperCase() + transfer.status.slice(1)}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatDate(transfer.transferDate)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end space-x-2">
                            <Button variant="ghost" size="sm" onClick={() => handleEdit(transfer)}>
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(transfer)}>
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
                totalItems={filteredTransfers.length}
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
        title="Delete this international transfer?"
        description={deleteTarget ? `Delete the ${deleteTarget.currencySent} ${deleteTarget.amountSent.toLocaleString()} transfer to ${deleteTarget.recipientName} dated ${formatDate(deleteTarget.transferDate)}? This action cannot be undone.` : "This action cannot be undone."}
      />
    </div>
  )
}
