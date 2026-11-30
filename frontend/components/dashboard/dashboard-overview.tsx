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

import { formatCurrency, convertFinancialAmount, roundCurrencyAmount, formatFinancialAmount } from "@/lib/utils";
import { useDisplayCurrency } from "@/components/dashboard/currency-display-provider";
import { CapitalFlowScene } from "@/components/dashboard/capital-flow-scene";

// -----------------------------------------------------------------------------
// 1. Dashboard data structure
// -----------------------------------------------------------------------------

interface DashboardData {
  activeLoans: number;
  recentActivity: DashboardActivity[];
  monthlyIncomeByCurrency: Record<string, number>;
  monthlyExpensesByCurrency: Record<string, number>;
  monthlyTransfersByCurrency: Record<string, number>;
  loanBalancesByCurrency: Record<string, number>;
}

// -----------------------------------------------------------------------------
// 2. Dashboard component
// -----------------------------------------------------------------------------

type DashboardIncomeRow = {
  id: string; source: string; category: string | null; amount: number; currency: string;
  exchangeRate: number | null; inrEquivalent: number | null; date: string;
}
type DashboardLoanRow = { currentBalance: number; currency: string; exchangeRate: number | null; status: string }
type DashboardTransferRow = {
  id: string; recipientName: string; amountSent: number; currencySent: string;
  usdToInrRate: number | null; inrEquivalent: number | null; transferDate: string; status: string | null;
}
type DashboardExpenseRow = {
  id: string; expenseName: string; category: string | null; amount: number; currency: string;
  exchangeRate: number | null; inrEquivalent: number | null; expenseDate: string;
}
interface DashboardActivity {
  id: string; title: string; detail: string; date: string; amount: number; currency: string;
  kind: "income" | "expense" | "transfer";
  exchangeRate?: number | null;
  inrEquivalent?: number | null;
}

