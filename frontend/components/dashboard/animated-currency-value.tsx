"use client"

import { useEffect, useRef, useState } from "react"
import { formatCurrencyAmount } from "@/lib/utils"

type AnimatedValueProps = {
  value: number
  duration?: number
  resetKey?: string | number
}

type AnimatedCurrencyValueProps = AnimatedValueProps & {
  currency: string
  className?: string
  resetKey?: string | number
}

function useAnimatedValue(value: number, duration: number, resetKey?: string | number) {
  const safeValue = Number.isFinite(value) ? value : 0
  const [displayedValue, setDisplayedValue] = useState(0)
  const currentValue = useRef(0)
  const currentResetKey = useRef(resetKey)

  useEffect(() => {
    const target = safeValue

    // Never interpolate between different display currencies or account scopes.
    // The old number and the new number may represent different units/owners.
    if (currentResetKey.current !== resetKey) {
      currentResetKey.current = resetKey
      currentValue.current = target
      setDisplayedValue(target)
      return
    }
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    let timeoutId: number | undefined

    if (motionQuery?.matches || duration <= 0 || currentValue.current === target) {
      currentValue.current = target
      setDisplayedValue(target)
      return
    }

    const startValue = currentValue.current
    const startTime = Date.now()

    const finishImmediately = () => {
      if (motionQuery?.matches) {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId)
        currentValue.current = target
        setDisplayedValue(target)
      }
    }

    const tick = () => {
      const progress = Math.min((Date.now() - startTime) / duration, 1)
      // Ease out quart: quick initial movement, gentle landing.
      const eased = 1 - Math.pow(1 - progress, 4)
      const nextValue = startValue + (target - startValue) * eased
      currentValue.current = progress === 1 ? target : nextValue
      setDisplayedValue(currentValue.current)

      if (progress < 1) {
        timeoutId = window.setTimeout(tick, 16)
      }
    }

    motionQuery?.addEventListener?.("change", finishImmediately)
    timeoutId = window.setTimeout(tick, 16)

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      motionQuery?.removeEventListener?.("change", finishImmediately)
    }
  }, [safeValue, duration, resetKey])

  return displayedValue
}

/**
 * Animates a financial KPI from its previous value to the latest real value.
 * Screen readers can read the current formatted value without live-announcement churn.
 * This component only animates presentation; it never calculates or converts money.
 */
export function AnimatedCurrencyValue({
  value,
  currency,
  duration = 620,
  className,
  resetKey = currency,
}: AnimatedCurrencyValueProps) {
  const finalValue = Number.isFinite(value) ? value : 0
  const displayedValue = useAnimatedValue(finalValue, duration, resetKey)

  return (
    <span className={["tabular-nums", className].filter(Boolean).join(" ")} data-animated-currency aria-label={formatCurrencyAmount(finalValue, currency)} aria-live="off">
      {formatCurrencyAmount(displayedValue, currency)}
    </span>
  )
}

/** Counts integer record totals with the same motion and accessibility rules. */
export function AnimatedNumberValue({ value, duration = 620, resetKey }: AnimatedValueProps) {
  const finalValue = Number.isFinite(value) ? value : 0
  const displayedValue = useAnimatedValue(finalValue, duration, resetKey)
  const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })

  return (
    <span className="tabular-nums" data-animated-number aria-label={formatter.format(finalValue)} aria-live="off">
      {formatter.format(displayedValue)}
    </span>
  )
}
