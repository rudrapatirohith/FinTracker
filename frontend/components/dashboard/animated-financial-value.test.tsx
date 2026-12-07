import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AnimatedFinancialValue } from "@/components/dashboard/animated-financial-value"

describe("AnimatedFinancialValue", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("shows the exact final amount immediately when reduced motion is enabled", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }))

    render(<AnimatedFinancialValue value={1234.5} currency="USD" />)

    expect(screen.getByText("$1,234.50", { selector: ".sr-only" })).toBeInTheDocument()
  })

  it("keeps the exact final amount available to assistive technology during animation", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }))
    vi.stubGlobal("requestAnimationFrame", () => 1)
    vi.stubGlobal("cancelAnimationFrame", () => undefined)

    render(<AnimatedFinancialValue value={-42.75} currency="USD" />)

    expect(screen.getByText("-$42.75")).toHaveClass("sr-only")
  })

  it("animates to the exact target amount", () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal("matchMedia", () => ({ matches: false }))
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback)
      return frames.length
    })
    vi.stubGlobal("cancelAnimationFrame", () => undefined)

    const { container } = render(<AnimatedFinancialValue value={125.5} currency="USD" />)
    const animatedValue = container.querySelector('[aria-hidden="true"]')

    expect(animatedValue).toHaveTextContent("$0.00")
    act(() => frames.shift()?.(performance.now() + 1000))
    expect(animatedValue).toHaveTextContent("$125.50")
  })
})
