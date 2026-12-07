"use client";

/**
 * Monthly Money Movement
 *
 * Explains the relationship between income, everyday spending, completed
 * transfers and the resulting recorded cash movement. Outstanding debt is
 * shown separately because a debt balance is a current liability, not a
 * monthly cash outflow.
 *
 * The visual is intentionally data-led: the connections are decorative,
 * while every financial amount and its meaning remain explicit in the DOM.
 */
import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, CreditCard, Minus, Wallet } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { AnimatedCurrencyValue } from "@/components/dashboard/animated-currency-value";

interface Props {
  income: number;
  expenses: number;
  transfers: number;
  debt: number;
  currency: string;
  resetKey?: string | number;
}

export function CapitalFlowScene({ income, expenses, transfers, debt, currency, resetKey }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);
  const [inView, setInView] = useState(false);

  const totalOutflow = expenses + transfers;
  const netMovement = income - totalOutflow;
  const hasMovement = income !== 0 || expenses !== 0 || transfers !== 0;

  useEffect(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotionPreference = () => setReducedMotion(motionPreference.matches);
    syncMotionPreference();
    motionPreference.addEventListener?.("change", syncMotionPreference);

    const node = root.current;
    if (!node) {
      return () => motionPreference.removeEventListener?.("change", syncMotionPreference);
    }

    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.12 },
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      motionPreference.removeEventListener?.("change", syncMotionPreference);
    };
  }, []);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || event.pointerType !== "mouse") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setTilt({
      x: ((event.clientY - bounds.top) / bounds.height - 0.5) * -3,
      y: ((event.clientX - bounds.left) / bounds.width - 0.5) * 4,
    });
  };

  const movementDescription = !hasMovement
    ? "No income, spending or completed transfers have been recorded this month."
    : netMovement > 0
      ? "More money has been recorded coming in than going out."
      : netMovement < 0
        ? "More money has been recorded going out than coming in."
        : "Recorded income and outflows are currently balanced.";

  return (
    <div
      ref={root}
      className={`ft-flow-explainer ${inView ? "is-in-view" : ""} ${reducedMotion ? "is-reduced-motion" : ""} ${hasMovement ? "has-movement" : "is-empty"}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
      aria-label={`Monthly money movement. Income ${formatCurrency(income, currency)}. Everyday spending ${formatCurrency(expenses, currency)}. Completed transfers ${formatCurrency(transfers, currency)}. Net recorded movement ${formatCurrency(netMovement, currency)}. Outstanding debt ${formatCurrency(debt, currency)}.`}
    >
      <div className="ft-flow-explainer-topline">
        <span><i /> HOW MONEY MOVED THIS MONTH</span>
        <span>ALL VALUES IN {currency}</span>
      </div>

      <div
        className="ft-flow-explainer-stage"
        style={{ transform: `perspective(1200px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
      >
        <section className="ft-flow-income" aria-label="Money coming in">
          <div className="ft-flow-card-heading">
            <span className="ft-flow-icon income"><ArrowDownLeft /></span>
            <span className="ft-flow-overline">MONEY IN</span>
          </div>
          <span className="ft-flow-card-label">Income recorded</span>
          <strong><AnimatedCurrencyValue value={income} currency={currency} resetKey={resetKey ?? currency} /></strong>
          <small>All income entries this month</small>
        </section>

        <div className="ft-flow-connector ft-flow-connector-in" aria-hidden="true">
          <span />
        </div>

        <section className="ft-flow-result" aria-label="Net recorded cash movement">
          <div className="ft-flow-result-orbit" aria-hidden="true" />
          <div className="ft-flow-card-heading">
            <span className="ft-flow-icon result"><Wallet /></span>
            <span className="ft-flow-overline">THE RESULT</span>
          </div>
          <span className="ft-flow-card-label">Net recorded movement</span>
          <strong className={netMovement > 0 ? "is-positive" : netMovement < 0 ? "is-negative" : ""}>
            {netMovement > 0 ? "+" : netMovement < 0 ? "−" : ""}
            <AnimatedCurrencyValue value={Math.abs(netMovement)} currency={currency} resetKey={resetKey ?? currency} />
          </strong>
          <small>{movementDescription}</small>
          <div className="ft-flow-formula">
            <span>Income</span><Minus /><span>Spending</span><Minus /><span>Transfers</span>
          </div>
        </section>

        <div className="ft-flow-connector ft-flow-connector-out" aria-hidden="true">
          <span />
        </div>

        <section className="ft-flow-outflows" aria-label="Money going out">
          <div className="ft-flow-outflow-card spending">
            <div className="ft-flow-card-heading">
              <span className="ft-flow-icon spending"><ArrowUpRight /></span>
              <span className="ft-flow-overline">EVERYDAY SPENDING</span>
            </div>
            <strong><AnimatedCurrencyValue value={expenses} currency={currency} resetKey={resetKey ?? currency} /></strong>
            <small>Expenses recorded this month</small>
          </div>
          <div className="ft-flow-outflow-card transfers">
            <div className="ft-flow-card-heading">
              <span className="ft-flow-icon transfers"><ArrowUpRight /></span>
              <span className="ft-flow-overline">COMPLETED TRANSFERS</span>
            </div>
            <strong><AnimatedCurrencyValue value={transfers} currency={currency} resetKey={resetKey ?? currency} /></strong>
            <small>Money sent this month</small>
          </div>
        </section>
      </div>

      <div className="ft-flow-debt-position">
        <span className="ft-flow-debt-icon"><CreditCard /></span>
        <span className="ft-flow-debt-copy">
          <strong>Outstanding debt</strong>
          <small>Current balance across active loans · shown separately from monthly movement</small>
        </span>
        <strong className="ft-flow-debt-value"><AnimatedCurrencyValue value={debt} currency={currency} resetKey={resetKey ?? currency} /></strong>
      </div>

      <style jsx>{`
        .ft-flow-explainer {
          --flow-green: #b8ed83;
          --flow-green-soft: #79b99b;
          --flow-red: #e39a9d;
          --flow-blue: #9bb9e9;
          position: relative;
          width: 100%;
          min-width: 0;
          padding: 10px 4px 0;
          color: hsl(var(--foreground));
          isolation: isolate;
        }
        .ft-flow-explainer-topline {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          color: hsl(var(--muted-foreground));
          font-size: 9px;
          font-weight: 700;
          letter-spacing: .15em;
        }
        .ft-flow-explainer-topline > span:first-child { display: inline-flex; align-items: center; gap: 8px; }
        .ft-flow-explainer-topline i {
          width: 6px; height: 6px; border-radius: 50%;
          background: var(--flow-green);
          box-shadow: 0 0 0 4px rgb(184 237 131 / .1);
        }
        .ft-flow-explainer-stage {
          display: grid;
          grid-template-columns: minmax(0, .92fr) 28px minmax(0, 1.15fr) 28px minmax(0, .98fr);
          align-items: center;
          gap: 7px;
          min-height: 250px;
          padding: 26px 10px 20px;
          transform-style: preserve-3d;
          transition: transform 280ms ease;
        }
        .ft-flow-income, .ft-flow-result, .ft-flow-outflow-card {
          position: relative;
          min-width: 0;
          border: 1px solid hsl(var(--border) / .9);
          border-radius: 15px;
          background: linear-gradient(145deg, hsl(var(--card) / .96), hsl(var(--card) / .72));
          box-shadow: 0 14px 28px rgb(0 0 0 / .09), inset 0 1px 0 rgb(255 255 255 / .06);
          transform: translateZ(10px);
        }
        .ft-flow-income { padding: 19px 17px; border-top: 2px solid var(--flow-green-soft); }
        .ft-flow-result {
          display: flex;
          min-height: 190px;
          flex-direction: column;
          justify-content: center;
          padding: 19px 17px;
          border-color: hsl(var(--primary) / .35);
          background:
            radial-gradient(ellipse at 50% 0%, hsl(var(--primary) / .12), transparent 70%),
            linear-gradient(145deg, hsl(var(--card)), hsl(var(--background)));
          box-shadow: 0 20px 42px rgb(0 0 0 / .14), 0 0 38px hsl(var(--primary) / .08), inset 0 1px 0 rgb(255 255 255 / .09);
        }
        .ft-flow-result-orbit {
          position: absolute;
          inset: -8px;
          z-index: -1;
          border: 1px solid hsl(var(--primary) / .12);
          border-radius: 19px;
          transform: translateZ(-12px) rotateX(8deg);
          pointer-events: none;
        }
        .ft-flow-card-heading { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .ft-flow-icon {
          display: grid; width: 30px; height: 30px; flex: 0 0 auto;
          place-items: center; border: 1px solid hsl(var(--border));
          border-radius: 9px; background: hsl(var(--background));
        }
        .ft-flow-icon :global(svg) { width: 15px; height: 15px; stroke-width: 1.8; }
        .ft-flow-icon.income { color: var(--flow-green); border-color: rgb(121 185 155 / .28); }
        .ft-flow-icon.result { color: hsl(var(--primary)); }
        .ft-flow-icon.spending { color: var(--flow-red); }
        .ft-flow-icon.transfers { color: var(--flow-blue); }
        .ft-flow-overline {
          overflow: hidden; color: hsl(var(--muted-foreground));
          font-size: 9px; font-weight: 750; letter-spacing: .10em;
          text-overflow: ellipsis; white-space: nowrap;
        }
        .ft-flow-card-label {
          display: block; margin-top: 17px;
          color: hsl(var(--muted-foreground)); font-size: 11px;
        }
        .ft-flow-income > strong, .ft-flow-outflow-card > strong {
          display: block; margin-top: 5px; overflow-wrap: anywhere;
          font-size: clamp(19px, 1.9vw, 26px); font-weight: 680;
          letter-spacing: -.055em; font-variant-numeric: tabular-nums;
        }
        .ft-flow-income > strong { color: var(--flow-green); }
        .ft-flow-income > small, .ft-flow-outflow-card > small, .ft-flow-result > small {
          display: block; margin-top: 7px; color: hsl(var(--muted-foreground));
          font-size: 10px; line-height: 1.55;
        }
        .ft-flow-result > strong {
          display: block; margin-top: 7px; overflow-wrap: anywhere;
          font-size: clamp(28px, 3vw, 42px); font-weight: 720;
          letter-spacing: -.065em; font-variant-numeric: tabular-nums;
        }
        .ft-flow-result > strong.is-positive { color: var(--flow-green); }
        .ft-flow-result > strong.is-negative { color: var(--flow-red); }
        .ft-flow-result > small { min-height: 25px; }
        .ft-flow-formula {
          display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
          margin-top: 12px; color: hsl(var(--muted-foreground));
          font-size: 9px; font-weight: 650;
        }
        .ft-flow-formula :global(svg) { width: 9px; height: 9px; }
        .ft-flow-connector { position: relative; height: 2px; background: hsl(var(--border)); }
        .ft-flow-connector::after {
          position: absolute; top: 50%; right: -1px; width: 6px; height: 6px;
          border-top: 1px solid hsl(var(--muted-foreground));
          border-right: 1px solid hsl(var(--muted-foreground));
          content: ""; transform: translateY(-50%) rotate(45deg);
        }
        .ft-flow-connector span {
          position: absolute; inset: 0 auto 0 0; width: 35%;
          background: linear-gradient(90deg, transparent, var(--flow-green));
          opacity: 0;
        }
        .ft-flow-explainer.has-movement.is-in-view:not(.is-reduced-motion) .ft-flow-connector span {
          opacity: .9; animation: ft-flow-travel 2.8s ease-in-out infinite;
        }
        .ft-flow-outflows { display: grid; gap: 10px; }
        .ft-flow-outflow-card { padding: 15px 14px; }
        .ft-flow-outflow-card.spending { border-left: 2px solid var(--flow-red); }
        .ft-flow-outflow-card.transfers { border-left: 2px solid var(--flow-blue); }
        .ft-flow-outflow-card > strong { font-size: clamp(17px, 1.7vw, 23px); }
        .ft-flow-outflow-card > small { margin-top: 4px; }
        .ft-flow-debt-position {
          display: flex; align-items: center; gap: 11px;
          margin: 0 10px 0;
          padding: 12px 14px;
          border: 1px solid hsl(var(--border) / .85);
          border-radius: 12px;
          background: hsl(var(--card) / .62);
        }
        .ft-flow-debt-icon {
          display: grid; width: 30px; height: 30px; flex: 0 0 auto;
          place-items: center; border-radius: 9px;
          background: hsl(var(--muted)); color: hsl(var(--muted-foreground));
        }
        .ft-flow-debt-icon :global(svg) { width: 14px; height: 14px; }
        .ft-flow-debt-copy { display: grid; min-width: 0; gap: 3px; }
        .ft-flow-debt-copy strong { font-size: 11px; font-weight: 680; }
        .ft-flow-debt-copy small { color: hsl(var(--muted-foreground)); font-size: 9px; line-height: 1.5; }
        .ft-flow-debt-value { margin-left: auto; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
        .ft-flow-explainer.is-empty .ft-flow-connector { background: hsl(var(--border) / .65); }
        .ft-flow-explainer.is-empty .ft-flow-connector span { display: none; }
        @keyframes ft-flow-travel {
          0% { transform: translateX(-15%); opacity: .15; }
          45% { opacity: .85; }
          100% { transform: translateX(210%); opacity: .12; }
        }
        @media (max-width: 560px) {
          .ft-flow-explainer-stage {
            grid-template-columns: 1fr;
            gap: 10px;
            padding: 18px 4px 14px;
          }
          .ft-flow-connector { width: 2px; height: 14px; margin-left: 24px; }
          .ft-flow-connector::after {
            top: auto; right: auto; bottom: -1px; left: 50%;
            transform: translateX(-50%) rotate(135deg);
          }
          .ft-flow-result { min-height: 145px; }
          .ft-flow-outflows { grid-template-columns: repeat(2, minmax(0,1fr)); }
          .ft-flow-outflow-card { padding: 12px 10px; }
          .ft-flow-overline { font-size: 6px; }
          .ft-flow-debt-position { margin-inline: 0; }
        }
        @media (max-width: 380px) {
          .ft-flow-explainer-topline { font-size: 7px; }
          .ft-flow-outflows { grid-template-columns: 1fr; }
        }
        @media (prefers-reduced-motion: reduce) {
          .ft-flow-explainer-stage { transition: none; }
          .ft-flow-connector span { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
