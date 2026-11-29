"use client";

/**
 * Public product landing page.
 *
 * This page introduces the authenticated FinTracker workspace before asking
 * visitors to create an account. It does not fetch or fabricate financial data.
 */
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  CalendarClock,
  ChartNoAxesCombined,
  CircleDollarSign,
  CreditCard,
  FileChartColumn,
  Landmark,
  LockKeyhole,
  MoveUpRight,
  ReceiptText,
  Repeat2,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";

const workspaces = [
  {
    number: "01",
    icon: Wallet,
    title: "Overview",
    description: "A single starting point for your financial picture, with key balances, recent activity and a clear view of recorded cash flow.",
    detail: "YOUR FINANCIAL PICTURE",
  },
  {
    number: "02",
    icon: ArrowUpRight,
    title: "Income",
    description: "Record income sources, amounts and dates so money coming in is easy to review over time.",
    detail: "MONEY IN",
  },
  {
    number: "03",
    icon: ReceiptText,
    title: "Expenses",
    description: "Organize recurring and one-off expenses, then understand where your everyday spending is going.",
    detail: "MONEY OUT",
  },
  {
    number: "04",
    icon: Landmark,
    title: "Loans",
    description: "Keep loan details and repayment history together, with a view of the outstanding balance.",
    detail: "BORROWING & REPAYMENT",
  },
  {
    number: "05",
    icon: CalendarClock,
    title: "Payments",
    description: "Track scheduled payments and due dates so upcoming commitments are easier to stay on top of.",
    detail: "WHAT'S COMING UP",
  },
  {
    number: "06",
    icon: Repeat2,
    title: "Transfers",
    description: "Record international transfers and follow their status without mixing currencies into misleading totals.",
    detail: "MOVEMENT BETWEEN PLACES",
  },
  {
    number: "07",
    icon: ChartNoAxesCombined,
    title: "Analytics",
    description: "Explore trends and category breakdowns to see how your recorded financial activity changes over time.",
    detail: "PATTERNS & TRENDS",
  },
  {
    number: "08",
    icon: FileChartColumn,
    title: "Reports",
    description: "Review consolidated summaries of your recorded income, expenses, transfers and obligations.",
    detail: "A CLOSER LOOK",
  },
  {
    number: "09",
    icon: BrainCircuit,
    title: "AI Assistant",
    description: "Ask questions about your financial workspace and get contextual help based on the information available in FinTracker.",
    detail: "A MORE USEFUL WAY TO EXPLORE",
  },
];

