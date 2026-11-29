"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ArrowLeftRight, BarChart3, CalendarClock, ChevronRight, CircleHelp, CreditCard, FileText, Home, LogOut, Menu, ReceiptText, Settings2, TrendingUp, X } from "lucide-react";
import type { AuthUser } from "@/components/auth/auth-provider";
import { useAuth } from "@/components/auth/auth-provider";

interface AppSidebarProps { user: AuthUser }
const navigation = [
  { label: "Workspace", items: [
    { label: "Overview", href: "/dashboard", icon: Home },
    { label: "Income", href: "/dashboard/income", icon: TrendingUp },
    { label: "Expenses", href: "/dashboard/expenses", icon: ReceiptText },
  ]},
  { label: "Manage money", items: [
    { label: "Loans", href: "/dashboard/loans", icon: CreditCard },
    { label: "Payments", href: "/dashboard/payments", icon: CalendarClock },
    { label: "Transfers", href: "/dashboard/transfers", icon: ArrowLeftRight },
    { label: "Activity", href: "/dashboard/history", icon: Activity },
  ]},
  { label: "Insights", items: [
    { label: "Analytics", href: "/dashboard/analytics", icon: BarChart3 },
    { label: "Reports", href: "/dashboard/reports", icon: FileText },
    { label: "Settings", href: "/dashboard/settings", icon: Settings2 },
  ]},
];
function initials(value: string) {
  return value.split("@")[0].split(/[._-]/).filter(Boolean).slice(0,2).map((part) => part[0]?.toUpperCase()).join("") || "FT";
}

/** A stable, custom workspace navigation shared by desktop and mobile. */
export function AppSidebar({ user }: AppSidebarProps) {
  const pathname = usePathname();
  const { signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const handleSignOut = async () => {
    setSigningOut(true);
    try { await signOut(); } finally { setSigningOut(false); }
  };
  return (
    <>
      <button type="button" className="ft-mobile-menu" aria-label={open ? "Close navigation" : "Open navigation"} onClick={() => setOpen((value) => !value)}>
        {open ? <X size={17} /> : <Menu size={17} />}
      </button>
      {open && <button type="button" className="ft-mobile-overlay" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside className="ft-sidebar" data-open={open}>
        <Link href="/dashboard" className="ft-brand" onClick={() => setOpen(false)}>
          <span className="ft-brand-mark">FT</span>
          <span><span className="ft-brand-name block">FinTracker</span><span className="ft-brand-caption block">Financial intelligence</span></span>
        </Link>
        <nav aria-label="Primary navigation">
          {navigation.map((group) => <div className="ft-nav-group" key={group.label}>
            <div className="ft-nav-label">{group.label}</div>
            {group.items.map((item) => {
              const active = item.href === "/dashboard" ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
              const Icon = item.icon;
              return <Link key={item.href} href={item.href} className="ft-nav-link" data-active={active} aria-current={active ? "page" : undefined} onClick={() => setOpen(false)}>
                <Icon aria-hidden="true" /><span>{item.label}</span>{active && <ChevronRight className="ml-auto !h-3 !w-3 opacity-55" aria-hidden="true" />}
              </Link>;
            })}
          </div>)}
        </nav>
        <div className="ft-sidebar-spacer" />
        <div className="ft-sidebar-bottom">
          <div className="ft-user-row"><div className="ft-user-avatar">{initials(user.email)}</div><div className="min-w-0 flex-1"><div className="ft-user-name">{user.displayName || user.email.split("@")[0]}</div><div className="ft-user-email">{user.email}</div></div></div>
          <button type="button" className="ft-signout" onClick={handleSignOut} disabled={signingOut}><LogOut size={14} />{signingOut ? "Signing out…" : "Sign out"}</button>
          <div className="mt-4 flex items-center justify-between px-2 text-[9px] text-muted-foreground"><span>FINTRACKER / 01</span><CircleHelp size={12} /></div>
        </div>
      </aside>
    </>
  );
}
