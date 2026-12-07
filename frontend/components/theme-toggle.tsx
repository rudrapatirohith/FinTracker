"use client"

import { useEffect, useState } from "react"
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type AccentPalette = "blue" | "emerald" | "violet" | "amber"

const palettes: { id: AccentPalette; label: string; color: string }[] = [
  { id: "blue", label: "Cobalt", color: "#3978e8" },
  { id: "emerald", label: "Emerald", color: "#16866a" },
  { id: "violet", label: "Violet", color: "#8058d8" },
  { id: "amber", label: "Amber", color: "#b7791f" },
]

function applyPalette(palette: AccentPalette) {
  document.documentElement.dataset.accent = palette
  try {
    window.localStorage.setItem("fintracker-accent-palette", palette)
  } catch {
    // The selected palette still applies for this session when storage is unavailable.
  }
}

export function ThemeToggle() {
  const { setTheme } = useTheme()
  const [palette, setPalette] = useState<AccentPalette>("blue")

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("fintracker-accent-palette")
      if (saved && palettes.some((item) => item.id === saved)) {
        const next = saved as AccentPalette
        setPalette(next)
        applyPalette(next)
      } else {
        applyPalette("blue")
      }
    } catch {
      applyPalette("blue")
    }
  }, [])

  const changeTheme = (nextTheme: "light" | "dark" | "system") => {
    const root = document.documentElement
    const currentIsDark = root.classList.contains("dark")
    const nextIsDark = nextTheme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : nextTheme === "dark"

    if (currentIsDark === nextIsDark || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTheme(nextTheme)
      return
    }

    // Keep the outgoing theme above the incoming one, then reveal the new theme
    // with a broad curved sweep. The overlay is decorative and never captures input.
    const computed = getComputedStyle(root)
    const canvas = computed.getPropertyValue("--ft-canvas").trim()
    const overlay = document.createElement("div")
    overlay.className = "ft-theme-wipe"
    overlay.dataset.direction = currentIsDark ? "reverse" : "forward"
    overlay.setAttribute("aria-hidden", "true")
    overlay.style.backgroundColor = canvas ? `hsl(${canvas})` : getComputedStyle(document.body).backgroundColor
    document.body.appendChild(overlay)

    window.requestAnimationFrame(() => {
      setTheme(nextTheme)
      overlay.classList.add("is-running")
    })
    window.setTimeout(() => overlay.remove(), 820)
  }

  const selectPalette = (next: AccentPalette) => {
    setPalette(next)
    applyPalette(next)
  }

  return (
    <div className="flex items-center gap-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Choose accent colour" title="Accent colour">
            <Palette className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[.12em] text-muted-foreground">
            Accent colour
          </div>
          {palettes.map((item) => (
            <DropdownMenuItem key={item.id} onSelect={() => selectPalette(item.id)} className="gap-2.5">
              <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ backgroundColor: item.color }} />
              <span className="flex-1">{item.label}</span>
              {palette === item.id && <Check className="h-3.5 w-3.5" aria-label="Selected" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button
        variant="outline"
        size="icon"
        aria-label="Switch between light and dark mode"
        title="Switch light or dark mode"
        onClick={() => changeTheme(document.documentElement.classList.contains("dark") ? "light" : "dark")}
        className="ft-theme-icon-button"
      >
        <Sun className="h-[1.1rem] w-[1.1rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
        <Moon className="absolute h-[1.1rem] w-[1.1rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
      </Button>
      <Button
        variant="outline"
        size="icon"
        aria-label="Use system appearance"
        title="Use system appearance"
        onClick={() => changeTheme("system")}
        className="ft-theme-icon-button"
      >
        <Monitor className="h-4 w-4" />
      </Button>
    </div>
  )
}
