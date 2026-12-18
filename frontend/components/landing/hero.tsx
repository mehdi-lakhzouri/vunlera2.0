"use client"

/**
 * Hero.
 *
 * Four independent motion layers, composited back to front:
 *  1. blobs      — two large colour fields drifting on a long CSS loop;
 *  2. spotlight  — a radial highlight that follows the pointer through a spring;
 *  3. particles  — deterministic floating dots (seeded so SSR and the client
 *                  render identical markup);
 *  4. content    — headline, CTAs and the verdict card, each on its own
 *                  scroll-parallax rate so the section separates as you leave it.
 *
 * `useMotionOK()` collapses layers 2–4 to a static composition when the visitor
 * asks for reduced motion; the CSS loops in layer 1 are stopped by the media
 * query in `globals.css`.
 */

import * as React from "react"
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion"
import { ArrowRight, PlayCircle, ShieldCheck, Sparkles } from "lucide-react"

import { cn } from "@/lib/utils"
import { BrandButton } from "@/components/landing/brand-button"
import {
  DrawPath,
  Typewriter,
  useMotionOK,
} from "@/components/landing/motion-primitives"
import { VerdictCard } from "@/components/landing/verdict-card"

/**
 * Seeded so the server and the client agree on every particle position —
 * `Math.random()` here would trip a hydration mismatch.
 */
const PARTICLES = (() => {
  let seed = 20260822
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  return Array.from({ length: 22 }, (_, i) => ({
    id: i,
    left: 4 + random() * 92,
    top: 6 + random() * 86,
    size: 2 + random() * 4.5,
    delay: random() * 8,
    duration: 7 + random() * 7,
    depth: 0.4 + random() * 1.6,
  }))
})()

const TYPED_PHRASES = [
  "a true positive.",
  "a false positive.",
  "evidence, not a guess.",
  "reproducible.",
]

