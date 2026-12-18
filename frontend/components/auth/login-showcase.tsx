"use client"

/**
 * The brand half of the split sign-in layout.
 *
 * Reuses the landing page's motion vocabulary so the two surfaces feel like one
 * product: drifting blobs, a blueprint grid, seeded particles, a pointer-tracked
 * spotlight, `pathLength` circuit lines and the same typed verdict line.
 *
 * The proof carousel auto-advances through `AnimatePresence`. Under reduced
 * motion it stops advancing on its own but the dots still switch slides, so the
 * content stays reachable rather than being hidden.
 */

import * as React from "react"
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "framer-motion"
import {
  FileLock2,
  ScanSearch,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { BrandMark } from "@/components/landing/brand-mark"
import {
  DrawPath,
  EASE,
  Typewriter,
  useMotionOK,
} from "@/components/landing/motion-primitives"

/** Seeded so server and client agree — `Math.random()` would break hydration. */
const PARTICLES = (() => {
  let seed = 20260822
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  return Array.from({ length: 16 }, (_, i) => ({
    id: i,
    left: 6 + random() * 88,
    top: 8 + random() * 84,
    size: 2 + random() * 4,
    delay: random() * 8,
    duration: 7 + random() * 6,
  }))
})()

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

  /* ── Pointer-reactive spotlight ─────────────────────────────────────── */
  const pointerX = useMotionValue(50)
  const pointerY = useMotionValue(40)
  const smoothX = useSpring(pointerX, { stiffness: 55, damping: 20, mass: 0.6 })
  const smoothY = useSpring(pointerY, { stiffness: 55, damping: 20, mass: 0.6 })
  const spotlight = useMotionTemplate`radial-gradient(38rem 28rem at ${smoothX}% ${smoothY}%, color-mix(in oklch, var(--brand-a) 24%, transparent), transparent 70%)`

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!motionOK) return
      const rect = event.currentTarget.getBoundingClientRect()
      pointerX.set(((event.clientX - rect.left) / rect.width) * 100)
      pointerY.set(((event.clientY - rect.top) / rect.height) * 100)
    },
    [motionOK, pointerX, pointerY],
  )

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
      onPointerMove={handlePointerMove}
      aria-label="Why Vunlera"
      className="relative isolate hidden flex-col justify-between overflow-hidden border-r border-border/60 bg-muted/25 p-10 lg:flex xl:p-14"
    >
      {/* ── Backdrop ─────────────────────────────────────────────────── */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-30">
        <div className="animate-brand-blob absolute -top-32 -left-24 size-[32rem] rounded-full bg-[radial-gradient(circle_at_30%_30%,color-mix(in_oklch,var(--brand-a)_46%,transparent),transparent_66%)] blur-3xl" />
        <div
          className="animate-brand-blob absolute -right-32 bottom-[-14rem] size-[34rem] rounded-full bg-[radial-gradient(circle_at_60%_40%,color-mix(in_oklch,var(--brand-b)_40%,transparent),transparent_68%)] blur-3xl"
          style={{ animationDelay: "-9s" }}
        />
      </div>

      <motion.div
        aria-hidden
        style={{ backgroundImage: motionOK ? spotlight : undefined }}
        className="pointer-events-none absolute inset-0 -z-20"
      />
      <div aria-hidden className="brand-grid pointer-events-none absolute inset-0 -z-20" />

      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        {PARTICLES.map((particle) => (
          <span
            key={particle.id}
            className="animate-brand-float absolute rounded-full bg-[var(--brand-a)]"
            style={{
              left: `${particle.left}%`,
              top: `${particle.top}%`,
              width: particle.size,
              height: particle.size,
              animationDelay: `${particle.delay}s`,
              animationDuration: `${particle.duration}s`,
              opacity: 0.4,
            }}
          />
        ))}
      </div>

      {/* Circuit lines, drawn on mount. */}
      <svg
        aria-hidden
        viewBox="0 0 600 400"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-1/4 -z-10 h-64 w-full opacity-60"
      >
        <defs>
          <linearGradient id="login-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--brand-a)" stopOpacity="0" />
            <stop offset="50%" stopColor="var(--brand-a)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--brand-b)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <DrawPath
          d="M-20 120 C 140 120, 170 44, 320 44 S 500 190, 620 190"
          fill="none"
          stroke="url(#login-line)"
          strokeWidth="1.4"
          drawDuration={2.4}
          drawDelay={0.5}
        />
        <DrawPath
          d="M-20 300 C 160 300, 200 350, 360 350 S 520 250, 620 250"
          fill="none"
          stroke="url(#login-line)"
          strokeWidth="1.4"
          drawDuration={2.6}
          drawDelay={0.8}
        />
      </svg>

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
