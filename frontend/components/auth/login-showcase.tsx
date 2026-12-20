"use client"

/**
 * The brand half of the split sign-in layout.
 *
 * Reuses the landing page's motion vocabulary so the two surfaces feel like one
 * product, down to the same typed verdict line.
 *
 * The proof carousel auto-advances through `AnimatePresence`. Under reduced
 * motion it stops advancing on its own but the dots still switch slides, so the
 * content stays reachable rather than being hidden.
 */

import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import {
  FileLock2,
  ScanSearch,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { AuthBackground } from "@/components/auth/auth-background"
import { BrandMark } from "@/components/landing/brand-mark"
import {
  EASE,
  Typewriter,
  useMotionOK,
} from "@/components/landing/motion-primitives"

const TYPED_PHRASES = [
  "a true positive.",
  "a false positive.",
  "evidence, not a guess.",
  "reproducible.",
]

interface Slide {
  icon: LucideIcon
  kicker: string
  title: string
  body: string
  metric: { value: string; label: string }
}

const SLIDES: Slide[] = [
  {
    icon: ScanSearch,
    kicker: "Two axes, not one",
    title: "Detection and impact are different questions.",
    body: "A deterministic verifier decides whether the scanner's claim is actually present in the bytes. A separate assessment decides whether it matters.",
    metric: { value: "12", label: "deterministic recipes" },
  },
  {
    icon: FileLock2,
    kicker: "Sealed evidence",
    title: "Every verdict ships with the bytes that justify it.",
    body: "The attack exchange, the negative control it was measured against, and a hash that proves neither has moved since capture.",
    metric: { value: "SHA-256", label: "canonical integrity" },
  },
  {
    icon: ShieldCheck,
    kicker: "Fail-closed",
    title: "The policy gate publishes. Never the model.",
    body: "Missing evidence, an unreachable AI service or a disagreeing critic all resolve to NEEDS REVIEW — never to a fabricated pass.",
    metric: { value: "0", label: "verdicts issued by a model" },
  },
]

const TRUST = ["Fail-closed by default", "SHA-256 sealed evidence", "Self-hosted LLM"]

const SLIDE_INTERVAL = 6500

export function LoginShowcase() {
  const motionOK = useMotionOK()
  const [index, setIndex] = React.useState(0)
  const [direction, setDirection] = React.useState(1)

  /* ── Carousel ───────────────────────────────────────────────────────── */
  React.useEffect(() => {
    if (!motionOK) return
    const timer = window.setInterval(() => {
      setDirection(1)
      setIndex((i) => (i + 1) % SLIDES.length)
    }, SLIDE_INTERVAL)
    return () => window.clearInterval(timer)
  }, [motionOK])

  const select = (next: number) => {
    setDirection(next > index ? 1 : -1)
    setIndex(next)
  }

  const slide = SLIDES[index]

  return (
    <section
      aria-label="Why Vunlera"
      className="relative isolate hidden flex-col justify-between overflow-hidden border-r border-border/60 bg-muted/25 p-10 lg:flex xl:p-14"
    >
      <AuthBackground />

      {/* ── Wordmark ─────────────────────────────────────────────────── */}
      <motion.a
        href="/"
        initial={motionOK ? { opacity: 0, y: -14 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE }}
        className="relative inline-flex w-fit rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        aria-label="Vunlera — home"
      >
        <BrandMark />
      </motion.a>

      {/* ── Headline + proof ─────────────────────────────────────────── */}
      <div className="relative max-w-lg">
        <motion.h2
          initial={motionOK ? { opacity: 0, y: 24 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.1, ease: EASE }}
          className="font-heading text-4xl leading-[1.08] font-semibold tracking-tight xl:text-5xl"
        >
          <span className="block">Scan the app.</span>
          <span className="brand-text-gradient block">Trust the verdict.</span>
        </motion.h2>

        <motion.p
          initial={motionOK ? { opacity: 0, y: 16 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2, ease: EASE }}
          className="font-mono mt-5 flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground"
        >
          <span className="text-foreground/70">every_finding.verdict →</span>
          <Typewriter
            words={TYPED_PHRASES}
            className="font-semibold text-[var(--brand-a)]"
          />
        </motion.p>

        {/* Proof carousel */}
        <motion.div
          initial={motionOK ? { opacity: 0, y: 22 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.3, ease: EASE }}
          className="mt-10"
        >
          <div className="brand-glass brand-hairline relative overflow-hidden rounded-3xl border border-border/60 p-6 shadow-xl">
            {/* Height is reserved by the tallest slide so the panel never jumps. */}
            <div className="relative min-h-[13.5rem] xl:min-h-[12.5rem]">
              <AnimatePresence mode="wait" custom={direction} initial={false}>
                <motion.div
                  key={slide.kicker}
                  custom={direction}
                  initial={
                    motionOK
                      ? { opacity: 0, x: direction * 28, filter: "blur(6px)" }
                      : false
                  }
                  animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                  exit={
                    motionOK
                      ? { opacity: 0, x: direction * -28, filter: "blur(6px)" }
                      : { opacity: 0 }
                  }
                  transition={{ duration: 0.42, ease: EASE }}
                  className="absolute inset-0"
                >
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-[var(--brand-a)]/12 text-[var(--brand-a)]">
                    <slide.icon className="size-5" />
                  </span>
                  <p className="mt-4 font-mono text-[0.65rem] font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
                    {slide.kicker}
                  </p>
                  <p className="font-heading mt-2 text-lg leading-snug font-medium text-balance">
                    {slide.title}
                  </p>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                    {slide.body}
                  </p>

                  <div className="mt-4 flex items-baseline gap-2 border-t border-border/60 pt-3.5">
                    <span className="font-mono text-sm font-semibold text-foreground">
                      {slide.metric.value}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {slide.metric.label}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Dots — real buttons, so the carousel is operable by keyboard. */}
          <div className="mt-5 flex items-center gap-2">
            {SLIDES.map((item, i) => (
              <button
                key={item.kicker}
                type="button"
                onClick={() => select(i)}
                aria-label={`Show: ${item.kicker}`}
                aria-current={i === index}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-500 outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  i === index
                    ? "w-8 bg-[var(--brand-a)]"
                    : "w-4 bg-border hover:bg-muted-foreground/50",
                )}
              />
            ))}
          </div>
        </motion.div>
      </div>

      {/* ── Trust row ────────────────────────────────────────────────── */}
      <motion.ul
        initial={motionOK ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.5 }}
        className="relative flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border/60 pt-6 text-xs text-muted-foreground"
      >
        {TRUST.map((item) => (
          <li key={item} className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-[var(--brand-a)]" />
            {item}
          </li>
        ))}
      </motion.ul>
    </section>
  )
}
