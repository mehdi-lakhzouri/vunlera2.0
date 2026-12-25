"use client"

/**
 * How it works — five stages joined by a decorative SVG spine that draws itself
 * with `pathLength` when the section scrolls into view. The horizontal spine is
 * used from `lg` up; below that a vertical rail takes over so the flow still
 * reads on a phone. Both are `aria-hidden`: the ordered list carries the
 * meaning, the line is ornament.
 */

import * as React from "react"
import { motion } from "framer-motion"
import {
  FileCheck2,
  Gavel,
  Radar,
  ScanSearch,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react"

import {
  DrawPath,
  EASE,
  Reveal,
  useMotionOK,
  useScrollTrigger,
} from "@/components/landing/motion-primitives"

interface Stage {
  icon: LucideIcon
  step: string
  title: string
  body: string
  tag: string
}

const STAGES: Stage[] = [
  {
    icon: Gavel,
    step: "01",
    title: "Govern",
    body: "Targets, approved scopes, testing periods and attack policies come first. An attacking scan cannot start without all four.",
    tag: "RBAC · audit log",
  },
  {
    icon: Radar,
    step: "02",
    title: "Discover & scan",
    body: "A phase state machine drives the ZAP daemon: isolated session, context, three discovery engines, passive then active rules.",
    tag: "OWASP ZAP",
  },
  {
    icon: ShieldCheck,
    step: "03",
    title: "Seal the evidence",
    body: "Baseline, negative control, attack and replay exchanges are captured while the session is still alive, redacted and hashed.",
    tag: "SHA-256",
  },
  {
    icon: ScanSearch,
    step: "04",
    title: "Qualify on two axes",
    body: "A deterministic verifier decides detection. A separate assessment decides impact. An LLM reasons alongside; a critic reviews it.",
    tag: "LangGraph · local LLM",
  },
  {
    icon: FileCheck2,
    step: "05",
    title: "Publish the verdict",
    body: "A deterministic policy gate — never the model — issues TRUE POSITIVE, FALSE POSITIVE or NEEDS REVIEW, with its justification.",
    tag: "fail-closed",
  },
]

export function PipelineSection() {
  const motionOK = useMotionOK()
  const { ref, inView } = useScrollTrigger({ amount: 0.15 })

  return (
    <section id="pipeline" className="relative scroll-mt-28 overflow-hidden py-20 sm:py-28">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-1/4 -z-10 h-96 bg-[radial-gradient(60%_50%_at_50%_50%,color-mix(in_oklch,var(--brand-b)_16%,transparent),transparent_70%)] blur-2xl"
      />

      <div ref={ref} className="mx-auto max-w-6xl px-5 sm:px-6">
        <Reveal direction="up" className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
            How it works
          </p>
          <h2 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            From a governed launch to a verdict you can{" "}
            <span className="brand-text-gradient">defend in a review.</span>
          </h2>
          <p className="mt-5 leading-relaxed text-balance text-muted-foreground">
            Five stages, each of which writes down what it did. Missing
            evidence, an unreachable AI service or a disagreeing critic all
            resolve to <em className="not-italic text-foreground">needs review</em> —
            never to a fabricated pass.
          </p>
        </Reveal>

        <div className="relative mt-16">
          {/* ── Desktop spine ────────────────────────────────────────────── */}
          <svg
            aria-hidden
            viewBox="0 0 1000 120"
            fill="none"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 -top-10 hidden h-28 w-full lg:block"
          >
            <defs>
              <linearGradient id="pipeline-spine" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="var(--brand-a)" stopOpacity="0.05" />
                <stop offset="45%" stopColor="var(--brand-a)" stopOpacity="0.45" />
                <stop offset="100%" stopColor="var(--brand-b)" stopOpacity="0.08" />
              </linearGradient>
            </defs>
            {/* A shallow wave: enough to read as a flow, not enough to compete
                with the stage cards it sits behind. */}
            <DrawPath
              inView={inView}
              d="M20 76 C 160 76, 180 44, 310 44 S 470 84, 600 84 S 800 40, 980 40"
              stroke="url(#pipeline-spine)"
              strokeWidth="1.5"
              strokeLinecap="round"
              drawDuration={2.2}
            />
          </svg>

          {/* ── Mobile rail ──────────────────────────────────────────────── */}
          <svg
            aria-hidden
            viewBox="0 0 4 1000"
            fill="none"
            preserveAspectRatio="none"
            className="pointer-events-none absolute top-0 bottom-0 left-[1.4rem] w-1 lg:hidden"
          >
            <DrawPath
              inView={inView}
              d="M2 0 L2 1000"
              stroke="var(--brand-a)"
              strokeWidth="2"
              strokeOpacity="0.28"
              strokeLinecap="round"
              drawDuration={2.4}
            />
          </svg>

          <ol className="relative grid grid-cols-1 gap-8 lg:grid-cols-5 lg:gap-4">
            {STAGES.map((stage, i) => (
              <motion.li
                key={stage.step}
                className="relative pl-16 lg:pl-0"
                initial={motionOK ? { opacity: 0, y: 30 } : false}
                animate={
                  inView
                    ? { opacity: 1, y: 0 }
                    : { opacity: motionOK ? 0 : 1, y: motionOK ? 30 : 0 }
                }
                transition={{ duration: 0.6, delay: 0.14 * i, ease: EASE }}
              >
                {/* Node marker */}
                <motion.span
                  className="absolute top-0 left-0 inline-flex size-11 items-center justify-center rounded-2xl border border-border/60 bg-card text-[var(--brand-a)] shadow-sm lg:relative lg:mb-5 lg:flex"
                  initial={motionOK ? { scale: 0.5, rotate: -25, opacity: 0 } : false}
                  animate={
                    inView
                      ? { scale: 1, rotate: 0, opacity: 1 }
                      : { scale: motionOK ? 0.5 : 1, rotate: motionOK ? -25 : 0, opacity: motionOK ? 0 : 1 }
                  }
                  transition={{
                    type: "spring",
                    stiffness: 320,
                    damping: 20,
                    delay: 0.14 * i + 0.1,
                  }}
                >
                  <stage.icon className="size-5" />
                </motion.span>

                <p className="font-mono text-[0.7rem] font-semibold tracking-[0.2em] text-muted-foreground">
                  {stage.step}
                </p>
                <h3 className="font-heading mt-1.5 text-base font-medium text-foreground">
                  {stage.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {stage.body}
                </p>
                <span className="mt-3 inline-flex rounded-full border border-border/60 bg-muted/50 px-2.5 py-1 font-mono text-[0.65rem] text-muted-foreground">
                  {stage.tag}
                </span>
              </motion.li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
