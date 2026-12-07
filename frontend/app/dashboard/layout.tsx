"use client";

import type React from "react";
import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import AIAssistant from "@/components/dashboard/ai-assistant"
import { CurrencyDisplayProvider, CurrencyDisplayToggle } from "@/components/dashboard/currency-display-provider";

import { Loader2 } from "lucide-react";

/**
 * Dashboard Layout
 *
 * This layout protects every route under /dashboard.
 *
 * It reads the authentication state from the global AuthProvider.
 * Unauthenticated users are redirected to the sign-in page.
 */
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Redirect only after the provider finishes restoring the session.
  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/");
    }
  }, [isLoading, user, router]);

  const pageTitles: Record<string, string> = {
    "/dashboard": "Overview",
    "/dashboard/income": "Income",
    "/dashboard/expenses": "Expenses",
    "/dashboard/loans": "Loans",
    "/dashboard/payments": "Payments",
    "/dashboard/transfers": "Transfers",
    "/dashboard/history": "Activity",
    "/dashboard/analytics": "Analytics",
    "/dashboard/reports": "Reports",
    "/dashboard/settings": "Settings",
  };
  const pageTitle = pageTitles[pathname] ?? "Workspace";

  // Show a loading indicator while checking the backend session.
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  // Do not display protected dashboard content without a user.
  if (!user) {
    return null;
  }

  return (
    <CurrencyDisplayProvider userId={user.id}>
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar user={user} />

        <SidebarInset className="ft-workspace-inset min-w-0 flex-1">
          <div className="ft-workspace-frame flex min-h-screen min-w-0 flex-col">
            <header className="ft-utility-bar sticky top-0 z-30 flex h-[68px] shrink-0 items-center justify-between gap-4 px-5 md:px-8">
              <div className="flex min-w-0 items-center gap-4">
                <SidebarTrigger className="ft-shell-toggle" />
                <div className="min-w-0">
                  <div className="ft-utility-kicker">FINTRACKER / PERSONAL</div>
                  <div className="truncate text-[15px] font-semibold tracking-[-0.025em]">{pageTitle}</div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="ft-live-indicator hidden sm:inline-flex"><span />Account connected</span>
                <CurrencyDisplayToggle />
                <ThemeToggle />
              </div>
            </header>
            <main className="ft-page-stage min-w-0 flex-1 px-5 pb-10 pt-7 md:px-8 md:pt-9">
              <div key={pathname} className="ft-page-stage-inner mx-auto w-full" data-route-transition>
                {children}
              </div>
            </main>
          </div>
        </SidebarInset>
      </div>

      <AIAssistant />
    </SidebarProvider>
    </CurrencyDisplayProvider>
  );
}
