"use client";

/**
 * Capital Flow — a financial landscape, not a stack of decorative columns.
 * The paired ribbons represent money entering and leaving the account; the
 * central illuminated aperture represents the difference between those flows.
 * The outer orbit represents current outstanding debt. Values remain in DOM.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { formatCurrency } from "@/lib/utils";

interface Props { income: number; expenses: number; transfers: number; debt: number; currency: string; }

export function CapitalFlowScene({ income, expenses, transfers, debt, currency }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [reduced, setReduced] = useState(false);
  const [active, setActive] = useState(false);
  const net = income - expenses - transfers;
  const scale = Math.max(income, expenses + transfers, 1);
  const inflow = Math.max(8, Math.min(100, income / scale * 100));
  const outflow = Math.max(8, Math.min(100, (expenses + transfers) / scale * 100));
  const metrics = useMemo(() => [
    { label: "Income", value: income, color: "inflow" },
    { label: "Everyday spending", value: expenses, color: "spending" },
    { label: "Completed transfers", value: transfers, color: "transfer" },
    { label: "Outstanding debt", value: debt, color: "debt" },
  ], [income, expenses, transfers, debt]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    const node = root.current;
    if (!node) return () => query.removeEventListener?.("change", sync);
    const observer = new IntersectionObserver(([entry]) => setActive(entry.isIntersecting), { threshold: 0.08 });
    observer.observe(node);
    return () => { observer.disconnect(); query.removeEventListener?.("change", sync); };
  }, []);

  const handlePointer = (event: PointerEvent<HTMLDivElement>) => {
    if (reduced || event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTilt({
      x: ((event.clientY - rect.top) / rect.height - .5) * -7,
      y: ((event.clientX - rect.left) / rect.width - .5) * 9,
    });
  };

  return (
    <div ref={root} className={`ft-capital-scene ft-flow-landscape ${active ? "is-active" : ""} ${reduced ? "is-static" : ""}`}
      onPointerMove={handlePointer} onPointerLeave={() => setTilt({ x: 0, y: 0 })}
      role="img" aria-label={`Financial flow visualization: income ${formatCurrency(income,currency)}, spending ${formatCurrency(expenses,currency)}, completed transfers ${formatCurrency(transfers,currency)}, outstanding debt ${formatCurrency(debt,currency)}`}>
      <div className="ft-flow-atmosphere" />
      <div className="ft-flow-stage" style={{ transform: `perspective(1050px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}>
        <svg className="ft-flow-ribbons" viewBox="0 0 760 430" aria-hidden="true">
          <defs>
            <linearGradient id="flowIn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d9f99d"/><stop offset=".48" stopColor="#8ed8bb"/><stop offset="1" stopColor="#4b9fe5"/></linearGradient>
            <linearGradient id="flowOut" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f5b48d"/><stop offset=".55" stopColor="#d9899c"/><stop offset="1" stopColor="#8d83c8"/></linearGradient>
            <linearGradient id="flowEdge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".72"/><stop offset="1" stopColor="#fff" stopOpacity="0"/></linearGradient>
            <radialGradient id="flowCore"><stop offset="0" stopColor="#d9f99d" stopOpacity=".5"/><stop offset=".55" stopColor="#78b9e6" stopOpacity=".17"/><stop offset="1" stopColor="#78b9e6" stopOpacity="0"/></radialGradient>
            <filter id="flowGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="13"/></filter>
          </defs>
          <ellipse cx="380" cy="222" rx="245" ry="148" fill="url(#flowCore)" filter="url(#flowGlow)"/>
          <ellipse className="ft-flow-orbit" cx="380" cy="216" rx="292" ry="111" fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="1.2" strokeDasharray="2 8"/>
          <path d="M65 212 C145 65 265 54 365 145 C462 233 540 331 692 211" fill="none" stroke="#77b7a2" strokeOpacity=".16" strokeWidth={18 + inflow*.25} strokeLinecap="round"/>
          <path className="ft-flow-ribbon-in" d="M65 212 C145 65 265 54 365 145 C462 233 540 331 692 211" fill="none" stroke="url(#flowIn)" strokeWidth={Math.max(13, inflow*.34)} strokeLinecap="round"/>
          <path d="M65 249 C155 371 263 365 367 260 C474 153 555 91 692 244" fill="none" stroke="#d9899c" strokeOpacity=".14" strokeWidth={14 + outflow*.22} strokeLinecap="round"/>
          <path className="ft-flow-ribbon-out" d="M65 249 C155 371 263 365 367 260 C474 153 555 91 692 244" fill="none" stroke="url(#flowOut)" strokeWidth={Math.max(11, outflow*.3)} strokeLinecap="round"/>
          <path d="M65 212 C145 65 265 54 365 145 C462 233 540 331 692 211" fill="none" stroke="url(#flowEdge)" strokeWidth="1.4" strokeLinecap="round"/>
          <ellipse cx="380" cy="216" rx="77" ry="42" fill="#172536" fillOpacity=".82" stroke="#d8e9f5" strokeOpacity=".38" strokeWidth="1.3" transform="rotate(-13 380 216)"/>
          <ellipse cx="380" cy="216" rx="58" ry="27" fill="none" stroke="#c8f1d7" strokeOpacity=".5" strokeWidth="1" transform="rotate(-13 380 216)"/>
          <circle cx="380" cy="216" r="5" fill="#e3f7d8"/>
          <circle cx="91" cy="192" r="5" fill="#c9f3b0"/><circle cx="671" cy="222" r="5" fill="#a7c9ee"/>
          <path d="M120 105 C225 12 515 13 638 119" fill="none" stroke="currentColor" strokeOpacity=".1" strokeWidth="1"/>
          <path d="M118 320 C235 414 516 414 641 309" fill="none" stroke="currentColor" strokeOpacity=".1" strokeWidth="1"/>
        </svg>
        <div className="ft-flow-center">
          <span>NET RECORDED FLOW</span>
          <strong className={net >= 0 ? "is-positive" : "is-negative"}>{net < 0 ? "−" : "+"}{formatCurrency(Math.abs(net), currency)}</strong>
          <small>Income less spending & transfers</small>
        </div>
        <div className="ft-flow-node ft-flow-node-in"><i/>INFLOW</div>
        <div className="ft-flow-node ft-flow-node-out"><i/>OUTFLOW</div>
        <div className="ft-flow-debt"><span>DEBT POSITION</span><strong>{formatCurrency(debt,currency)}</strong></div>
      </div>
      <div className="ft-capital-legend">
        {metrics.map((metric) => <div className="ft-capital-legend-item" key={metric.label}><span className={`ft-flow-dot is-${metric.color}`}/>{metric.label}<strong>{formatCurrency(metric.value,currency)}</strong></div>)}
      </div>
    </div>
  );
}
