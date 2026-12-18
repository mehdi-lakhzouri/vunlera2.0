"use client"

import * as React from "react"
import {
  ThemeProvider as NextThemesProvider,
  useTheme as useNextTheme,
} from "next-themes"

/**
 * Two independent appearance dimensions:
 *  - `theme` (light / dark / system) — handled by next-themes via the `.dark`
 *    class on <html>.
 *  - `colorScheme` (amber / default / cobalt) — the palette, applied as a
 *    `data-palette` attribute on <html>. "amber" is the warm default look;
 *    "default" restores the neutral gray theme; "cobalt" adds the blue brand
 *    palette. All are defined in globals.css.
 *
 * `useTheme` exposes both so a single hook drives the Settings appearance UI.
 */

export type ColorScheme = "default" | "amber" | "cobalt"

const COLOR_SCHEME_KEY = "color-scheme"
const COLOR_SCHEME_CHANGE_EVENT = "color-scheme-change"
const DEFAULT_COLOR_SCHEME: ColorScheme = "amber"
const THEME_TRANSITION_DURATION_MS = 650
const THEME_TRANSITION_EASING = "cubic-bezier(0.16, 1, 0.3, 1)"

type ThemeTransitionSource =
  | Pick<MouseEvent, "clientX" | "clientY">
  | Pick<React.MouseEvent, "clientX" | "clientY">
  | Element

function isColorScheme(value: unknown): value is ColorScheme {
  return value === "amber" || value === "default" || value === "cobalt"
}

function getStoredColorScheme(): ColorScheme {
  if (typeof window === "undefined") return DEFAULT_COLOR_SCHEME

  try {
    const stored = window.localStorage.getItem(COLOR_SCHEME_KEY)
    return isColorScheme(stored) ? stored : DEFAULT_COLOR_SCHEME
  } catch {
    return DEFAULT_COLOR_SCHEME
  }
}

function subscribeColorScheme(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(COLOR_SCHEME_CHANGE_EVENT, callback)

  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(COLOR_SCHEME_CHANGE_EVENT, callback)
  }
}

function getTransitionOrigin(source?: ThemeTransitionSource) {
  if (source instanceof Element) {
    const rect = source.getBoundingClientRect()

    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    }
  }

  if (
    source &&
    "clientX" in source &&
    "clientY" in source &&
    Number.isFinite(source.clientX) &&
    Number.isFinite(source.clientY)
  ) {
    return { x: source.clientX, y: source.clientY }
  }

  return {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  }
}

function getSystemTheme() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light"
}

function resolveTheme(theme: string, systemTheme?: string, resolvedTheme?: string) {
  if (theme === "system") return systemTheme ?? resolvedTheme ?? getSystemTheme()
  return theme
}

function applyRootThemeClass(theme: string) {
  const root = document.documentElement

  root.classList.remove("light", "dark")
  if (theme === "light" || theme === "dark") {
    root.classList.add(theme)
    root.style.colorScheme = theme
  }
}

function applyTargetThemeVariables(element: HTMLElement, targetTheme: string) {
  const root = document.documentElement
  const previousClassName = root.className
  const previousColorScheme = root.style.colorScheme

  applyRootThemeClass(targetTheme)

  const targetStyles = window.getComputedStyle(root)
  for (let i = 0; i < targetStyles.length; i += 1) {
    const property = targetStyles.item(i)
    if (property.startsWith("--")) {
      element.style.setProperty(
        property,
        targetStyles.getPropertyValue(property),
      )
    }
  }

  element.style.colorScheme = targetTheme
  root.className = previousClassName
  if (previousColorScheme) {
    root.style.colorScheme = previousColorScheme
  } else {
    root.style.removeProperty("color-scheme")
  }
}

