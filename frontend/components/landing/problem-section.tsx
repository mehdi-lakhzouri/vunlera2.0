"use client"

/**
 * The problem, stated with the corpus shape the repository actually measures:
 * a raw DAST run is mostly passive header noise whose impact was never
 * established. Left column fades in from the left, the chart from the right.
 */

import * as React from "react"
import { motion } from "framer-motion"
import { AlertTriangle, Clock, Repeat } from "lucide-react"

import { cn } from "@/lib/utils"
import {
  EASE,
  Reveal,
  useMotionOK,
  useScrollTrigger,
} from "@/components/landing/motion-primitives"

const PAINS = [
  {
    icon: Clock,
    title: "Triage eats the programme",
    body: "Separating real vulnerabilities from scanner noise is the dominant cost of running DAST — not the scanning itself.",
  },
  {
    icon: AlertTriangle,
    title: "“True positive” is doing a lot of work",
    body: "Most alerts a scanner marks as real are passive header findings whose security impact was never established on the target.",
  },
  {
    icon: Repeat,
    title: "Nothing is reproducible",
    body: "By the time an analyst opens an alert, the session is gone. There is no sealed exchange left to argue from.",
  },
]

const SPLIT = [
  {
    label: "True positives",
    count: 41,
    pct: 1.9,
    className: "bg-[var(--color-critical)]",
    text: "text-[var(--color-critical)]",
  },
  {
    label: "Needs review",
    count: 205,
    pct: 9.5,
    className: "bg-[var(--color-medium)]",
    text: "text-[var(--color-medium)]",
  },
  {
    label: "False positives",
    count: 1902,
    pct: 88.6,
    className: "bg-muted-foreground/35",
    text: "text-muted-foreground",
  },
]

export function ProblemSection() {
  const motionOK = useMotionOK()
  const { ref, inView } = useScrollTrigger({ amount: 0.3 })

  return (
    <section className="relative overflow-hidden py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 px-5 sm:px-6 lg:grid-cols-2 lg:gap-16">
        {/* ── Copy ───────────────────────────────────────────────────────── */}
        <Reveal direction="left">
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
            The problem
          </p>
          <h2 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            A raw scan is not a result.
            <br />
            It is a{" "}
            <span className="brand-text-gradient">backlog of maybes.</span>
          </h2>
          <p className="mt-5 max-w-xl leading-relaxed text-muted-foreground">
            Vunlera&rsquo;s own corpora sit in the 1,000&ndash;3,000 finding
            range. Handing that to an analyst is not a security programme, it is
            a queue. The fix is not a better scanner &mdash; it is proving what
            the scanner claimed.
          </p>

          <ul className="mt-9 space-y-5">
            {PAINS.map((pain, i) => (
              <Reveal
                key={pain.title}
                direction="left"
                delay={0.08 * (i + 1)}
                distance={22}
              >
                <li className="flex gap-4">
                  <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card text-muted-foreground">
                    <pain.icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {pain.title}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                      {pain.body}
                    </p>
                  </div>
                </li>
              </Reveal>
            ))}
          </ul>
        </Reveal>

        {/* ── Chart ──────────────────────────────────────────────────────── */}
        <Reveal direction="right" delay={0.1}>
          <div
            ref={ref}
            className="brand-glass brand-hairline relative overflow-hidden rounded-3xl border border-border/60 p-6 shadow-xl sm:p-8"
          >
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <p className="text-xs tracking-wide text-muted-foreground uppercase">
                  One scan · shop.acme.io
                </p>
                <p className="font-heading mt-1 text-3xl font-semibold tabular-nums">
                  2,148{" "}
                  <span className="text-base font-normal text-muted-foreground">
                    raw alerts
                  </span>
                </p>
              </div>
              <span className="rounded-full bg-[var(--brand-a)]/12 px-3 py-1 text-xs font-medium text-[var(--brand-a)]">
                after Vunlera
              </span>
            </div>

            {/* Stacked bar — each segment grows from zero on scroll-in. */}
            <div className="mt-7 flex h-4 w-full gap-1 overflow-hidden rounded-full bg-muted">
              {SPLIT.map((segment, i) => (
                <motion.div
                  key={segment.label}
                  className={cn("h-full rounded-full", segment.className)}
                  initial={{ width: motionOK ? "0%" : `${segment.pct}%` }}
                  animate={{ width: inView ? `${segment.pct}%` : "0%" }}
                  transition={{ duration: 1, delay: 0.12 * i, ease: EASE }}
                />
              ))}
            </div>

            <dl className="mt-7 space-y-3.5">
              {SPLIT.map((segment, i) => (
                <motion.div
                  key={segment.label}
                  className="flex items-center gap-3"
                  initial={motionOK ? { opacity: 0, x: 18 } : false}
                  animate={inView ? { opacity: 1, x: 0 } : { opacity: motionOK ? 0 : 1, x: motionOK ? 18 : 0 }}
                  transition={{ duration: 0.5, delay: 0.2 + 0.1 * i, ease: EASE }}
                >
                  <span
                    className={cn("size-2.5 shrink-0 rounded-full", segment.className)}
                  />
                  <dt className="text-sm text-muted-foreground">{segment.label}</dt>
                  <dd
                    className={cn(
                      "ml-auto font-mono text-sm font-semibold tabular-nums",
                      segment.text,
                    )}
                  >
                    {segment.count.toLocaleString("en-US")}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {segment.pct}%
                    </span>
                  </dd>
                </motion.div>
              ))}
            </dl>

            <p className="mt-7 border-t border-border/60 pt-5 text-xs leading-relaxed text-muted-foreground">
              Nine out of ten alerts are retired automatically &mdash; each with
              a written justification and the sealed exchange that supports it.
              Illustrative distribution of a passive-heavy corpus.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
