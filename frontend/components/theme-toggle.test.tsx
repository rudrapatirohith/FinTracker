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
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("offers light, dark and system modes and applies the selected mode", async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)

    await user.click(screen.getByRole("button", { name: "Change colour theme" }))
    await user.click(await screen.findByRole("menuitem", { name: "Dark" }))

    expect(setTheme).toHaveBeenCalledWith("dark")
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