function runFallbackThemeTransition(
  updateTheme: () => void,
  source: ThemeTransitionSource | undefined,
  targetTheme: string,
) {
  const root = document.documentElement
  const { x, y } = getTransitionOrigin(source)
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  )
  const overlay = document.createElement("div")
  const bodyClone = document.body.cloneNode(true) as HTMLElement
  const palette = document.documentElement.getAttribute("data-palette")

  root.dataset.themeTransition = "active"
  overlay.setAttribute("aria-hidden", "true")
  overlay.setAttribute("data-theme-transition-fallback", "")
  overlay.className = `theme-transition-fallback-overlay ${targetTheme}`
  if (palette) overlay.setAttribute("data-palette", palette)
  applyTargetThemeVariables(overlay, targetTheme)
  overlay.style.setProperty("--theme-transition-x", `${x}px`)
  overlay.style.setProperty("--theme-transition-y", `${y}px`)
  overlay.style.setProperty("--theme-transition-radius", `${radius}px`)

  overlay.append(...Array.from(bodyClone.childNodes))
  document.body.appendChild(overlay)

  const animation = overlay.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)` },
      { clipPath: `circle(${radius}px at ${x}px ${y}px)` },
    ],
    {
      duration: THEME_TRANSITION_DURATION_MS,
      easing: THEME_TRANSITION_EASING,
      fill: "both",
    },
  )

  void animation.finished.finally(() => {
    updateTheme()
    delete root.dataset.themeTransition
    overlay.remove()
  })
}

function runThemeTransition(
  updateTheme: () => void,
  source: ThemeTransitionSource | undefined,
  targetTheme: string,
) {
  if (typeof window === "undefined") {
    updateTheme()
    return
  }

  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches
  const startViewTransition = document.startViewTransition?.bind(document)

  if (prefersReducedMotion) {
    updateTheme()
    return
  }

  if (document.documentElement.dataset.themeTransition === "active") {
    return
  }

  if (!startViewTransition) {
    runFallbackThemeTransition(updateTheme, source, targetTheme)
    return
  }

  const { x, y } = getTransitionOrigin(source)
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  )
  const root = document.documentElement
  const rootStyle = root.style
  let cleaned = false

  root.dataset.themeTransition = "active"
  rootStyle.setProperty("--theme-transition-x", `${x}px`)
  rootStyle.setProperty("--theme-transition-y", `${y}px`)
  rootStyle.setProperty("--theme-transition-radius", `${radius}px`)
  root.classList.add("theme-transitioning")

  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    delete root.dataset.themeTransition
    root.classList.remove("theme-transitioning")
    rootStyle.removeProperty("--theme-transition-x")
    rootStyle.removeProperty("--theme-transition-y")
    rootStyle.removeProperty("--theme-transition-radius")
  }

  const fallbackTimer = window.setTimeout(
    cleanup,
    THEME_TRANSITION_DURATION_MS + 120,
  )
  const transition = startViewTransition(() => {
    updateTheme()
  })

  void transition.finished.finally(() => {
    window.clearTimeout(fallbackTimer)
    cleanup()
  })
}

interface ColorSchemeContextValue {
  colorScheme: ColorScheme
  setColorScheme: (scheme: ColorScheme) => void
}

const ColorSchemeContext = React.createContext<ColorSchemeContextValue | null>(
  null,
)

function ColorSchemeProvider({ children }: { children: React.ReactNode }) {
  const colorScheme = React.useSyncExternalStore(
    subscribeColorScheme,
    getStoredColorScheme,
    () => DEFAULT_COLOR_SCHEME,
  )

  React.useEffect(() => {
    document.documentElement.setAttribute("data-palette", colorScheme)
  }, [colorScheme])

  const setColorScheme = React.useCallback((scheme: ColorScheme) => {
    document.documentElement.setAttribute("data-palette", scheme)
    try {
      window.localStorage.setItem(COLOR_SCHEME_KEY, scheme)
    } catch {
      // Persisting is best-effort.
    }
    window.dispatchEvent(new Event(COLOR_SCHEME_CHANGE_EVENT))
  }, [])

  const value = React.useMemo(
    () => ({ colorScheme, setColorScheme }),
    [colorScheme, setColorScheme],
  )

  return (
    <ColorSchemeContext.Provider value={value}>
      {children}
    </ColorSchemeContext.Provider>
  )
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
    >
      <ColorSchemeProvider>{children}</ColorSchemeProvider>
    </NextThemesProvider>
  )
}

export function useTheme() {
  const { theme, setTheme, resolvedTheme, systemTheme, themes } = useNextTheme()
  const colorSchemeContext = React.useContext(ColorSchemeContext)

  const setThemeWithTransition = React.useCallback(
    (nextTheme: string, source?: ThemeTransitionSource) => {
      const targetTheme = resolveTheme(nextTheme, systemTheme, resolvedTheme)

      runThemeTransition(() => {
        applyRootThemeClass(targetTheme)
        setTheme(nextTheme)
      }, source, targetTheme)
    },
    [resolvedTheme, setTheme, systemTheme],
  )

  if (!colorSchemeContext) {
    throw new Error("useTheme must be used within the ThemeProvider")
  }

  return {
    theme,
    setTheme: setThemeWithTransition,
    resolvedTheme,
    systemTheme,
    themes,
    colorScheme: colorSchemeContext.colorScheme,
    setColorScheme: colorSchemeContext.setColorScheme,
  }
}