export default function HomePage() {
  return (
    <main className="ft-home">
      <header className="ft-home-nav">
        <Link href="/" className="ft-home-brand" aria-label="FinTracker home">
          <span className="ft-home-mark">F</span>
          <span><strong>FinTracker</strong><small>PERSONAL FINANCE, IN FOCUS</small></span>
        </Link>
        <nav className="ft-home-nav-links" aria-label="Main navigation">
          <a href="#workspaces">Explore</a>
          <a href="#how-it-works">How it works</a>
          <Link href="/login" className="ft-home-login">Log in</Link>
          <Link href="/signup" className="ft-home-nav-cta">Create account <ArrowUpRight size={15} /></Link>
        </nav>
      </header>

      <section className="ft-home-hero">
        <div className="ft-home-hero-copy">
          <div className="ft-home-kicker"><span /> A MORE CONSIDERED FINANCIAL WORKSPACE <i /> BUILT AROUND YOUR DATA</div>
          <h1>Your money has a story.<br /><em>See the whole picture.</em></h1>
          <p>Income, expenses, loans, payments and transfers — brought into one clear workspace, so you can understand what is happening and decide what comes next.</p>
          <div className="ft-home-hero-actions">
            <Link href="/signup" className="ft-home-primary">Create your account <ArrowUpRight size={17} /></Link>
            <Link href="/login" className="ft-home-secondary">I already have an account <ArrowRight size={15} /></Link>
          </div>
          <div className="ft-home-trust-line"><LockKeyhole size={13} /> Your personal workspace. Your financial records. Your control.</div>
        </div>
        <div className="ft-home-hero-art" aria-label="Abstract illustration of connected financial activity">
          <div className="ft-home-art-top"><span>FINANCIAL OVERVIEW / 001</span><span>CAPITAL FLOW</span></div>
          <div className="ft-home-art-grid" />
          <div className="ft-home-art-orbit orbit-a" />
          <div className="ft-home-art-orbit orbit-b" />
          <div className="ft-home-art-orbit orbit-c" />
          <div className="ft-home-art-core"><span>F</span><small>YOUR MONEY / IN MOTION</small></div>
          <div className="ft-home-art-node node-income"><i /><span>INCOME</span><b>01</b></div>
          <div className="ft-home-art-node node-spend"><i /><span>SPENDING</span><b>02</b></div>
          <div className="ft-home-art-node node-plan"><i /><span>PLANNING</span><b>03</b></div>
          <div className="ft-home-art-bottom"><span>TRACK WHAT MATTERS</span><span>UNDERSTAND THE FLOW <MoveUpRight size={12} /></span></div>
        </div>
        <div className="ft-home-scroll-cue"><span /> SCROLL TO EXPLORE</div>
      </section>

      <section className="ft-home-manifesto" id="how-it-works">
        <div className="ft-home-section-label"><span>THE IDEA</span><i /> LESS SCATTERED. MORE CLEAR.</div>
        <div className="ft-home-manifesto-grid">
          <h2>Financial clarity<br />starts with <em>context.</em></h2>
          <div>
            <p>When the details live in different places, it is hard to see how they connect. FinTracker gives your everyday financial records a shared home — with useful summaries and tools to explore them.</p>
            <div className="ft-home-principles">
              <div><span>01</span><strong>Bring it together</strong><small>Keep the records you track in one workspace.</small></div>
              <div><span>02</span><strong>Understand the movement</strong><small>See how income, spending and obligations relate.</small></div>
              <div><span>03</span><strong>Make your next move</strong><small>Use clearer information to plan with intention.</small></div>
            </div>
          </div>
        </div>
      </section>

      <section className="ft-home-workspaces" id="workspaces">
        <div className="ft-home-section-heading">
          <div><div className="ft-home-section-label"><span>INSIDE FINTRACKER</span><i /> THE WORKSPACE</div><h2>Every part of your money.<br /><em>One connected view.</em></h2></div>
          <p>Each area has a purpose. Move between the details and the bigger picture without losing the thread.</p>
        </div>
        <div className="ft-home-feature-grid">
          {workspaces.map((item) => {
            const Icon = item.icon;
            return (
              <article className="ft-home-feature" key={item.number}>
                <div className="ft-home-feature-top"><span>{item.number} / 09</span><Icon size={19} strokeWidth={1.55} /></div>
                <div className="ft-home-feature-detail">{item.detail}</div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <div className="ft-home-feature-line"><span /></div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="ft-home-privacy">
        <div className="ft-home-privacy-mark"><ShieldCheck size={25} strokeWidth={1.4} /></div>
        <div><div className="ft-home-section-label"><span>BUILT WITH CARE</span><i /> YOUR DATA MATTERS</div><h2>A clearer view.<br /><em>Without the guesswork.</em></h2><p>FinTracker is designed to work with the financial records you enter. Amounts in different currencies are kept distinct rather than combined using invented exchange rates. Your summaries should be useful — and honest about what they represent.</p></div>
      </section>

      <section className="ft-home-final">
        <div className="ft-home-final-orbit" aria-hidden="true" />
        <div className="ft-home-section-label"><span>YOUR NEXT CHAPTER</span><i /> START WITH A CLEARER VIEW</div>
        <h2>Make room for<br /><em>better money decisions.</em></h2>
        <p>Set up your personal workspace and bring the moving pieces into view.</p>
        <div className="ft-home-hero-actions">
          <Link href="/signup" className="ft-home-primary">Create your account <ArrowUpRight size={17} /></Link>
          <Link href="/login" className="ft-home-secondary">Log in <ArrowRight size={15} /></Link>
        </div>
      </section>

      <footer className="ft-home-footer">
        <Link href="/" className="ft-home-brand"><span className="ft-home-mark">F</span><span><strong>FinTracker</strong><small>PERSONAL FINANCE, IN FOCUS</small></span></Link>
        <span>MAKE THE NUMBERS MAKE SENSE.</span>
        <div><Link href="/login">Log in</Link><Link href="/signup">Create account</Link></div>
      </footer>
    </main>
  );
}
