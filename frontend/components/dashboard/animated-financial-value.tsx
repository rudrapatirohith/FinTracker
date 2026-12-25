"use client"

import { useEffect, useRef, useState } from "react"
import { formatCurrencyAmount } from "@/lib/utils"

type AnimatedFinancialValueProps = {
  value: number
  currency: string
  className?: string
  duration?: number
}

/** Animates only the presentation of an existing amount; the final value is always available to assistive technology. */
export function AnimatedFinancialValue({ value, currency, className, duration = 680 }: AnimatedFinancialValueProps) {
  const [displayedValue, setDisplayedValue] = useState(0)
  const displayedValueRef = useRef(0)

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)")
    let frame = 0
    if (motionPreference.matches || duration <= 0) {
      frame = window.requestAnimationFrame(() => {
        displayedValueRef.current = target
        setDisplayedValue(target)
      })
      return () => window.cancelAnimationFrame(frame)
    }

    const startValue = displayedValueRef.current
    const startTime = performance.now()
    const animate = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startTime) / duration))
      const eased = 1 - Math.pow(1 - progress, 3)
      const nextValue = progress === 1 ? target : startValue + (target - startValue) * eased
      displayedValueRef.current = nextValue
      setDisplayedValue(nextValue)
      if (progress < 1) frame = window.requestAnimationFrame(animate)
    }

    frame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(frame)
  }, [value, duration])

  const finalText = formatCurrencyAmount(Number.isFinite(value) ? value : 0, currency)
  return (
    <>
      <span className={className} aria-hidden="true">{formatCurrencyAmount(displayedValue, currency)}</span>
      <span className="sr-only">{finalText}</span>
    </>
  )
}