export default function DashboardOverview() {
  const router = useRouter();

  /**
   * Read the authenticated user from our Spring Boot AuthProvider.
   *
   * We no longer ask Supabase to identify the logged-in user.
   */
  const { user, accessToken, isLoading: authLoading } = useAuth();
  const { displayCurrency } = useDisplayCurrency();

  // Dashboard financial data.
  const [data, setData] = useState<DashboardData>({
    activeLoans: 0,
    recentActivity: [],
    monthlyIncomeByCurrency: {},
    monthlyExpensesByCurrency: {},
    monthlyTransfersByCurrency: {},
    loanBalancesByCurrency: {},
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  /**
   * Use IntersectionObserver for scroll reveals instead of relying exclusively
   * on CSS view-timeline support, which is still inconsistent across browsers.
   * Native scrolling remains untouched and reduced-motion users see no reveal.
   */
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sections = document.querySelectorAll<HTMLElement>(".ft-overview .ft-scroll-scene");
    if (reducedMotion) {
      sections.forEach((section) => section.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -7% 0px" });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [loading, authLoading]);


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
      const monthlyIncomeRecords = incomeData.filter((item) => item.date >= firstDay && item.date <= lastDay);
      const monthlyTransferRecords = transfersData.filter(
        (item) => item.status?.toLowerCase() === "completed" && item.transferDate >= firstDay && item.transferDate <= lastDay
      );
      const allExpensesData = expensePage;
      const expensesData = allExpensesData.filter(
        (expense) => expense.expenseDate >= firstDay && expense.expenseDate <= lastDay
      );

      // Convert source records independently using the rate stored on each row.
      // A missing historical rate is not replaced with today's market rate.
      const sumInDisplayCurrencies = <T,>(
        records: T[],
        toRecord: (record: T) => { amount: number; currency: string; exchangeRate?: number | null; inrEquivalent?: number | null },
      ) => (["USD", "INR"] as const).reduce<Record<string, number>>((totals, targetCurrency) => {
        totals[targetCurrency] = roundCurrencyAmount(records.reduce((sum, record) => {
          const converted = convertFinancialAmount(toRecord(record), targetCurrency)
          return converted == null ? sum : sum + converted
        }, 0))
        return totals
      }, {})
      const monthlyIncomeByCurrency = sumInDisplayCurrencies(monthlyIncomeRecords, (item) => ({
        amount: Number(item.amount), currency: item.currency, exchangeRate: item.exchangeRate, inrEquivalent: item.inrEquivalent,
      }))
      const monthlyExpensesByCurrency = sumInDisplayCurrencies(expensesData, (item) => ({
        amount: Number(item.amount), currency: item.currency || "INR", exchangeRate: item.exchangeRate, inrEquivalent: item.inrEquivalent,
      }))
      const monthlyTransfersByCurrency = sumInDisplayCurrencies(monthlyTransferRecords, (item) => ({
        amount: Number(item.amountSent), currency: item.currencySent || "USD", exchangeRate: item.usdToInrRate, inrEquivalent: item.inrEquivalent,
      }))
      const activeLoanRecords = loansData.filter((loan) => loan.status === "active")
      const loanBalancesByCurrency = sumInDisplayCurrencies(activeLoanRecords, (loan) => ({
        amount: Number(loan.currentBalance), currency: loan.currency || "INR", exchangeRate: loan.exchangeRate,
      }))
      const activeLoans = activeLoanRecords.length;

      setData({
        activeLoans,
        recentActivity: [
          ...incomeData.map((item) => ({
            id: `income-${item.id}`,
            title: item.source || "Income",
            detail: item.category || "Income received",
            date: item.date,
            amount: Number(item.amount),
            currency: item.currency || "USD",
            exchangeRate: item.exchangeRate,
            inrEquivalent: item.inrEquivalent,
            kind: "income" as const,
          })),
          ...allExpensesData.map((item) => ({
            id: `expense-${item.id}`,
            title: item.expenseName || "Expense",
            detail: item.category || "Expense recorded",
            date: item.expenseDate,
            amount: Number(item.amount),
            currency: item.currency || "INR",
            exchangeRate: item.exchangeRate,
            inrEquivalent: item.inrEquivalent,
            kind: "expense" as const,
          })),
          ...transfersData.map((item) => ({
            id: `transfer-${item.id}`,
            title: item.recipientName || "Transfer",
            detail: `International transfer · ${item.status || "status unknown"}`,
            date: item.transferDate,
            amount: Number(item.amountSent),
            currency: item.currencySent || "USD",
            exchangeRate: item.usdToInrRate,
            inrEquivalent: item.inrEquivalent,
            kind: "transfer" as const,
          })),
        ].sort((left, right) => right.date.localeCompare(left.date)).slice(0, 6),
        monthlyIncomeByCurrency,
        monthlyExpensesByCurrency,
        monthlyTransfersByCurrency,
        loanBalancesByCurrency,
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

  const monthlyIncome = data.monthlyIncomeByCurrency[displayCurrency] ?? 0;
  const monthlyExpenses = data.monthlyExpensesByCurrency[displayCurrency] ?? 0;
  const monthlyTransfers = data.monthlyTransfersByCurrency[displayCurrency] ?? 0;
  const currentDebt = data.loanBalancesByCurrency[displayCurrency] ?? 0;

  return (
    <div className="ft-overview space-y-9">
      {error && (
        <Alert variant="destructive" className="ft-overview-alert">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <section className="ft-overview-hero ft-scroll-scene">
        <div className="ft-overview-copy">
          <div className="ft-overview-eyebrow"><span /> YOUR FINANCIAL PICTURE <i /> LIVE ACCOUNT DATA</div>
          <h1>Your money,<br /><em>in motion.</em></h1>
          <p className="ft-overview-intro">
            Track this month’s income, everyday spending and completed transfers alongside your current loan obligations.
          </p>
          <div className="ft-overview-lead-metric">
            <span>Income this month</span>
            <strong>{formatCurrency(monthlyIncome, displayCurrency)}</strong>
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
          <CapitalFlowScene income={monthlyIncome} expenses={monthlyExpenses} transfers={monthlyTransfers} debt={currentDebt} currency={displayCurrency} />
          <div className="ft-art-footnote">MONTHLY FLOWS + CURRENT DEBT BALANCE · {displayCurrency}</div>
        </div>
      </section>

      <section className="ft-overview-section ft-scroll-scene">
        <div className="ft-section-heading">
          <div><span className="ft-section-index">01 / AT A GLANCE</span><h2>Your financial snapshot</h2></div>
          <div className="ft-overview-currency-control"><span>DISPLAY CURRENCY</span><strong>{displayCurrency}</strong></div>
        </div>
        <div className="ft-snapshot-grid">
          <Card className="ft-snapshot-card ft-snapshot-income" role="link" tabIndex={0} aria-label="Open income records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/income"); } }} onClick={() => handleNavigation("/dashboard/income")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Income this month</CardTitle><DollarSign className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatCurrency(monthlyIncome, displayCurrency)}</strong><span>Recorded income</span></CardContent>
          </Card>
          <Card className="ft-snapshot-card" role="link" tabIndex={0} aria-label="Open expense records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/expenses"); } }} onClick={() => handleNavigation("/dashboard/expenses")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Expenses this month</CardTitle><ShoppingCart className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatCurrency(monthlyExpenses, displayCurrency)}</strong><span>Recorded everyday spending</span></CardContent>
          </Card>
          <Card className="ft-snapshot-card" role="link" tabIndex={0} aria-label="Open transfer records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/transfers"); } }} onClick={() => handleNavigation("/dashboard/transfers")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Completed transfers this month</CardTitle><Send className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatCurrency(monthlyTransfers, displayCurrency)}</strong><span>Amount sent during this month</span></CardContent>
          </Card>
          <Card className="ft-snapshot-card" role="link" tabIndex={0} aria-label="Open loan records" onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleNavigation("/dashboard/loans"); } }} onClick={() => handleNavigation("/dashboard/loans")}>
            <CardHeader className="ft-snapshot-header"><CardTitle className="ft-snapshot-title">Outstanding debt</CardTitle><CreditCard className="ft-snapshot-icon" /></CardHeader>
            <CardContent className="ft-snapshot-content"><strong>{formatCurrency(currentDebt, displayCurrency)}</strong><span>{data.activeLoans} active loans · current balance</span></CardContent>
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
              <strong className={`ft-activity-amount is-${item.kind}`}>{item.kind === "income" ? "+" : "−"}{formatFinancialAmount(item, displayCurrency)}</strong>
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