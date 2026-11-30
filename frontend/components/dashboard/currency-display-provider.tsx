"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { ArrowLeftRight } from "lucide-react"
import { Button } from "@/components/ui/button"

export type DisplayCurrency = "USD" | "INR"

type CurrencyDisplayContextValue = {
  displayCurrency: DisplayCurrency
  setDisplayCurrency: (currency: DisplayCurrency) => void
}

const CurrencyDisplayContext = createContext<CurrencyDisplayContextValue | null>(null)

/**
 * One display-currency preference shared by every dashboard workspace.
 * This changes presentation only; amounts and exchange rates in PostgreSQL
 * remain untouched. The preference is stored per signed-in user in this browser.
 */
export function CurrencyDisplayProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [displayCurrency, setDisplayCurrencyState] = useState<DisplayCurrency>("USD")
  const [hydrated, setHydrated] = useState(false)
  const storageKey = `fintracker:display-currency:${userId}`

  useEffect(() => {
    const saved = window.localStorage.getItem(storageKey)
    if (saved === "USD" || saved === "INR") setDisplayCurrencyState(saved)
    setHydrated(true)
  }, [storageKey])

  const setDisplayCurrency = useCallback((currency: DisplayCurrency) => {
    setDisplayCurrencyState(currency)
    window.localStorage.setItem(storageKey, currency)
  }, [storageKey])

  const value = useMemo(() => ({ displayCurrency, setDisplayCurrency }), [displayCurrency, setDisplayCurrency])

  // Avoid a flash of the default currency before the saved preference is restored.
  if (!hydrated) return <div className="contents">{children}</div>

  return <CurrencyDisplayContext.Provider value={value}>{children}</CurrencyDisplayContext.Provider>
}

export function useDisplayCurrency() {
  const context = useContext(CurrencyDisplayContext)
  if (!context) throw new Error("useDisplayCurrency must be used inside CurrencyDisplayProvider")
  return context
}

/** Compact, accessible USD/INR switch for the dashboard utility bar. */
export function CurrencyDisplayToggle() {
  const { displayCurrency, setDisplayCurrency } = useDisplayCurrency()
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/80 p-1" aria-label="Display currency">
      <Button
        type="button"
        size="sm"
        variant={displayCurrency === "USD" ? "default" : "ghost"}
        className="h-8 rounded-full px-3 text-xs font-semibold"
        aria-pressed={displayCurrency === "USD"}
        onClick={() => setDisplayCurrency("USD")}
      >
        $ USD
      </Button>
      <Button
        type="button"
        size="sm"
        variant={displayCurrency === "INR" ? "default" : "ghost"}
        className="h-8 rounded-full px-3 text-xs font-semibold"
        aria-pressed={displayCurrency === "INR"}
        onClick={() => setDisplayCurrency("INR")}
      >
        ₹ INR
      </Button>
      <ArrowLeftRight className="mr-1 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
    </div>
  )
}
