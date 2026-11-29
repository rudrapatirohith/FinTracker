"use client";

/**
 * FinTracker public landing experience.
 *
 * The opening scene establishes the visual world; the pinned narrative then
 * changes the WebGL composition as the visitor scrolls through the product
 * story. All visuals are illustrative and contain no invented user balances.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown, ArrowRight, ArrowUpRight, BarChart3, BrainCircuit,
  CalendarDays, FileText, Landmark, LockKeyhole, ReceiptText, Repeat2, Wallet,
} from "lucide-react";
import FinancialUniverse from "@/components/landing/financial-universe";

const chapters = [
  {
    number: "01",
    eyebrow: "BRING THE PIECES TOGETHER",
    title: "Your financial life,",
    accent: "in one place.",
    body: "Income, everyday spending, loans, payments and transfers stop feeling like separate stories. FinTracker gives the records you track a shared home.",
    note: "ONE WORKSPACE / MANY MOVING PARTS",
  },
  {
    number: "02",
    eyebrow: "FOLLOW THE MOVEMENT",
    title: "See where money",
    accent: "comes and goes.",
    body: "Understand the relationship between what comes in, what goes out and what you still owe. Every amount keeps its original currency.",
    note: "INCOME / SPENDING / OBLIGATIONS",
  },
  {
    number: "03",
    eyebrow: "FIND THE SIGNAL",
    title: "Turn activity",
    accent: "into perspective.",
    body: "Explore trends, categories and reporting summaries that help make your recorded activity easier to understand over time.",
    note: "PATTERNS / PERIODS / REPORTS",
  },
  {
    number: "04",
    eyebrow: "ASK BETTER QUESTIONS",
    title: "Make room for",
    accent: "clearer decisions.",
    body: "Use the contextual AI assistant to explore your financial workspace, ask questions and understand the information you have recorded.",
    note: "YOUR DATA / YOUR QUESTIONS",
  },
];

const areas = [
  { icon: Wallet, number: "01", name: "Overview", description: "A considered snapshot of your recorded financial life." },
  { icon: ArrowUpRight, number: "02", name: "Income", description: "Keep income sources, dates and amounts in view." },
  { icon: ReceiptText, number: "03", name: "Expenses", description: "Understand everyday spending and recurring costs." },
  { icon: Landmark, number: "04", name: "Loans", description: "Track borrowing, repayments and outstanding balances." },
  { icon: CalendarDays, number: "05", name: "Payments", description: "Keep upcoming commitments and due dates close." },
  { icon: Repeat2, number: "06", name: "Transfers", description: "Follow international transfers and their status." },
  { icon: BarChart3, number: "07", name: "Analytics", description: "Explore cash flow, categories and changing patterns." },
  { icon: FileText, number: "08", name: "Reports", description: "Review your financial activity in useful summaries." },
  { icon: BrainCircuit, number: "09", name: "AI Assistant", description: "Ask contextual questions about your FinTracker data." },
];

export default function HomePage() {
  const storyRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [activeChapter, setActiveChapter] = useState(0);

  useEffect(() => {
    const story = storyRef.current;
    if (!story) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = story.getBoundingClientRect();
        const distance = Math.max(1, story.offsetHeight - window.innerHeight);
        const next = Math.max(0, Math.min(1, -rect.top / distance));
        setProgress(next);
        setActiveChapter(Math.min(chapters.length - 1, Math.floor(next * chapters.length)));
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <main className="ft-cinematic">
      <header className="ft-cinema-nav">
        <Link href="/" className="ft-cinema-brand" aria-label="FinTracker home">
          <span className="ft-cinema-symbol">F</span>
          <span>FINTRACKER<small>PERSONAL FINANCE, IN FOCUS</small></span>
        </Link>
        <nav aria-label="Main navigation">
          <a href="#experience">The experience</a>
          <a href="#workspace">Workspace</a>
          <Link href="/login" className="ft-cinema-login">Log in</Link>
          <Link href="/signup" className="ft-cinema-cta">Create account <ArrowUpRight size={15} /></Link>
        </nav>
      </header>

      <section className="ft-cinema-hero">
        <div className="ft-cinema-hero-scene">
          <FinancialUniverse progress={0.08} />
          <div className="ft-cinema-hero-glow" />
          <div className="ft-cinema-hero-grid" />
          <div className="ft-cinema-hero-index"><span>01 — 09</span><i /> A CLEARER VIEW OF YOUR FINANCIAL LIFE</div>
          <div className="ft-cinema-hero-copy">
            <p className="ft-cinema-overline"><span /> THE PERSONAL FINANCE WORKSPACE</p>
            <h1>Make sense<br />of <em>your money.</em></h1>
            <p className="ft-cinema-lede">The whole picture is more useful than scattered pieces. Bring your financial records together, follow the movement and see what matters.</p>
            <div className="ft-cinema-actions">
              <Link href="/signup" className="ft-cinema-button">Create your account <ArrowUpRight size={17} /></Link>
              <Link href="/login" className="ft-cinema-textlink">I already have an account <ArrowRight size={15} /></Link>
            </div>
          </div>
          <div className="ft-cinema-hero-side" aria-hidden="true"><span>INCOME</span><i /><span>OUTFLOW</span><i /><span>WHAT&apos;S NEXT</span></div>
          <a className="ft-cinema-scroll" href="#experience"><span>SCROLL TO ENTER</span><ArrowDown size={14} /></a>
          <div className="ft-cinema-hero-foot"><span>BUILT AROUND YOUR RECORDS</span><span>NO GUESSED CURRENCY CONVERSIONS</span></div>
        </div>
      </section>

      <section className="ft-cinema-intro" id="experience">
        <div className="ft-cinema-intro-label"><span>THE IDEA</span><i /> FINANCIAL CLARITY STARTS WITH CONTEXT</div>
        <div className="ft-cinema-intro-grid">
          <h2>One connected view.<br /><em>More room to think.</em></h2>
          <p>Your financial life isn&apos;t one number. It&apos;s the rhythm between income, spending, commitments and plans. FinTracker brings those moving parts into a workspace designed to help you understand the connections.</p>
        </div>
      </section>

      <section className="ft-cinema-story" ref={storyRef} aria-label="How FinTracker works">
        <div className="ft-cinema-story-visual">
          <div className="ft-cinema-visual-frame">
            <FinancialUniverse progress={progress} />
            <div className="ft-cinema-visual-vignette" />
            <div className="ft-cinema-visual-top"><span>FINTRACKER / SYSTEM VIEW</span><span>LIVE COMPOSITION</span></div>
            <div className="ft-cinema-visual-core"><span>F</span><small>{chapters[activeChapter].note}</small></div>
            <div className="ft-cinema-visual-ring ring-one" />
            <div className="ft-cinema-visual-ring ring-two" />
            <div className="ft-cinema-visual-bottom"><span>SCROLL TO TRANSFORM</span><span>0{activeChapter + 1} / 04</span></div>
          </div>
          <div className="ft-cinema-progress"><span style={{ transform: `scaleX(${progress})` }} /></div>
        </div>
        <div className="ft-cinema-story-copy">
          {chapters.map((chapter, index) => (
            <article className={activeChapter === index ? "ft-cinema-beat is-active" : "ft-cinema-beat"} key={chapter.number}>
              <div className="ft-cinema-beat-number">{chapter.number}<span> / 04</span></div>
              <p className="ft-cinema-overline">{chapter.eyebrow}</p>
              <h3>{chapter.title}<br /><em>{chapter.accent}</em></h3>
              <p className="ft-cinema-beat-body">{chapter.body}</p>
              <div className="ft-cinema-beat-rule"><span /></div>
            </article>
          ))}
        </div>
      </section>

      <section className="ft-cinema-workspace" id="workspace">
        <div className="ft-cinema-workspace-head">
          <div><p className="ft-cinema-overline">THE FINTRACKER WORKSPACE</p><h2>Every detail has<br /><em>a place.</em></h2></div>
          <p>Nine connected areas. One clear way to explore your personal finances, from everyday records to the bigger picture.</p>
        </div>
        <div className="ft-cinema-area-list">
          {areas.map((area) => {
            const Icon = area.icon;
            return (
              <div className="ft-cinema-area" key={area.number}>
                <span className="ft-cinema-area-number">{area.number}</span>
                <Icon size={21} strokeWidth={1.45} />
                <h3>{area.name}</h3>
                <p>{area.description}</p>
                <ArrowUpRight className="ft-cinema-area-arrow" size={18} />
              </div>
            );
          })}
        </div>
      </section>

      <section className="ft-cinema-integrity">
        <div className="ft-cinema-integrity-mark"><LockKeyhole size={22} strokeWidth={1.5} /></div>
        <div><p className="ft-cinema-overline">CLARITY WITHOUT THE GUESSWORK</p><h2>Numbers you can<br /><em>understand honestly.</em></h2></div>
        <p>FinTracker works with the financial records you enter. Different currencies remain distinct rather than being combined with an invented exchange rate. Summaries should explain what they represent — and never imply more than the data supports.</p>
      </section>

      <section className="ft-cinema-finale">
        <FinancialUniverse progress={1} />
        <div className="ft-cinema-finale-content">
          <p className="ft-cinema-overline"><span /> YOUR FINANCIAL LIFE, IN FOCUS</p>
          <h2>See the whole<br /><em>picture.</em></h2>
          <p>Start with the records you have. Build a clearer view from there.</p>
          <div className="ft-cinema-actions">
            <Link href="/signup" className="ft-cinema-button">Create your account <ArrowUpRight size={17} /></Link>
            <Link href="/login" className="ft-cinema-textlink">Log in <ArrowRight size={15} /></Link>
          </div>
        </div>
      </section>

      <footer className="ft-cinema-footer">
        <Link href="/" className="ft-cinema-brand"><span className="ft-cinema-symbol">F</span><span>FINTRACKER<small>PERSONAL FINANCE, IN FOCUS</small></span></Link>
        <span>MAKE THE NUMBERS MAKE SENSE.</span>
        <div><Link href="/login">Log in</Link><Link href="/signup">Create account</Link></div>
      </footer>
    </main>
  );
}
