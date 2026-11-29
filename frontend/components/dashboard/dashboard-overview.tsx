"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { API, apiGetAllPages } from "@/lib/api";
import { formatUSDDisplay, toUSD } from "@/lib/utils";
import { FinancialOrbitScene } from "@/components/dashboard/financial-orbit-scene";
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, CreditCard, Plus, ReceiptText, Send, Wallet } from "lucide-react";

type IncomeRow = { inrEquivalent: number | null; date: string };
type LoanRow = { currentBalance: number; currency: string; status: string };
type TransferRow = { inrEquivalent: number | null; transferDate: string };
type ExpenseRow = { inrEquivalent: number | null; expenseDate: string };
interface OverviewData {
  incomeINR: number; monthlyIncomeINR: number; expensesINR: number; transfersINR: number; monthlyTransfersINR: number; activeLoans: number;
  debtUSD: number; debtINR: number; incomeCount: number; expenseCount: number; transferCount: number;
}
const emptyData: OverviewData = { incomeINR:0,monthlyIncomeINR:0,expensesINR:0,transfersINR:0,monthlyTransfersINR:0,activeLoans:0,debtUSD:0,debtINR:0,incomeCount:0,expenseCount:0,transferCount:0 };
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const inr = (value: number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(value);

/** All figures are sourced from authenticated Spring APIs; mixed-currency loan balances stay separated. */
export default function DashboardOverview() {
  const { accessToken, isLoading: authLoading } = useAuth();
  const [data,setData] = useState<OverviewData>(emptyData);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!accessToken) { setError("Your session has expired. Sign in again to load your financial workspace."); setLoading(false); return; }
    let active = true;
    const load = async () => {
      setLoading(true); setError("");
      try {
        const [income,loans,transfers,expenses] = await Promise.all([
          apiGetAllPages<IncomeRow>(`${API.income}?sort=date,desc`,accessToken),
          apiGetAllPages<LoanRow>(`${API.loans}?sort=createdAt,desc`,accessToken),
          apiGetAllPages<TransferRow>(`${API.transfers}?sort=transferDate,desc`,accessToken),
          apiGetAllPages<ExpenseRow>(`${API.monthlyExpenses}?sort=expenseDate,desc`,accessToken),
        ]);
        const now = new Date(), start = localDate(new Date(now.getFullYear(),now.getMonth(),1)), end = localDate(new Date(now.getFullYear(),now.getMonth()+1,0));
        const currentExpenses = expenses.filter((row) => row.expenseDate >= start && row.expenseDate <= end);
        const activeLoans = loans.filter((loan) => loan.status?.toLowerCase() === "active");
        const next: OverviewData = {
          incomeINR:income.reduce((sum,row)=>sum+Number(row.inrEquivalent??0),0),
          monthlyIncomeINR:income.filter((row)=>row.date>=start&&row.date<=end).reduce((sum,row)=>sum+Number(row.inrEquivalent??0),0),
          expensesINR:currentExpenses.reduce((sum,row)=>sum+Number(row.inrEquivalent??0),0),
          transfersINR:transfers.reduce((sum,row)=>sum+Number(row.inrEquivalent??0),0),
          monthlyTransfersINR:transfers.filter((row)=>row.transferDate>=start&&row.transferDate<=end).reduce((sum,row)=>sum+Number(row.inrEquivalent??0),0),
          activeLoans:activeLoans.length,
          debtUSD:activeLoans.filter((row)=>row.currency==="USD").reduce((sum,row)=>sum+Number(row.currentBalance??0),0),
          debtINR:activeLoans.filter((row)=>row.currency==="INR").reduce((sum,row)=>sum+Number(row.currentBalance??0),0),
          incomeCount:income.length,expenseCount:currentExpenses.length,transferCount:transfers.length,
        };
        if(active)setData(next);
      } catch(cause) { console.error("Unable to load financial overview:",cause); if(active)setError(cause instanceof Error?cause.message:"We couldn't load your financial overview."); }
      finally { if(active)setLoading(false); }
    };
    void load(); return ()=>{active=false};
  },[accessToken,authLoading]);

  const composition = useMemo(() => {
    const total=data.monthlyIncomeINR+data.expensesINR+data.monthlyTransfersINR;
    if(!total)return {income:0,transfer:0};
    const income=data.monthlyIncomeINR/total*100;
    return {income,transfer:income+data.monthlyTransfersINR/total*100};
  },[data]);
  const netThisMonth=data.monthlyIncomeINR-data.expensesINR;

  if(authLoading||loading)return <div className="ft-dashboard"><div className="h-[350px] animate-pulse rounded-[24px] bg-muted/60"/><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0,1,2,3].map((n)=><div key={n} className="h-28 animate-pulse rounded-2xl bg-muted/60"/>)}</div></div>;

  return <div className="ft-dashboard">
    <section className="ft-overview-hero" aria-labelledby="overview-title">
      <div className="ft-hero-copy">
        <div className="ft-hero-overline"><span className="ft-live-dot"/> Your financial command center</div>
        <h1 id="overview-title" className="ft-hero-title">Your money.<br/><span>In perspective.</span></h1>
        <p className="ft-hero-description">A considered view of what comes in, what moves out, and what you&apos;re building. Your financial picture, without the noise.</p>
        <div className="ft-hero-actions"><Link href="/dashboard/income" className="ft-hero-primary"><Plus size={14}/> Add an entry</Link><Link href="/dashboard/analytics" className="ft-hero-secondary">Explore insights <ArrowRight size={13}/></Link></div>
        <div className="ft-hero-footnote"><span className="ft-live-dot"/> Connected to your private workspace <span>·</span> Figures reflect records currently in your account</div>
      </div>
      <div className="ft-hero-scene"><FinancialOrbitScene incomeINR={data.incomeINR} expensesINR={data.expensesINR} activeLoans={data.activeLoans}/></div>
    </section>
    {error&&<div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>}
    <section aria-labelledby="snapshot-heading">
      <div className="ft-section-heading"><div><h2 id="snapshot-heading">The financial snapshot</h2><p>A concise read on the records in your workspace.</p></div><span className="text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground">Live account data</span></div>
      <div className="ft-dashboard-stats">
        <article className="ft-stat"><span className="ft-stat-mark"><Wallet size={14}/></span><div className="ft-stat-label">Income recorded</div><div className="ft-stat-value">{formatUSDDisplay(toUSD(data.incomeINR,"INR"))}</div><div className="ft-stat-note">{data.incomeCount} recorded income entries</div></article>
        <article className="ft-stat"><span className="ft-stat-mark"><CreditCard size={14}/></span><div className="ft-stat-label">Outstanding loans</div><div className="ft-stat-value">{data.debtUSD>0&&formatUSDDisplay(data.debtUSD)}{data.debtUSD>0&&data.debtINR>0&&<span className="text-sm text-muted-foreground"> · </span>}{data.debtINR>0&&inr(data.debtINR)}{data.debtUSD===0&&data.debtINR===0&&"—"}</div><div className="ft-stat-note">{data.activeLoans} active loans · balances in stored currency</div></article>
        <article className="ft-stat"><span className="ft-stat-mark"><ArrowUpRight size={14}/></span><div className="ft-stat-label">Transfers recorded</div><div className="ft-stat-value">{formatUSDDisplay(toUSD(data.transfersINR,"INR"))}</div><div className="ft-stat-note">{data.transferCount} recorded transfers</div></article>
        <article className="ft-stat"><span className="ft-stat-mark"><ReceiptText size={14}/></span><div className="ft-stat-label">Spent this month</div><div className="ft-stat-value">{inr(data.expensesINR)}</div><div className="ft-stat-note">{data.expenseCount} expense records this month</div></article>
      </div>
    </section>
    <section className="ft-dashboard-lower">
      <div className="ft-feature-panel">
        <div className="flex items-start justify-between gap-4"><div><h2 className="ft-panel-title">Your money, in motion</h2><p className="ft-panel-subtitle">This month&apos;s income, transfers, and expenses—compared over the same period.</p></div><div className="rounded-lg border border-border/70 p-2 text-primary"><Activity size={16}/></div></div>
        <div className="ft-composition-row"><div className="ft-composition-ring" style={{"--income-share":`${composition.income}%`,"--transfer-share":`${composition.transfer}%`} as CSSProperties} role="img" aria-label="Relative composition of recorded income, transfers and current-month expenses"/>
          <div className="ft-legend">
            <div className="ft-legend-row"><span className="ft-legend-name"><i className="ft-legend-dot"/> Income this month</span><strong>{formatUSDDisplay(toUSD(data.monthlyIncomeINR,"INR"))}</strong></div>
            <div className="ft-legend-row"><span className="ft-legend-name"><i className="ft-legend-dot ft-legend-dot-cyan"/> Transfers this month</span><strong>{formatUSDDisplay(toUSD(data.monthlyTransfersINR,"INR"))}</strong></div>
            <div className="ft-legend-row"><span className="ft-legend-name"><i className="ft-legend-dot ft-legend-dot-violet"/> Expenses this month</span><strong>{inr(data.expensesINR)}</strong></div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4"><div><div className="text-[9px] font-extrabold uppercase tracking-[.16em] text-muted-foreground">Income less expenses · this month</div><div className={`mt-1 text-xl font-bold tracking-tight ${netThisMonth>=0?"text-primary":"text-destructive"}`}>{inr(netThisMonth)}</div></div><span className="max-w-[220px] text-right text-[9px] leading-relaxed text-muted-foreground">A simple comparison, not a complete net-worth calculation.</span></div>
      </div>
      <div className="ft-feature-panel"><h2 className="ft-panel-title">Move with intention</h2><p className="ft-panel-subtitle">The places you&apos;ll reach for most.</p><div className="ft-action-list">
        <Link href="/dashboard/income" className="ft-action-link"><span className="ft-action-main"><span className="ft-action-icon"><ArrowDownLeft size={15}/></span>Record income</span><ArrowRight size={14} className="ft-action-arrow"/></Link>
        <Link href="/dashboard/expenses" className="ft-action-link"><span className="ft-action-main"><span className="ft-action-icon"><ReceiptText size={15}/></span>Track an expense</span><ArrowRight size={14} className="ft-action-arrow"/></Link>
        <Link href="/dashboard/loans" className="ft-action-link"><span className="ft-action-main"><span className="ft-action-icon"><CreditCard size={15}/></span>Manage a loan</span><ArrowRight size={14} className="ft-action-arrow"/></Link>
        <Link href="/dashboard/transfers" className="ft-action-link"><span className="ft-action-main"><span className="ft-action-icon"><Send size={15}/></span>Record a transfer</span><ArrowRight size={14} className="ft-action-arrow"/></Link>
      </div></div>
    </section>
  </div>;
}