export function Hero() {
  const motionOK = useMotionOK()
  const sectionRef = React.useRef<HTMLElement>(null)

  /* ── Parallax ──────────────────────────────────────────────────────────── */
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  })
  const contentY = useTransform(scrollYProgress, [0, 1], [0, motionOK ? 90 : 0])
  const cardY = useTransform(scrollYProgress, [0, 1], [0, motionOK ? 190 : 0])
  const artY = useTransform(scrollYProgress, [0, 1], [0, motionOK ? -70 : 0])
  const fade = useTransform(scrollYProgress, [0, 0.85], [1, motionOK ? 0 : 1])

  /* ── Pointer-reactive background ───────────────────────────────────────── */
  const pointerX = useMotionValue(50)
  const pointerY = useMotionValue(38)
  const smoothX = useSpring(pointerX, { stiffness: 60, damping: 20, mass: 0.6 })
  const smoothY = useSpring(pointerY, { stiffness: 60, damping: 20, mass: 0.6 })

  const spotlight = useMotionTemplate`radial-gradient(52rem 32rem at ${smoothX}% ${smoothY}%, color-mix(in oklch, var(--brand-a) 22%, transparent), transparent 68%)`
  // The blob field drifts against the pointer for a shallow depth effect.
  const blobX = useTransform(smoothX, [0, 100], [26, -26])
  const blobY = useTransform(smoothY, [0, 100], [18, -18])

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!motionOK) return
      const rect = event.currentTarget.getBoundingClientRect()
      pointerX.set(((event.clientX - rect.left) / rect.width) * 100)
      pointerY.set(((event.clientY - rect.top) / rect.height) * 100)
    },
    [motionOK, pointerX, pointerY],
  )

  return (
    <section
      ref={sectionRef}
      onPointerMove={handlePointerMove}
      className="relative isolate overflow-hidden pt-32 pb-20 sm:pt-40 sm:pb-24 lg:pt-44"
    >
      {/* ── Layer 1 — drifting colour blobs ──────────────────────────────── */}
      <motion.div
        aria-hidden
        style={{ x: blobX, y: blobY }}
        className="pointer-events-none absolute inset-0 -z-30"
      >
        <div className="animate-brand-blob absolute -top-40 -left-24 size-[38rem] rounded-full bg-[radial-gradient(circle_at_30%_30%,color-mix(in_oklch,var(--brand-a)_46%,transparent),transparent_65%)] blur-3xl" />
        <div
          className="animate-brand-blob absolute -top-24 right-[-12rem] size-[42rem] rounded-full bg-[radial-gradient(circle_at_60%_40%,color-mix(in_oklch,var(--brand-b)_40%,transparent),transparent_66%)] blur-3xl"
          style={{ animationDelay: "-7s" }}
        />
        <div
          className="animate-brand-blob absolute bottom-[-16rem] left-1/3 size-[34rem] rounded-full bg-[radial-gradient(circle_at_50%_50%,color-mix(in_oklch,var(--brand-c)_34%,transparent),transparent_68%)] blur-3xl"
          style={{ animationDelay: "-14s" }}
        />
      </motion.div>

      {/* ── Layer 2 — pointer spotlight + blueprint grid ─────────────────── */}
      <motion.div
        aria-hidden
        style={{ backgroundImage: motionOK ? spotlight : undefined }}
        className="pointer-events-none absolute inset-0 -z-20"
      />
      <div aria-hidden className="brand-grid pointer-events-none absolute inset-0 -z-20" />

      {/* ── Layer 3 — floating particles ─────────────────────────────────── */}
      <motion.div
        aria-hidden
        style={{ y: artY }}
        className="pointer-events-none absolute inset-0 -z-10"
      >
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
              opacity: 0.45,
              filter: `blur(${particle.depth > 1.4 ? 1.4 : 0}px)`,
            }}
          />
        ))}
      </motion.div>

      {/* ── Decorative circuit lines, drawn with pathLength ──────────────── */}
      <svg
        aria-hidden
        viewBox="0 0 1200 600"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-24 -z-10 h-[32rem] w-full opacity-70"
      >
        <defs>
          <linearGradient id="hero-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--brand-a)" stopOpacity="0" />
            <stop offset="45%" stopColor="var(--brand-a)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--brand-b)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <DrawPath
          d="M-20 180 C 220 180, 260 96, 470 96 S 760 250, 1000 250 L 1240 250"
          fill="none"
          stroke="url(#hero-line)"
          strokeWidth="1.5"
          drawDuration={2.6}
          drawDelay={0.4}
        />
        <DrawPath
          d="M-20 420 C 260 420, 300 500, 560 500 S 900 372, 1240 372"
          fill="none"
          stroke="url(#hero-line)"
          strokeWidth="1.5"
          drawDuration={2.8}
          drawDelay={0.7}
        />
        <DrawPath
          d="M470 96 L 470 -40"
          fill="none"
          stroke="url(#hero-line)"
          strokeWidth="1.5"
          drawDuration={1.2}
          drawDelay={1.6}
        />
      </svg>

      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-16 px-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)] lg:gap-14">
        {/* ── Copy ───────────────────────────────────────────────────────── */}
        <motion.div style={{ y: contentY, opacity: fade }} className="max-w-2xl">
          <motion.a
            href="#pipeline"
            initial={motionOK ? { opacity: 0, y: -14 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="brand-glass group inline-flex items-center gap-2 rounded-full border border-border/70 py-1.5 pr-4 pl-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-a)]/12 px-2.5 py-1 text-[0.7rem] font-semibold tracking-wide text-[var(--brand-a)] uppercase">
              <Sparkles className="size-3" />
              New
            </span>
            Qualification pipeline v2 is live
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </motion.a>

          <motion.h1
            initial={motionOK ? { opacity: 0, y: 26 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="font-heading mt-6 text-4xl leading-[1.06] font-semibold tracking-tight sm:text-5xl lg:text-[3.15rem]"
          >
            {/* Each line balances on its own — a shared `text-balance` across a
                `<br>` leaves the second line with a one-word orphan. */}
            <span className="block text-balance">
              Your scanner found 2,000 alerts.
            </span>
            <span className="brand-text-gradient block text-balance">
              We tell you which 40 matter.
            </span>
          </motion.h1>

          {/* Typewriter line — the product promise, restated four ways. */}
          <motion.p
            initial={motionOK ? { opacity: 0, y: 18 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="font-mono mt-5 flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground sm:text-base"
          >
            <span className="text-foreground/70">every_finding.verdict →</span>
            <Typewriter
              words={TYPED_PHRASES}
              className="font-semibold text-[var(--brand-a)]"
            />
          </motion.p>

          <motion.p
            initial={motionOK ? { opacity: 0, y: 18 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg"
          >
            Vunlera drives <strong className="font-medium text-foreground">OWASP ZAP</strong>{" "}
            through a governed, fully auditable workflow — then proves each
            finding against a sealed HTTP evidence bundle. A deterministic policy
            gate issues the verdict.{" "}
            <strong className="font-medium text-foreground">Never the model.</strong>
          </motion.p>

          <motion.div
            initial={motionOK ? { opacity: 0, y: 18 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <BrandButton href="/dashboard" size="lg">
              Open the console
              <ArrowRight className="size-4" />
            </BrandButton>
            <BrandButton href="#pipeline" variant="glass" size="lg" shimmer={false}>
              <PlayCircle className="size-4" />
              See the pipeline
            </BrandButton>
          </motion.div>

          <motion.ul
            initial={motionOK ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.5 }}
            className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground"
          >
            {[
              "Fail-closed by default",
              "SHA-256 sealed evidence",
              "Self-hosted LLM",
            ].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-[var(--brand-a)]" />
                {item}
              </li>
            ))}
          </motion.ul>
        </motion.div>

        {/* ── Verdict card ───────────────────────────────────────────────── */}
        {/* Two wrappers on purpose: a `style` motion value and an `animate`
            target cannot both own `y`, so parallax and entrance are split. */}
        <motion.div
          style={{ y: cardY, opacity: fade }}
          className={cn("relative mx-auto w-full max-w-md lg:max-w-none")}
        >
          <motion.div
            initial={motionOK ? { opacity: 0, y: 46, rotate: 2.5, scale: 0.95 } : false}
            animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
            transition={{ duration: 0.95, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <VerdictCard />
          </motion.div>
        </motion.div>
      </div>
    </section>
  )
}
