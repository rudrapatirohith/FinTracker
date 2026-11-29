"use client";

import type React from "react";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { Loader2 } from "lucide-react";

/** Protects dashboard routes while keeping the visual shell separate from page logic. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!isLoading && !user) router.replace("/"); }, [isLoading, user, router]);

  if (isLoading) return <div className="flex min-h-screen items-center justify-center bg-background"><div className="flex flex-col items-center gap-4 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin text-primary" /><span className="text-[10px] font-bold uppercase tracking-[.2em]">Restoring workspace</span></div></div>;
  if (!user) return null;

  return <div className="ft-layout">
    <AppSidebar user={user} />
    <div className="ft-main">
      <header className="ft-topbar">
        <div><div className="ft-topbar-kicker">Private financial workspace</div><div className="ft-topbar-date">Your money, with a clearer perspective.</div></div>
        <div className="ft-topbar-actions"><span className="hidden text-[10px] font-semibold text-muted-foreground sm:inline">{new Intl.DateTimeFormat("en-US",{weekday:"short",month:"short",day:"numeric"}).format(new Date())}</span><ThemeToggle /></div>
      </header>
      <main className="ft-page">{children}</main>
    </div>
  </div>;
}
