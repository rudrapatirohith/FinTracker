import type React from "react";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/components/auth/auth-provider";

const inter = Inter({ subsets:["latin"],display:"swap",variable:"--font-fintracker" });
export const metadata: Metadata = {
  title:{default:"FinTracker — Financial intelligence, in focus",template:"%s | FinTracker"},
  description:"A considered view of your money. Track income, expenses, loans, payments, and transfers in one secure workspace.",
  applicationName:"FinTracker",
};

/** Keep the root as a Server Component; auth and theme providers retain their existing responsibilities. */
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en" suppressHydrationWarning><body className={`${inter.variable} ${inter.className}`}>
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange><AuthProvider>{children}</AuthProvider></ThemeProvider>
  </body></html>;
}
