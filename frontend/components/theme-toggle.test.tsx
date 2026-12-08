import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const { setTheme } = vi.hoisted(() => ({ setTheme: vi.fn() }))
vi.mock("next-themes", () => ({ useTheme: () => ({ setTheme }) }))

import { ThemeToggle } from "@/components/theme-toggle"

describe("ThemeToggle appearance controls", () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.removeAttribute("data-accent")
    document.documentElement.classList.remove("dark")
    setTheme.mockClear()
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })
  })

  afterEach(() => {
    cleanup()
    document.querySelectorAll(".ft-theme-wipe").forEach((overlay) => overlay.remove())
    vi.unstubAllGlobals()
  })

  it("switches directly to dark mode and starts the curved reveal", async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)

    await user.click(screen.getByRole("button", { name: "Switch between light and dark mode" }))

    expect(setTheme).toHaveBeenCalledWith("dark")
    expect(document.querySelector(".ft-theme-wipe")?.getAttribute("data-direction")).toBe("forward")
  })

  it("reverses the curved reveal when switching back to light mode", async () => {
    document.documentElement.classList.add("dark")
    const user = userEvent.setup()
    render(<ThemeToggle />)

    await user.click(screen.getByRole("button", { name: "Switch between light and dark mode" }))

    expect(setTheme).toHaveBeenCalledWith("light")
    expect(document.querySelector(".ft-theme-wipe")?.getAttribute("data-direction")).toBe("reverse")
  })

  it("switches themes immediately when reduced motion is preferred", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    const user = userEvent.setup()
    render(<ThemeToggle />)

    await user.click(screen.getByRole("button", { name: "Switch between light and dark mode" }))

    expect(setTheme).toHaveBeenCalledWith("dark")
    expect(document.querySelector(".ft-theme-wipe")).not.toBeInTheDocument()
  })

  it("keeps the system appearance option available without the Light/Dark menu", async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)

    await user.click(await screen.findByRole("button", { name: "Use system appearance" }))

    expect(setTheme).toHaveBeenCalledWith("system")
  })

  it("persists the chosen accent palette and applies its root theme token", async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)

    await user.click(screen.getByRole("button", { name: "Choose accent colour" }))
    await user.click(await screen.findByRole("menuitem", { name: /Emerald/ }))

    expect(document.documentElement.dataset.accent).toBe("emerald")
    expect(window.localStorage.getItem("fintracker-accent-palette")).toBe("emerald")
  })

  it("restores a previously selected accent palette", async () => {
    window.localStorage.setItem("fintracker-accent-palette", "violet")
    render(<ThemeToggle />)

    await waitFor(() => {
      expect(document.documentElement.dataset.accent).toBe("violet")
    })
  })
})
