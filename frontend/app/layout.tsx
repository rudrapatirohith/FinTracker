import type React from "react";
import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";

import "./globals.css";
import "./experience-overrides.css";

import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/components/auth/auth-provider";

export const metadata: Metadata = {
  title: "FinTracker — See the Whole Picture",
  description:
    "Bring income, expenses, loans, payments and transfers into one clear personal finance workspace.",
};

/**
 * Root layout:
 *
 * This is a Server Component. It establishes the shared HTML document
 * and places the global providers around every route in the application.
 *
 * AuthProvider is a Client Component, but it can wrap the application
 * here so that client-side pages can consume the authentication context.
 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={GeistSans.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
