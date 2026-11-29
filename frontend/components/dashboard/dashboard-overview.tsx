"use client";

/**
 * Dashboard Overview
 *
 * Displays the user's financial summary and quick navigation actions.
 *
 * Authentication:
 *   - Managed by the global Spring Boot AuthProvider.
 *   - The authenticated user ID comes from useAuth().
 *
 * Financial data is loaded through owner-scoped Spring Boot APIs. The browser
 * never supplies a user ID; Spring derives ownership from the validated token.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { API, apiGetAllPages } from "@/lib/api";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

import {
  DollarSign,
  TrendingUp,
  CreditCard,
  Plus,
  FileText,
  BarChart3,
  AlertCircle,
  Send,
  Calendar,
  History,
  ShoppingCart,
  ArrowUpRight,
} from "lucide-react";

import { toUSD, formatUSDDisplay, formatCurrency } from "@/lib/utils";
import { CapitalFlowScene } from "@/components/dashboard/capital-flow-scene";

// -----------------------------------------------------------------------------
// 1. Dashboard data structure
// -----------------------------------------------------------------------------

interface DashboardData {
  totalLoans: number;
  totalExpenses: number;
  activeLoans: number;
  recentActivity: DashboardActivity[];
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyTransfers: number;
}

// -----------------------------------------------------------------------------
// 2. Dashboard component
// -----------------------------------------------------------------------------

type DashboardIncomeRow = {
  id: string; source: string; category: string | null; amount: number; currency: string;
  inrEquivalent: number | null; date: string;
}
type DashboardLoanRow = { currentBalance: number; currency: string; status: string }
type DashboardTransferRow = {
  id: string; recipientName: string; amountSent: number; currencySent: string;
  inrEquivalent: number | null; transferDate: string; status: string | null;
}
type DashboardExpenseRow = {
  id: string; expenseName: string; category: string | null; amount: number; currency: string;
  inrEquivalent: number | null; expenseDate: string;
}
interface DashboardActivity {
  id: string; title: string; detail: string; date: string; amount: number; currency: string;
  kind: "income" | "expense" | "transfer";
}

export default function DashboardOverview() {
  const router = useRouter();

  /**
   * Read the authenticated user from our Spring Boot AuthProvider.
   *
   * We no longer ask Supabase to identify the logged-in user.
   */
  const { user, accessToken, isLoading: authLoading } = useAuth();

  // Dashboard financial data.
  const [data, setData] = useState<DashboardData>({
    totalLoans: 0,
    totalExpenses: 0,
    activeLoans: 0,
    recentActivity: [],
    monthlyIncome: 0,
    monthlyExpenses: 0,
    monthlyTransfers: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ---------------------------------------------------------------------------
  // 3. Load dashboard data after authentication is restored
  // ---------------------------------------------------------------------------

  useEffect(() => {
    /**
     * Do not fetch financial data while authentication is being restored.
     *
     * Otherwise, the component might try to fetch data before the
     * AuthProvider has identified the logged-in user.
     */
    if (authLoading) {
      return;
    }

    /**
     * No authenticated user means there is no user ID to query.
     */
    if (!user) {
      setError("Please log in to view dashboard.");
      setLoading(false);
      return;
    }

    // Load financial data for the authenticated backend user.
    if (!accessToken) {
      setError("Your session has expired. Please sign in again.");
      setLoading(false);
      return;
    }
    void fetchDashboardData(accessToken);
  }, [authLoading, user, accessToken]);

  // ---------------------------------------------------------------------------
  // 4. Fetch financial data
  // ---------------------------------------------------------------------------

  /**
   * Fetches every page from each owner-scoped resource using the shared bounded
   * pagination helper. The backend enforces ownership from the bearer token;
   * no user ID is sent by this client.
   */
  const fetchDashboardData = async (token: string) => {
    try {
      setLoading(true);
      setError("");

      const [incomePage, loanPage, transferPage, expensePage] = await Promise.all([
        apiGetAllPages<DashboardIncomeRow>(`${API.income}?sort=date,desc`, token),
        apiGetAllPages<DashboardLoanRow>(`${API.loans}?sort=createdAt,desc`, token),
        apiGetAllPages<DashboardTransferRow>(`${API.transfers}?sort=transferDate,desc`, token),
        apiGetAllPages<DashboardExpenseRow>(`${API.monthlyExpenses}?sort=expenseDate,desc`, token),
      ]);

      const incomeData = incomePage;
      const loansData = loanPage;
      const transfersData = transferPage;
      const currentDate = new Date();
      // Build local calendar dates explicitly. Converting local midnight to ISO
      // first can shift the date for users in negative UTC offsets.
      const asLocalDate = (date: Date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
      };
      const firstDay = asLocalDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1));
      const lastDay = asLocalDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0));
      const allExpensesData = expensePage;
      const expensesData = allExpensesData.filter(
        (expense) => expense.expenseDate >= firstDay && expense.expenseDate <= lastDay
      );

      const totalLoans = loansData.reduce((sum, item) => {
        const amountInINR = item.currency === "USD" ? item.currentBalance * 83.25 : item.currentBalance;
        return sum + amountInINR;
      }, 0);
      const totalExpenses = expensesData.reduce((sum, item) => sum + Number(item.inrEquivalent ?? (item.currency === "INR" ? item.amount : 0)), 0);

      // The 3D flow visualization compares the same calendar-month window for
      // income, expenses, and transfers. Outstanding debt remains a balance.
      const monthlyIncome = incomeData
        .filter((item) => item.date >= firstDay && item.date <= lastDay)
        .reduce((sum, item) => sum + Number(item.inrEquivalent ?? (item.currency === "INR" ? item.amount : 0)), 0);
      const monthlyTransfers = transfersData
        .filter((item) => item.status === "completed" && item.transferDate >= firstDay && item.transferDate <= lastDay)
        .reduce((sum, item) => sum + Number(item.inrEquivalent ?? (item.currencySent === "INR" ? item.amountSent : 0)), 0);
      const activeLoans = loansData.filter((loan) => loan.status === "active").length;

      setData({
        totalLoans,
        totalExpenses,
        activeLoans,
        recentActivity: [
          ...incomeData.map((item) => ({
            id: `income-${item.id}`,
            title: item.source || "Income",
            detail: item.category || "Income received",
            date: item.date,
            amount: Number(item.amount),
            currency: item.currency || "USD",
            kind: "income" as const,
          })),
          ...allExpensesData.map((item) => ({
            id: `expense-${item.id}`,
            title: item.expenseName || "Expense",
            detail: item.category || "Expense recorded",
            date: item.expenseDate,
            amount: Number(item.amount),
            currency: item.currency || "INR",
            kind: "expense" as const,
          })),
          ...transfersData.map((item) => ({
            id: `transfer-${item.id}`,
            title: item.recipientName || "Transfer",
            detail: `International transfer · ${item.status || "status unknown"}`,
            date: item.transferDate,
            amount: Number(item.amountSent),
            currency: item.currencySent || "USD",
            kind: "transfer" as const,
          })),
        ].sort((left, right) => right.date.localeCompare(left.date)).slice(0, 6),
        monthlyIncome,
        monthlyExpenses: totalExpenses,
        monthlyTransfers,
      });
    } catch (error: unknown) {
      console.error("Error fetching dashboard data:", error);
      setError(error instanceof Error ? error.message : "Failed to fetch dashboard data.");
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // 6. Dashboard navigation
  // ---------------------------------------------------------------------------

  const handleNavigation = (path: string) => {
    router.push(path);
  };

  // ---------------------------------------------------------------------------
  // 7. Loading state
  // ---------------------------------------------------------------------------

  if (authLoading || loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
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
    );
  }

  // ---------------------------------------------------------------------------
  // 8. Dashboard UI
  // -----------------------------------------------------------------------------

  const debtUSD = toUSD(data.totalLoans, "INR");
  const expensesUSD = toUSD(data.totalExpenses, "INR");

  return (
    <div className="ft-overview space-y-9">
      {error && (
        <Alert variant="destructive" className="ft-overview-alert">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <section className="ft-overview-hero">
        <div className="ft-overview-copy">
          <div className="ft-overview-eyebrow"><span /> YOUR FINANCIAL PICTURE <i /> LIVE ACCOUNT DATA</div>
          <h1>Your money,<br /><em>in motion.</em></h1>
          <p className="ft-overview-intro">
            Track this month’s income, everyday spending and completed transfers alongside your current loan obligations.
          </p>
          <div className="ft-overview-lead-metric">
            <span>Income this month</span>
            <strong>{formatUSDDisplay(toUSD(data.monthlyIncome, "INR"))}</strong>
            <small>Recorded from the 1st through today</small>
          </div>
          <div className="ft-overview-actions">
            <Button className="ft-primary-action" onClick={() => handleNavigation("/dashboard/income")}>
              <Plus className="mr-2 h-4 w-4" /> Add income
            </Button>
            <Button variant="outline" className="ft-secondary-action" onClick={() => handleNavigation("/dashboard/analytics")}>
              Explore insights <ArrowUpRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="ft-overview-art">
          <div className="ft-art-caption">
            <span>CAPITAL FLOW</span>
            <span>MONTHLY FLOWS + CURRENT BALANCE</span>
          </div>
          <CapitalFlowScene income={toUSD(data.monthlyIncome, "INR")} expenses={expensesUSD} transfers={toUSD(data.monthlyTransfers, "INR")} debt={debtUSD} />
          <div className="ft-art-footnote">MONTHLY FLOWS + CURRENT DEBT BALANCE · USD</div>
        </div>
      </section>

      <section className="ft-overview-section ft-scroll-scene">
        <div className="ft-section-heading">
          <div><span className="ft-section-index">01 / AT A GLANCE</span><h2>Your financial snapshot</h2></div>
          <span className="ft-section-note">Select a measure to open its records</span>
        </div>
        <div className="ft-snapshot-grid">
          <Card className="ft-snapshot-card ft-snapshot-income" role="link" tabIndex={0} aria-label="Open income records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/income"); } }} onClick={() => handleNavigation("/dashboard/income")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Income this month</CardTitle><DollarSign className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatUSDDisplay(toUSD(data.monthlyIncome, "INR"))}</strong><span>Recorded income</span></CardContent>
          </Card>
          <Card className="ft-snapshot-card" role="link" tabIndex={0} aria-label="Open expense records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/expenses"); } }} onClick={() => handleNavigation("/dashboard/expenses")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Expenses this month</CardTitle><ShoppingCart className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatUSDDisplay(toUSD(data.monthlyExpenses, "INR"))}</strong><span>Recorded everyday spending</span></CardContent>
          </Card>
          <Card className="ft-snapshot-card" role="link" tabIndex={0} aria-label="Open transfer records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/transfers"); } }} onClick={() => handleNavigation("/dashboard/transfers")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Completed transfers this month</CardTitle><Send className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatUSDDisplay(toUSD(data.monthlyTransfers, "INR"))}</strong><span>Amount sent during this month</span></CardContent>
          </Card>
          <Card className="ft-snapshot-card" role="link" tabIndex={0} aria-label="Open loan records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/loans"); } }} onClick={() => handleNavigation("/dashboard/loans")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Outstanding debt</CardTitle><CreditCard className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatUSDDisplay(debtUSD)}</strong><span>{data.activeLoans} active loans · current balance</span></CardContent>
          </Card>
        </div>
      </section>

      <section className="ft-overview-section ft-overview-activity ft-scroll-scene">
        <div className="ft-section-heading">
          <div><span className="ft-section-index">02 / RECENT RECORDS</span><h2>Recent income, spending & transfers</h2></div>
          <button type="button" className="ft-section-link" onClick={() => handleNavigation("/dashboard/history")}>View full history <ArrowUpRight className="h-3.5 w-3.5" /></button>
        </div>
        <div className="ft-activity-list">
          {data.recentActivity.length === 0 ? (
            <div className="ft-activity-empty"><History className="h-5 w-5" /><span>Your recent financial records will appear here.</span></div>
          ) : data.recentActivity.map((item) => (
            <div className="ft-activity-row" key={item.id}>
              <span className={`ft-activity-icon is-${item.kind}`}>
                {item.kind === "income" ? <TrendingUp /> : item.kind === "expense" ? <ShoppingCart /> : <Send />}
              </span>
              <span className="ft-activity-copy"><strong>{item.title}</strong><small>{item.detail} · {new Date(`${item.date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small></span>
              <strong className={`ft-activity-amount is-${item.kind}`}>{item.kind === "income" ? "+" : "−"}{formatCurrency(item.amount, item.currency)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="ft-overview-section ft-scroll-scene">
        <div className="ft-section-heading">
          <div><span className="ft-section-index">03 / YOUR WORKSPACE</span><h2>Make your next move</h2></div>
          <span className="ft-section-note">Your most-used tools, one step away</span>
        </div>
        <div className="ft-action-grid">
          {[
            { title: "Add income", detail: "Record a new source of income", icon: DollarSign, path: "/dashboard/income" },
            { title: "Manage loans", detail: "Review balances and repayments", icon: CreditCard, path: "/dashboard/loans" },
            { title: "Send money", detail: "Manage international transfers", icon: Send, path: "/dashboard/transfers" },
            { title: "Track expenses", detail: "Keep monthly spending in view", icon: ShoppingCart, path: "/dashboard/expenses" },
            { title: "View activity", detail: "Review your financial history", icon: History, path: "/dashboard/history" },
            { title: "Analytics", detail: "Understand your financial patterns", icon: BarChart3, path: "/dashboard/analytics" },
            { title: "Reports", detail: "Build a focused financial report", icon: FileText, path: "/dashboard/reports" },
            { title: "Scheduled payments", detail: "Keep upcoming payments visible", icon: Calendar, path: "/dashboard/payments" },
          ].map((action, index) => (
            <button type="button" className="ft-action-link" key={action.title} onClick={() => handleNavigation(action.path)}>
              <span className="ft-action-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="ft-action-icon"><action.icon /></span>
              <span className="ft-action-copy"><strong>{action.title}</strong><small>{action.detail}</small></span>
              <span className="ft-action-arrow">↗</span>
            </button>
          ))}
        </div>
      </section>

      <section className="ft-overview-bottom ft-scroll-scene">
        <div className="ft-bottom-statement">
          <span className="ft-section-index">04 / THE BIGGER PICTURE</span>
          <h2>Know what moved.<br /><em>Choose what comes next.</em></h2>
          <p>Use your records and trends to make the next financial decision with more context.</p>
        </div>
        <div className="ft-bottom-links">
          <button type="button" onClick={() => handleNavigation("/dashboard/analytics")}>
            <span><BarChart3 /></span><strong>Explore analytics</strong><small>Patterns, categories and trends</small><b>↗</b>
          </button>
          <button type="button" onClick={() => handleNavigation("/dashboard/reports")}>
            <span><FileText /></span><strong>Review reports</strong><small>Bring your records together</small><b>↗</b>
          </button>
        </div>
      </section>
    </div>
  );
}