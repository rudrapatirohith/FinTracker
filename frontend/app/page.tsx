"use client";

/**
 * Product-led FinTracker landing page.
 *
 * Every dashboard preview below is explicitly sample content. The page explains
 * the real product workflows without pretending to connect to a visitor's account.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import type { MouseEvent } from "react";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, BrainCircuit,
  CalendarClock, Check, ChevronRight, CircleHelp, CreditCard, Globe2,
  Landmark, LockKeyhole, Menu, Repeat2, ShieldCheck, Sparkles, Wallet,
  X, TrendingUp, ReceiptText, Loader2,
} from "lucide-react";

const workspaces = [
  { id: "overview", label: "Overview", icon: Wallet, detail: "See the shape of your finances at a glance." },
  { id: "income", label: "Income", icon: TrendingUp, detail: "Record income sources, dates and amounts." },
  { id: "expenses", label: "Expenses", icon: ReceiptText, detail: "Understand everyday and recurring spending." },
  { id: "loans", label: "Loans", icon: Landmark, detail: "Follow balances, repayments and payoff progress." },
  { id: "payments", label: "Payments", icon: CalendarClock, detail: "Keep upcoming bills and commitments in view." },
  { id: "transfers", label: "Transfers", icon: Repeat2, detail: "Track international transfers from sent to received." },
  { id: "analytics", label: "Analytics", icon: BarChart3, detail: "Find patterns across categories and time." },
  { id: "reports", label: "Reports", icon: CreditCard, detail: "Turn recorded activity into useful summaries." },
  { id: "assistant", label: "AI assistant", icon: BrainCircuit, detail: "Ask questions grounded in your recorded data." },
];

const chapters = [
  { kicker: "01 / COLLECT", title: "Bring the pieces together.", copy: "Income, expenses, loans, payments and transfers each have a place. Instead of switching between disconnected notes and spreadsheets, keep the records in one structured workspace.", tag: "ONE HOME FOR YOUR RECORDS" },
  { kicker: "02 / UNDERSTAND", title: "Follow the movement.", copy: "See money coming in, going out and obligations still ahead. FinTracker keeps USD, EUR and INR in their own lanes—no silent currency conversion or misleading combined total.", tag: "CASH FLOW, WITH CURRENCY CONTEXT" },
  { kicker: "03 / PLAN", title: "Know what is coming next.", copy: "Keep loan repayments, due dates and scheduled payments visible. Understand what has been paid, what remains and which commitments deserve attention.", tag: "BALANCES / DUE DATES / PROGRESS" },
  { kicker: "04 / ASK", title: "Make your data answerable.", copy: "Explore your own records with contextual AI. Ask a question in plain language and inspect the figures behind the answer, rather than accepting a black-box number.", tag: "ANSWERS WITH TRACEABLE CONTEXT" },
];

const sampleRows = [
  { name: "Salary · Acme Studio", category: "Income", date: "Today", amount: "+$4,850.00", currency: "USD", type: "in" },
  { name: "Apartment rent", category: "Housing", date: "Yesterday", amount: "−$1,420.00", currency: "USD", type: "out" },
  { name: "Groceries · Market Hall", category: "Everyday", date: "Nov 26", amount: "−€84.20", currency: "EUR", type: "out" },
];

function ProductWindow({ mode = "overview" }: { mode?: string }) {
  if (mode === "income") return <div className="fp-window-content"><div className="fp-window-title"><span>Income sources</span><b>+ Add income</b></div><div className="fp-income-total"><small>RECORDED THIS MONTH · SAMPLE</small><strong>$6,240.00</strong><span>Across 3 income sources</span></div>{[["Salary · Acme Studio","$4,850.00","78%"],["Consulting","$940.00","42%"],["Interest","$450.00","22%"]].map(x=><div className="fp-source" key={x[0]}><span>{x[0]}</span><b>{x[1]}</b><i><em style={{width:x[2]}}/></i></div>)}</div>;
  if (mode === "expenses") return <div className="fp-window-content"><div className="fp-window-title"><span>Expense activity</span><b>November · Sample</b></div><div className="fp-expense-total"><small>RECORDED SPENDING · USD ONLY</small><strong>$2,184.60</strong><span>Across 18 recorded expenses</span></div>{[["Housing","$1,420","65%"],["Food & dining","$386","18%"],["Transport","$218","10%"],["Other","$160","7%"]].map(x=><div className="fp-category" key={x[0]}><span>{x[0]}</span><i><em style={{width:x[2]}}/></i><b>{x[1]}</b></div>)}</div>;
  if (mode === "loans") return <div className="fp-window-content"><div className="fp-window-title"><span>Loan overview</span><b>1 active loan</b></div><div className="fp-loan"><div><small>REMAINING BALANCE · SAMPLE</small><strong>$8,420.00</strong><span>Original principal $12,000</span></div><div className="fp-donut"><span>30%<small>PAID</small></span></div></div><div className="fp-loan-track"><i/></div><div className="fp-next-payment"><span>Next repayment</span><b>Dec 05 · $420.00</b></div></div>;
  if (mode === "payments") return <div className="fp-window-content"><div className="fp-window-title"><span>Upcoming payments</span><b>November / December</b></div>{[["28","NOV","Internet · Home","$69.00","Paid"],["02","DEC","Phone plan","$48.00","Upcoming"],["05","DEC","Loan repayment","$420.00","Upcoming"],["12","DEC","Electricity","$92.00","Upcoming"]].map(x=><div className="fp-payment" key={x[2]}><div><b>{x[0]}</b><small>{x[1]}</small></div><span>{x[2]}</span><strong>{x[3]}</strong><em className={x[4]==="Paid"?"is-paid":""}>{x[4]}</em></div>)}</div>;
  if (mode === "transfers") return <div className="fp-window-content"><div className="fp-window-title"><span>International transfers</span><b>Sample records</b></div>{[["USD","EUR","$850.00","€782.00","Received"],["EUR","INR","€420.00","₹37,950","In transit"],["USD","INR","$300.00","₹25,080","Completed"]].map((x,i)=><div className="fp-transfer" key={i}><div><b>{x[0]}</b><ArrowRight size={14}/><b>{x[1]}</b></div><strong>{x[2]} <ArrowRight size={12}/> {x[3]}</strong><span>{x[4]}</span></div>)}</div>;
  if (mode === "analytics") return <div className="fp-window-content"><div className="fp-window-title"><span>Monthly cash flow</span><b>USD · Sample</b></div><div className="fp-chart-legend"><span><i/> Income</span><span><i/> Expenses</span></div><div className="fp-bars">{[["J",65,35],["F",72,39],["M",60,42],["A",82,48],["M",76,44],["J",92,51],["J",72,39]].map((x,i)=><div key={i}><div className="fp-bar-pair"><i style={{height:x[1]+"%"}}/><b style={{height:x[2]+"%"}}/></div><small>{x[0]}</small></div>)}</div><div className="fp-chart-foot"><span>Income <b>$5,420</b></span><span>Expenses <b>$2,184</b></span></div></div>;
  if (mode === "reports") return <div className="fp-window-content"><div className="fp-window-title"><span>Monthly report</span><b>November · Sample</b></div><div className="fp-report-head"><div><small>NET MOVEMENT · USD</small><strong>+$3,235.40</strong><span>Income minus recorded expenses</span></div><div className="fp-report-stamp">NOV<br/>2026</div></div>{[["Income","$5,420.00"],["Expenses","$2,184.60"],["Loan payments","$420.00"]].map(x=><div className="fp-report-row" key={x[0]}><span>{x[0]}</span><b>{x[1]}</b></div>)}</div>;
  if (mode === "assistant") return <div className="fp-window-content"><div className="fp-window-title"><span>FinTracker assistant</span><b><Sparkles size={13}/> Contextual AI</b></div><div className="fp-chat-question">How did recurring expenses change this month in EUR?</div><div className="fp-chat-answer"><span><Sparkles size={13}/> ANSWER · SAMPLE DATA</span><p>Recorded recurring expenses increased by <b>€24.00</b> compared with October (+8.3%).</p><div className="fp-citation">Based on 3 matching expense records <ArrowUpRight size={12}/></div></div><div className="fp-chat-input">Ask about your financial records… <ArrowUpRight size={14}/></div></div>;
  return <div className="fp-window-content"><div className="fp-window-title"><span>Good morning, Alex</span><b>November 2026 · Sample</b></div><div className="fp-balance-grid"><div><small>USD BALANCE</small><strong>$12,840</strong><span>↑ 4.8% this month</span></div><div><small>EUR BALANCE</small><strong>€3,240</strong><span>Across 8 records</span></div><div><small>INR BALANCE</small><strong>₹84,500</strong><span>Across 5 records</span></div></div><div className="fp-window-title fp-activity-title"><span>Recent activity</span><b>View all <ArrowUpRight size={12}/></b></div>{sampleRows.map(row=><div className="fp-activity-row" key={row.name}><span className={"fp-activity-icon "+row.type}>{row.type==="in"?"+":"−"}</span><div><b>{row.name}</b><small>{row.category} · {row.date}</small></div><strong>{row.amount}<small>{row.currency}</small></strong></div>)}</div>;
}

function CommandCenter() {
  const card = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const onMove = (event: MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || window.innerWidth < 900) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTilt({ x: ((event.clientY - rect.top) / rect.height - .5) * -5, y: ((event.clientX - rect.left) / rect.width - .5) * 7 });
  };
  return <div className="fp-command-wrap" onMouseMove={onMove} onMouseLeave={()=>setTilt({x:0,y:0})}><div ref={card} className="fp-command" style={{transform:`perspective(1500px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`}}><div className="fp-command-top"><div className="fp-mini-brand"><span>F</span> FINTRACKER <small>COMMAND CENTER</small></div><div className="fp-sample"><i/> SAMPLE DATA</div></div><div className="fp-command-greeting"><div><small>YOUR FINANCIAL OVERVIEW</small><h2>A clearer view<br/>starts here.</h2></div><div className="fp-period">NOV 2026 <ChevronRight size={13}/></div></div><div className="fp-balance-grid"><div><small>USD BALANCE</small><strong>$12,840<span>.00</span></strong><em>+4.8% this month</em></div><div><small>EUR BALANCE</small><strong>€3,240<span>.00</span></strong><em>8 recorded entries</em></div><div><small>INR BALANCE</small><strong>₹84,500</strong><em>5 recorded entries</em></div></div><div className="fp-command-lower"><div className="fp-cashflow"><div className="fp-command-label"><span>MONTHLY CASH FLOW</span><b>USD ONLY</b></div><div className="fp-flow-number"><strong>$5,420</strong><span>income</span><strong>$2,184</strong><span>expenses</span></div><div className="fp-flow-graph"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div><div className="fp-flow-months"><span>JUL</span><span>AUG</span><span>SEP</span><span>OCT</span><span>NOV</span></div></div><div className="fp-command-activity"><div className="fp-command-label"><span>RECENT ACTIVITY</span><b>VIEW ALL ↗</b></div>{sampleRows.slice(0,2).map(row=><div className="fp-mini-row" key={row.name}><span className={row.type}>{row.type==="in"?"+":"−"}</span><div><b>{row.name}</b><small>{row.date} · {row.currency}</small></div><strong>{row.amount}</strong></div>)}</div></div><div className="fp-command-foot"><span><i/> YOUR RECORDS, ORGANIZED</span><span>PRIVATE WORKSPACE · SECURE SIGN-IN</span></div></div><div className="fp-command-shadow"/></div>;
}

function StoryStage({ active }: { active: number }) {
  return <div className="fp-stage-screen"><div className="fp-stage-chrome"><span>FINTRACKER / WORKSPACE SYSTEM</span><span>0{active+1} — 04</span></div><div className="fp-stage-route" aria-label="Four connected steps"><span className={active===0?"is-current":active>0?"is-complete":""}><i/>RECORD</span><b/><span className={active===1?"is-current":active>1?"is-complete":""}><i/>UNDERSTAND</span><b/><span className={active===2?"is-current":active>2?"is-complete":""}><i/>PLAN</span><b/><span className={active===3?"is-current":""}><i/>ASK</span></div>{active===0?<div className="fp-stage-ledger"><div className="fp-ledger-pieces"><span>Income</span><span>Expenses</span><span>Loans</span><span>Transfers</span></div><div className="fp-ledger-arrow">↓</div><div className="fp-ledger-table"><div><b>TRANSACTION</b><b>TYPE</b><b>AMOUNT</b></div>{sampleRows.map(r=><div key={r.name}><span>{r.name}</span><small>{r.category}</small><b>{r.amount}</b></div>)}</div><p>FOUR RECORD TYPES. ONE CONSISTENT LEDGER.</p></div>:active===1?<div className="fp-stage-currencies">{[["USD","$5,420","Income","$2,184","Expenses"],["EUR","€1,860","Income","€1,124","Expenses"],["INR","₹84,500","Income","₹32,200","Expenses"]].map(x=><div className="fp-currency-lane" key={x[0]}><span>{x[0]}</span><div><b>{x[1]}</b><small>{x[2]}</small></div><div><b>{x[3]}</b><small>{x[4]}</small></div><i><em/></i></div>)}</div>:active===2?<div className="fp-stage-commitments"><div className="fp-commit-card"><small>LOAN PAYOFF · SAMPLE</small><strong>$8,420</strong><span>Remaining from $12,000</span><i><em/></i><b>30% repaid</b></div><div className="fp-commit-timeline"><span>UP NEXT</span>{[["DEC 02","Phone plan","$48"],["DEC 05","Loan repayment","$420"],["DEC 12","Electricity","$92"]].map(x=><div key={x[0]}><small>{x[0]}</small><b>{x[1]}</b><strong>{x[2]}</strong></div>)}</div></div>:<div className="fp-stage-ai"><div className="fp-ai-prompt"><Sparkles size={15}/> How much did recurring expenses grow vs. last month in EUR?</div><div className="fp-ai-result"><small>ANSWER FROM SAMPLE RECORDS</small><strong>+€24.00 <em>+8.3%</em></strong><p>November recurring expenses total €312.00, compared with €288.00 in October.</p><div>Sources: EXP-104 · €84 | EXP-117 · €96 | EXP-122 · €132</div><span><ShieldCheck size={13}/> Figures trace back to the sample ledger</span></div></div>}<div className="fp-stage-foot"><span>ILLUSTRATIVE SAMPLE CONTENT</span><span>NO LIVE ACCOUNT DATA</span></div></div>;
}

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  /**
   * The landing page is public, but it should not become the destination
   * for someone who already has a valid backend session. AuthProvider first
   * restores the HttpOnly-cookie session after a direct browser visit/reload;
   * only then do we route authenticated users into their private workspace.
   */
  useEffect(() => {
    if (!isLoading && user) {
      router.replace("/dashboard");
    }
  }, [isLoading, user, router]);

  const storyRef = useRef<HTMLElement>(null);
  const [progress,setProgress] = useState(0);
  const [workspace,setWorkspace] = useState("overview");
  const [menuOpen,setMenuOpen] = useState(false);
  const activeChapter = Math.min(3,Math.floor(progress*4));
  useEffect(()=>{
    const section=storyRef.current;if(!section)return;
    let frame=0;
    const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const rect=section.getBoundingClientRect();const range=Math.max(1,section.offsetHeight-window.innerHeight);setProgress(Math.max(0,Math.min(.9999,-rect.top/range)));});};
    update();window.addEventListener("scroll",update,{passive:true});window.addEventListener("resize",update);
    return()=>{cancelAnimationFrame(frame);window.removeEventListener("scroll",update);window.removeEventListener("resize",update);};
  },[]);
  const selected=workspaces.find(item=>item.id===workspace)??workspaces[0];

  // Do not briefly reveal the public landing page while a returning customer's
  // refresh cookie is being validated, or while their dashboard redirect runs.
  if (isLoading || user) {
    return (
      <main
        className="flex min-h-screen items-center justify-center"
        aria-label="Restoring your FinTracker session"
      >
        <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
          <Loader2 className="h-5 w-5 animate-spin" />
          Opening your workspace...
        </div>
      </main>
    );
  }

  return <main className="fp-site">
    <header className="fp-nav"><Link href="/" className="fp-logo"><span>F</span><b>FinTracker<small>PERSONAL FINANCE, IN FOCUS</small></b></Link><nav className={menuOpen?"is-open":""}><a href="#how-it-works" onClick={()=>setMenuOpen(false)}>How it works</a><a href="#workspace" onClick={()=>setMenuOpen(false)}>Explore workspace</a><a href="#principles" onClick={()=>setMenuOpen(false)}>Our approach</a><Link href="/login" className="fp-nav-login">Log in</Link><Link href="/signup" className="fp-nav-cta">Get started <ArrowUpRight size={15}/></Link><div className="fp-theme-toggle"><ThemeToggle/></div></nav><button className="fp-menu" aria-label={menuOpen?"Close menu":"Open menu"} onClick={()=>setMenuOpen(!menuOpen)}>{menuOpen?<X/>:<Menu/>}</button></header>
    <section className="fp-hero"><div className="fp-hero-copy"><div className="fp-eyebrow"><i/> PERSONAL FINANCE, MADE LEGIBLE</div><h1>Your money.<br/><em>In context.</em></h1><p className="fp-hero-lede">FinTracker brings your income, spending, loans and plans into one thoughtful workspace—so you can understand where things stand and what comes next.</p><div className="fp-hero-actions"><Link href="/signup" className="fp-primary">Build your financial picture <ArrowUpRight size={17}/></Link><a href="#how-it-works" className="fp-secondary">See how it works <ArrowDownRight size={17}/></a></div><div className="fp-hero-proof"><span><Check size={13}/> Your records, organized</span><span><Check size={13}/> Multiple currencies, kept distinct</span></div></div><div className="fp-hero-product"><div className="fp-product-caption"><span>01 / THE FINANCIAL COMMAND CENTER</span><span>INTERACTIVE PRODUCT PREVIEW</span></div><CommandCenter/><div className="fp-float-note note-left"><span>01</span><b>See the whole picture.</b><small>Not just one balance.</small></div><div className="fp-float-note note-right"><span><Globe2 size={13}/></span><b>USD · EUR · INR</b><small>Each in its own currency.</small></div></div><div className="fp-hero-bottom"><span>SCROLL TO EXPLORE</span><div/><span>DESIGNED AROUND YOUR FINANCIAL LIFE</span></div></section>
    <section className="fp-intro"><div className="fp-section-index">01 <i/> WHY FINTRACKER</div><div className="fp-intro-grid"><h2>Financial life is connected.<br/><em>Your tools should be, too.</em></h2><div><p>Money rarely lives in one place. It arrives as income, leaves through everyday spending, moves between countries and creates commitments for the future.</p><p>FinTracker gives those activities a shared structure—then helps you read the story they tell, without hiding the details behind a single mysterious number.</p></div></div><div className="fp-flow-rail"><div><Wallet/><b>Record</b><small>Capture what happens</small></div><i/><div><BarChart3/><b>Understand</b><small>See patterns over time</small></div><i/><div><CalendarClock/><b>Prepare</b><small>Know what is coming</small></div><i/><div><BrainCircuit/><b>Ask</b><small>Explore with context</small></div></div></section>
    <section className="fp-story" id="how-it-works" ref={storyRef}><div className="fp-story-sticky"><div className="fp-story-heading"><div className="fp-section-index">02 <i/> FROM RECORDS TO CLARITY</div><p>ONE WORKSPACE.<br/><em>FOUR CONNECTED STEPS.</em></p><span className="fp-story-heading-note">FOLLOW THE DATA AS IT BECOMES A DECISION</span></div><StoryStage key={activeChapter} active={activeChapter}/><div className="fp-story-progress"><span style={{transform:`scaleX(${progress})`}}/></div></div><div className="fp-story-copy">{chapters.map((c,i)=><article data-step={i+1} className={activeChapter===i?"is-active":""} key={c.kicker}><div className="fp-chapter-number">{c.kicker}</div><h3>{c.title}</h3><p>{c.copy}</p><small>{c.tag}</small></article>)}</div></section>
    <section className="fp-workspace" id="workspace"><div className="fp-section-index">03 <i/> TAKE A CLOSER LOOK</div><div className="fp-workspace-heading"><h2>One workspace.<br/><em>Room for every detail.</em></h2><p>Explore the parts of FinTracker. Each area has a clear job, and together they give you a more complete picture.</p></div><div className="fp-explorer"><div className="fp-explorer-nav" role="tablist" aria-label="FinTracker workspaces">{workspaces.map(item=>{const Icon=item.icon;return <button role="tab" aria-selected={workspace===item.id} className={workspace===item.id?"is-selected":""} key={item.id} onClick={()=>setWorkspace(item.id)}><Icon size={17}/><span>{item.label}</span><ChevronRight size={14}/></button>;})}</div><div className="fp-explorer-detail" role="tabpanel"><div className="fp-explorer-copy"><span>WORKSPACE / {String(workspaces.findIndex(x=>x.id===workspace)+1).padStart(2,"0")}</span><h3>{selected.label}</h3><p>{selected.detail}</p><Link href="/signup">Explore FinTracker <ArrowUpRight size={14}/></Link></div><div className="fp-explorer-preview"><ProductWindow mode={workspace}/></div></div></div><div className="fp-explorer-note"><span><i/> SAMPLE DATA</span> The previews use fictional records to show how each workspace works. Your account starts with your own entries.</div></section>
    <section className="fp-principles" id="principles"><div className="fp-section-index">04 <i/> BUILT ON CLEAR PRINCIPLES</div><div className="fp-principles-grid"><div><LockKeyhole/><h3>Private by design.</h3><p>Your financial workspace is personal. Sign in to work with your own records—not a public feed.</p></div><div><Globe2/><h3>Currency stays honest.</h3><p>USD, EUR and INR remain separate unless a conversion is explicitly available. No made-up exchange rates.</p></div><div><CircleHelp/><h3>Understand the why.</h3><p>Reports and AI answers should show their context, so you can inspect what a number represents.</p></div></div></section>
    <section className="fp-final"><div className="fp-final-signal"><span>FINTRACKER / PERSONAL FINANCE</span><i/><span>YOUR NEXT STEP</span></div><div className="fp-section-index">05 <i/> START WITH WHAT YOU KNOW</div><h2>Make the numbers<br/><em>make sense.</em></h2><p>Bring your records together. Build a clearer picture, one entry at a time.</p><div><Link href="/signup" className="fp-primary">Create your account <ArrowUpRight size={17}/></Link><Link href="/login" className="fp-secondary">I already have an account <ArrowRight size={16}/></Link></div></section>
    <footer className="fp-footer"><Link href="/" className="fp-logo"><span>F</span><b>FinTracker<small>PERSONAL FINANCE, IN FOCUS</small></b></Link><p>Clarity for the financial life you actually live.</p><div><Link href="/login">Log in</Link><Link href="/signup">Create account</Link></div><small>© 2026 FinTracker</small></footer>
  </main>;
}
