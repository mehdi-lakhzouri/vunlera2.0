"use client"

/**
 * The hero's product artefact: a finding as the console actually renders it,
 * cycling between a published true positive and a published false positive so
 * the two-axis result reads at a glance.
 *
 * The swap is an `AnimatePresence` crossfade; a scan sweep and a pulsing status
 * ring run underneath on CSS loops.
 */

import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import {
  CheckCircle2,
  Fingerprint,
  Lock,
  ShieldAlert,
  ShieldX,
  Waves,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { useMotionOK } from "@/components/landing/motion-primitives"

type Axis = { label: string; value: string; tone: "pass" | "fail" | "warn" }

interface Sample {
  id: string
  rule: string
  title: string
  severity: string
  severityTone: string
  url: string
  detection: Axis
  impact: Axis
  verdict: "TRUE_POSITIVE" | "FALSE_POSITIVE"
  confidence: number
  rationale: string
  hash: string
}

const SAMPLES: Sample[] = [
  {
    id: "f-8842",
    rule: "40018",
    title: "SQL injection — boolean-based blind",
    severity: "HIGH",
    severityTone: "text-[var(--color-high)] bg-[var(--color-high)]/12",
    url: "https://shop.acme.io/api/search?q=",
    detection: { label: "Detection", value: "CONFIRMED", tone: "pass" },
    impact: { label: "Impact", value: "EXPLOITABLE", tone: "fail" },
    verdict: "TRUE_POSITIVE",
    confidence: 0.94,
    rationale:
      "Differential proven: the true-payload response differs from the negative control on 3 sealed exchanges.",
    hash: "a41f…9c02",
  },
  {
    id: "f-8843",
    rule: "10038",
    title: "Content Security Policy header not set",
    severity: "MEDIUM",
    severityTone: "text-[var(--color-medium)] bg-[var(--color-medium)]/12",
    url: "https://shop.acme.io/assets/app.js",
    detection: { label: "Detection", value: "CONFIRMED", tone: "pass" },
    impact: { label: "Impact", value: "NO IMPACT", tone: "warn" },
    verdict: "FALSE_POSITIVE",
    confidence: 0.89,
    rationale:
      "Header genuinely absent, but the response is a static JS asset with no HTML sink. No reachable attack path.",
    hash: "77be…1d4a",
  },
]

const AXIS_TONE: Record<Axis["tone"], string> = {
  pass: "text-emerald-600 dark:text-emerald-400",
  fail: "text-[var(--color-critical)]",
  warn: "text-muted-foreground",
}

export function VerdictCard() {
  const motionOK = useMotionOK()
  const [index, setIndex] = React.useState(0)
  const sample = SAMPLES[index]

  React.useEffect(() => {
    if (!motionOK) return
    const timer = window.setInterval(
      () => setIndex((i) => (i + 1) % SAMPLES.length),
      5200,
    )
    return () => window.clearInterval(timer)
  }, [motionOK])

  const isTruePositive = sample.verdict === "TRUE_POSITIVE"

  return (
    <div className="relative">
      {/* Ambient bloom behind the card. */}
      <div
        aria-hidden
        className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-[radial-gradient(60%_60%_at_50%_35%,color-mix(in_oklch,var(--brand-a)_28%,transparent),transparent_70%)] blur-2xl"
      />

      <div className="brand-glass brand-hairline relative overflow-hidden rounded-[1.75rem] border border-border/60 shadow-[0_40px_90px_-40px_color-mix(in_oklch,var(--foreground)_70%,transparent)]">
        {/* Scan sweep — a thin light bar travelling down the card. */}
        <div
          aria-hidden
          className="animate-brand-scan-sweep pointer-events-none absolute inset-x-0 top-0 h-24 bg-[linear-gradient(180deg,transparent,color-mix(in_oklch,var(--brand-a)_16%,transparent),transparent)]"
        />

        {/* Window chrome */}
        <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
          <div className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--color-critical)]/60" />
            <span className="size-2.5 rounded-full bg-[var(--color-medium)]/60" />
            <span className="size-2.5 rounded-full bg-emerald-500/60" />
          </div>
          <span className="font-mono ml-2 truncate text-[0.7rem] text-muted-foreground">
            vunlera / findings / {sample.id}
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[0.65rem] font-medium text-emerald-600 dark:text-emerald-400">
            <span className="relative flex size-1.5">
              <span className="animate-brand-pulse-ring absolute inline-flex size-full rounded-full bg-emerald-500" />
              <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
            </span>
            live
          </span>
        </div>

        <div className="p-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={sample.id}
              initial={motionOK ? { opacity: 0, y: 14, filter: "blur(6px)" } : false}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={motionOK ? { opacity: 0, y: -14, filter: "blur(6px)" } : undefined}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            >
              {/* Finding header */}
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl",
                    sample.severityTone,
                  )}
                >
                  <ShieldAlert className="size-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm leading-snug font-medium text-foreground">
                    {sample.title}
                  </p>
                  <p className="font-mono mt-1 truncate text-[0.7rem] text-muted-foreground">
                    zap:{sample.rule} · {sample.url}
                  </p>
                </div>
                <span
                  className={cn(
                    "ml-auto shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-semibold tracking-wide",
                    sample.severityTone,
                  )}
                >
                  {sample.severity}
                </span>
              </div>

              {/* Two-axis result */}
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                {[sample.detection, sample.impact].map((axis) => (
                  <div
                    key={axis.label}
                    className="rounded-2xl border border-border/60 bg-background/40 p-3"
                  >
                    <p className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">
                      {axis.label}
                    </p>
                    <p
                      className={cn(
                        "font-mono mt-1 text-xs font-semibold",
                        AXIS_TONE[axis.tone],
                      )}
                    >
                      {axis.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Verdict banner */}
              <div
                className={cn(
                  "mt-3 flex items-start gap-3 rounded-2xl border p-3.5",
                  isTruePositive
                    ? "border-[var(--color-critical)]/25 bg-[var(--color-critical)]/8"
                    : "border-emerald-500/25 bg-emerald-500/8",
                )}
              >
                {isTruePositive ? (
                  <ShieldX className="mt-0.5 size-4.5 shrink-0 text-[var(--color-critical)]" />
                ) : (
                  <CheckCircle2 className="mt-0.5 size-4.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <p
                      className={cn(
                        "font-mono text-xs font-semibold tracking-wide",
                        isTruePositive
                          ? "text-[var(--color-critical)]"
                          : "text-emerald-600 dark:text-emerald-400",
                      )}
                    >
                      {sample.verdict}
                    </p>
                    <span className="text-[0.65rem] text-muted-foreground">
                      confidence {sample.confidence.toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {sample.rationale}
                  </p>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Provenance footer — constant across samples */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/60 pt-3.5 text-[0.65rem] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="size-3" />
              Evidence sealed
            </span>
            <span className="font-mono inline-flex items-center gap-1.5">
              <Fingerprint className="size-3" />
              {sample.hash}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Waves className="size-3" />
              Gate: deterministic
            </span>
          </div>
        </div>
      </div>

      {/* Floating chip — the one-line thesis of the product. */}
      <motion.div
        aria-hidden
        animate={motionOK ? { y: [0, -9, 0] } : undefined}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        className="brand-glass absolute -bottom-12 left-1/2 hidden -translate-x-1/2 items-center gap-2 rounded-2xl border border-border/60 px-3.5 py-2.5 shadow-lg sm:flex lg:left-auto lg:-right-8 lg:translate-x-0"
      >
        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-[var(--brand-a)]/12 text-[var(--brand-a)]">
          <Lock className="size-3.5" />
        </span>
        <div className="leading-tight">
          <p className="text-[0.7rem] font-semibold text-foreground">
            0 verdicts by the model
          </p>
          <p className="text-[0.65rem] text-muted-foreground">
            Policy gate publishes, always
          </p>
        </div>
      </motion.div>
    </div>
  )
}
