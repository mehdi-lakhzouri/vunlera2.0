"use client"

/**
 * Glass navigation bar.
 *
 * Sits transparent over the hero, then condenses into a frosted, bordered pill
 * once the page is scrolled. The active section indicator is a shared
 * `layoutId` element, so it slides between links instead of cutting.
 * The mobile sheet enters and leaves through `AnimatePresence`.
 */

import * as React from "react"
import Link from "next/link"
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
} from "framer-motion"
import { Menu, Moon, Sun, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { useTheme } from "@/components/theme-provider"
import { PaletteSwitcher } from "@/components/palette-switcher"
import { BrandMark } from "@/components/landing/brand-mark"
import { BrandButton } from "@/components/landing/brand-button"
import { useMotionOK } from "@/components/landing/motion-primitives"

const NAV_LINKS = [
  { href: "#platform", label: "Platform" },
  { href: "#pipeline", label: "How it works" },
  { href: "#evidence", label: "Evidence" },
  { href: "#faq", label: "FAQ" },
] as const

/** Highlights the nav link whose section currently owns the viewport. */
function useActiveSection(ids: readonly string[]) {
  const [active, setActive] = React.useState<string | null>(null)

  React.useEffect(() => {
    const sections = ids
      .map((id) => document.getElementById(id.replace("#", "")))
      .filter((el): el is HTMLElement => el !== null)
    if (sections.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (visible) setActive(`#${visible.target.id}`)
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: [0, 0.25, 0.5, 1] },
    )

    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [ids])

  return active
}

export function LandingNav() {
  const motionOK = useMotionOK()
  const { resolvedTheme, setTheme } = useTheme()
  const { scrollY, scrollYProgress } = useScroll()
  // Spring-damped so the bar glides instead of tracking every wheel tick.
  const progress = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 26,
    restDelta: 0.001,
  })
  const [condensed, setCondensed] = React.useState(false)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const toggleRef = React.useRef<HTMLButtonElement>(null)
  const active = useActiveSection(NAV_LINKS.map((link) => link.href))
  const isDark = resolvedTheme === "dark"

  useMotionValueEvent(scrollY, "change", (latest) => {
    setCondensed(latest > 24)
  })

  // Close the mobile sheet when the viewport grows past the breakpoint.
  React.useEffect(() => {
    if (!menuOpen) return
    const media = window.matchMedia("(min-width: 768px)")
    const close = () => media.matches && setMenuOpen(false)
    media.addEventListener("change", close)
    return () => media.removeEventListener("change", close)
  }, [menuOpen])

  return (
    <motion.header
      initial={motionOK ? { y: -72, opacity: 0 } : false}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
      className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 sm:pt-4"
    >
      {/* Reading progress — anchored to the very top edge, above the pill. */}
      <motion.div
        aria-hidden
        style={{ scaleX: progress }}
        className="absolute inset-x-0 top-0 h-0.5 origin-left bg-[linear-gradient(90deg,var(--brand-a),var(--brand-c),var(--brand-b))]"
      />

      <nav
        aria-label="Main"
        className={cn(
          "mx-auto flex h-16 max-w-6xl items-center gap-3 rounded-full px-3 transition-all duration-500 sm:px-4",
          condensed
            ? "brand-glass border border-border/60 shadow-[0_12px_44px_-24px_color-mix(in_oklch,var(--foreground)_60%,transparent)]"
            : "border border-transparent bg-transparent",
        )}
      >
        <Link
          href="/"
          className="flex shrink-0 items-center rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          aria-label="Vunlera — home"
        >
          <BrandMark />
        </Link>

        <div className="relative mx-auto hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => {
            const isActive = active === link.href
            return (
              <a
                key={link.href}
                href={link.href}
                className={cn(
                  // See platform-tabs: `isolate` keeps the -z-10 pill visible
                  // regardless of which ancestor owns the stacking context.
                  "relative isolate rounded-full px-3.5 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  isActive
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {isActive ? (
                  <motion.span
                    layoutId="landing-nav-pill"
                    aria-hidden
                    className="absolute inset-0 -z-10 rounded-full bg-muted"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                ) : null}
                {link.label}
              </a>
            )
          })}
        </div>

        <div className="ml-auto flex items-center gap-1.5 md:ml-0">
          <PaletteSwitcher className="hidden size-9 sm:inline-flex" />

          <button
            ref={toggleRef}
            type="button"
            onClick={() =>
              setTheme(isDark ? "light" : "dark", toggleRef.current ?? undefined)
            }
            aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
            className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={isDark ? "moon" : "sun"}
                initial={motionOK ? { opacity: 0, rotate: -70, scale: 0.6 } : false}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={motionOK ? { opacity: 0, rotate: 70, scale: 0.6 } : undefined}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex"
              >
                {isDark ? <Moon className="size-4" /> : <Sun className="size-4" />}
              </motion.span>
            </AnimatePresence>
          </button>

          <BrandButton
            href="/login"
            variant="ghost"
            size="sm"
            shimmer={false}
            className="hidden lg:inline-flex"
          >
            Sign in
          </BrandButton>

          <BrandButton href="/dashboard" size="sm" className="hidden sm:inline-flex">
            Open the console
          </BrandButton>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            className="inline-flex size-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none md:hidden"
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {menuOpen ? (
          <motion.div
            key="mobile-menu"
            initial={motionOK ? { opacity: 0, y: -12, scale: 0.97 } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={motionOK ? { opacity: 0, y: -12, scale: 0.97 } : { opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            // Nearly opaque, not `brand-glass`: this panel sits over the hero
            // artwork, and a 60%-translucent surface makes the links unreadable.
            className="mx-auto mt-2 max-w-6xl origin-top rounded-3xl border border-border/60 bg-popover/97 p-3 shadow-2xl backdrop-blur-xl md:hidden"
          >
            <ul className="flex flex-col">
              {NAV_LINKS.map((link, i) => (
                <motion.li
                  key={link.href}
                  initial={motionOK ? { opacity: 0, x: -12 } : false}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.04 * i + 0.05, duration: 0.3 }}
                >
                  <a
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-2xl px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    {link.label}
                  </a>
                </motion.li>
              ))}
            </ul>
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
              <BrandButton href="/login" variant="outline" size="sm" shimmer={false}>
                Sign in
              </BrandButton>
              <BrandButton href="/dashboard" size="sm">
                Open the console
              </BrandButton>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.header>
  )
}
