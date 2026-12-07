import { act, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AnimatedCurrencyValue, AnimatedNumberValue } from "@/components/dashboard/animated-currency-value"

describe("AnimatedCurrencyValue", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("renders the exact final currency value for reduced-motion users", async () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    render(<AnimatedCurrencyValue value={1234.56} currency="USD" />)

    await waitFor(() => {
      expect(screen.getByText("$1,234.56")).toBeInTheDocument()
    })
  })

  it("counts a changed KPI value into its final formatted amount", () => {
    vi.useFakeTimers()
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    render(<AnimatedCurrencyValue value={100} currency="USD" duration={500} />)

    expect(screen.getByText("$0.00")).toBeInTheDocument()
    expect(screen.getByLabelText("$100.00")).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(screen.getByText("$100.00")).toBeInTheDocument()
  })

  it("animates from the displayed value when refreshed totals change", () => {
    vi.useFakeTimers()
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const { rerender } = render(<AnimatedCurrencyValue value={100} currency="USD" duration={500} />)
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(screen.getByText("$100.00")).toBeInTheDocument()

    rerender(<AnimatedCurrencyValue value={200} currency="USD" duration={500} />)
    expect(screen.getByText("$100.00")).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(screen.getByText("$200.00")).toBeInTheDocument()
  })

  it("counts integer record totals without currency formatting", () => {
    vi.useFakeTimers()
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    render(<AnimatedNumberValue value={1250} duration={500} />)

    expect(screen.getByText("0")).toBeInTheDocument()
    expect(screen.getByLabelText("1,250")).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(screen.getByText("1,250")).toBeInTheDocument()
  })

  it("switches currencies immediately without animating through a different unit", () => {
    vi.useFakeTimers()
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const { rerender } = render(<AnimatedCurrencyValue value={100} currency="USD" duration={500} />)
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(screen.getByText("$100.00")).toBeInTheDocument()

    rerender(<AnimatedCurrencyValue value={8300} currency="INR" duration={500} />)
    expect(screen.getByText(/₹8,300\.00/)).toBeInTheDocument()
  })

  it("resets immediately when the account scope changes", () => {
    vi.useFakeTimers()
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const { rerender } = render(
      <AnimatedCurrencyValue value={100} currency="USD" duration={500} resetKey="account-a:USD" />,
    )
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(screen.getByText("$100.00")).toBeInTheDocument()

    rerender(
      <AnimatedCurrencyValue value={25} currency="USD" duration={500} resetKey="account-b:USD" />,
    )
    expect(screen.getByText("$25.00")).toBeInTheDocument()
  })

  it("resets integer counts immediately when the account scope changes", () => {
    vi.useFakeTimers()
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const { rerender } = render(<AnimatedNumberValue value={12} duration={500} resetKey="account-a" />)
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(screen.getByText("12")).toBeInTheDocument()

    rerender(<AnimatedNumberValue value={3} duration={500} resetKey="account-b" />)
    expect(screen.getByText("3")).toBeInTheDocument()
  })

  it("formats INR values without changing their underlying amount", async () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    render(<AnimatedCurrencyValue value={250000} currency="INR" />)

    await waitFor(() => {
      expect(screen.getByText(/₹2,50,000\.00/)).toBeInTheDocument()
    })
  })
})
