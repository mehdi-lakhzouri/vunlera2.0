"use client"

/**
 * Platform capabilities, one tab per plane of the product.
 *
 * The active pill is a shared-`layoutId` element so it slides between tabs, and
 * the panel swaps through `AnimatePresence` with `mode="wait"` — the outgoing
 * panel finishes leaving before the incoming one starts, which keeps the height
 * change from fighting the crossfade. `custom` carries the direction of travel
 * so panels slide the way you clicked.
 */

import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import {
  Check,
  Fingerprint,
  Gauge,
  Radar,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import {
  EASE,
  HoverLift,
  Reveal,
  useMotionOK,
} from "@/components/landing/motion-primitives"

interface Capability {
  id: string
  label: string
  icon: LucideIcon
  headline: string
  body: string
  points: string[]
  meta: { label: string; value: string }[]
}

const CAPABILITIES: Capability[] = [
  {
    id: "governance",
    label: "Governance",
    icon: ShieldCheck,
    headline: "Nothing attacks a host by accident.",
    body: "Every launchable thing is an entity with an owner, a lifecycle and an audit trail. Active scans additionally need a policy, a guardrail set and an approval bound to the specific launch intent.",
    points: [
      "Targets classified LOCAL → PROD, with allowed hosts and a reachability check",
      "Include / exclude scopes bound to every scan, with activate & archive states",
      "Intent-bound approvals — an approval cannot be replayed against another launch",
      "Project-scoped RBAC resolved in the service layer, plus an append-only audit log",
    ],
    meta: [
      { label: "Roles", value: "Admin · Pentester · Viewer" },
      { label: "Blocked without approval", value: "Active scans" },
    ],
  },
  {
    id: "discovery",
    label: "Discovery",
    icon: Radar,
    headline: "Three engines, because one never finds a modern app.",
    body: "The classic Spider handles the crawlable surface, the AJAX Spider drives a real browser, and the Client Spider reaches what only runs after hydration. Each persists what it found with an in-scope classification.",
    points: [
      "Regular Spider, AJAX Spider and Client Spider, individually configurable",
      "Discovered URLs stored per scan and marked in- or out-of-scope",
      "Authenticated crawling through ZAP contexts, users and forced-user mode",
      "Auth is only claimed when ZAP's own counters prove a session was held",
    ],
    meta: [
      { label: "Engines", value: "Spider · AJAX · Client" },
      { label: "Session isolation", value: "Per scan" },
    ],
  },
  {
    id: "evidence",
    label: "Evidence",
    icon: Fingerprint,
    headline: "Captured while the session is still alive.",
    body: "The moment a finding is normalised, the backend seals an integrity-hashed bundle of the exchanges that produced it. Analysts argue from bytes, not from a scanner's summary.",
    points: [
      "Baseline, negative control, attack and replay exchanges per finding",
      "Secrets redacted before storage, then canonicalised and SHA-256 hashed",
      "Bundles are graded — anything below grade B cannot support a published verdict",
      "Tamper-evident: re-hashing a bundle detects any later edit",
    ],
    meta: [
      { label: "Hash", value: "SHA-256, canonical" },
      { label: "Minimum grade", value: "B" },
    ],
  },
  {
    id: "qualification",
    label: "Qualification",
    icon: Gauge,
    headline: "Detection and impact are different questions.",
    body: "A deterministic verifier answers “is what the scanner reported actually present in the bytes?”. A separate assessment answers “given that, is it a security finding?”. Only then does a policy gate publish.",
    points: [
      "12 rule-specific deterministic recipes run at import time",
      "A LangGraph investigation reasons over the sealed evidence, locally hosted",
      "A critic model reviews the reasoning and can force a review",
      "The gate publishes TRUE POSITIVE, FALSE POSITIVE or NEEDS REVIEW — the model never does",
    ],
    meta: [
      { label: "Runs", value: "Post-scan, automatic" },
      { label: "On failure", value: "NEEDS REVIEW" },
    ],
  },
]

export function PlatformTabs() {
  const motionOK = useMotionOK()
  const [active, setActive] = React.useState(0)
  const [direction, setDirection] = React.useState(1)

  const select = (index: number) => {
    setDirection(index > active ? 1 : -1)
    setActive(index)
  }

  const capability = CAPABILITIES[active]

  return (
    <section id="platform" className="relative scroll-mt-28 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        <Reveal direction="up" className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
            The platform
          </p>
          <h2 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Four planes, one{" "}
            <span className="brand-text-gradient">auditable trail.</span>
          </h2>
        </Reveal>

        {/* ── Tab rail ─────────────────────────────────────────────────────── */}
        <Reveal direction="up" delay={0.1} className="mt-12">
          <div
            role="tablist"
            aria-label="Platform capabilities"
            className="brand-glass mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-border/60 p-1.5"
          >
            {CAPABILITIES.map((item, i) => {
              const isActive = i === active
              return (
                <button
                  key={item.id}
                  role="tab"
                  id={`platform-tab-${item.id}`}
                  aria-selected={isActive}
                  aria-controls={`platform-panel-${item.id}`}
                  onClick={() => select(i)}
                  className={cn(
                    // `isolate` is load-bearing: the pill sits at -z-10, and
                    // without a stacking context here it paints underneath the
                    // rail's own background instead of behind the label.
                    "relative isolate inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    isActive
                      ? "text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="platform-tab-pill"
                      aria-hidden
                      className="absolute inset-0 -z-10 rounded-full bg-[linear-gradient(105deg,var(--brand-a),var(--brand-c)_55%,var(--brand-b))]"
                      transition={{ type: "spring", stiffness: 340, damping: 30 }}
                    />
                  ) : null}
                  <item.icon className="size-4" />
                  {item.label}
                </button>
              )
            })}
          </div>
        </Reveal>

        {/* ── Panel ────────────────────────────────────────────────────────── */}
        <div className="mt-10">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={capability.id}
              role="tabpanel"
              id={`platform-panel-${capability.id}`}
              aria-labelledby={`platform-tab-${capability.id}`}
              custom={direction}
              initial={
                motionOK
                  ? { opacity: 0, x: direction * 36, filter: "blur(8px)" }
                  : false
              }
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              exit={
                motionOK
                  ? { opacity: 0, x: direction * -36, filter: "blur(8px)" }
                  : { opacity: 0 }
              }
              transition={{ duration: 0.38, ease: EASE }}
            >
              <HoverLift lift={3} scale={1.004} glow={false}>
                <div className="brand-glass brand-hairline grid grid-cols-1 gap-8 rounded-[1.75rem] border border-border/60 p-7 shadow-xl sm:p-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-12">
                  <div>
                    <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-[var(--brand-a)]/12 text-[var(--brand-a)]">
                      <capability.icon className="size-5" />
                    </span>
                    <h3 className="font-heading mt-5 text-xl font-medium tracking-tight text-balance sm:text-2xl">
                      {capability.headline}
                    </h3>
                    <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                      {capability.body}
                    </p>

                    <dl className="mt-7 grid grid-cols-2 gap-3">
                      {capability.meta.map((entry) => (
                        <div
                          key={entry.label}
                          className="rounded-2xl border border-border/60 bg-background/40 p-3.5"
                        >
                          <dt className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">
                            {entry.label}
                          </dt>
                          <dd className="mt-1 text-xs font-medium text-foreground">
                            {entry.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <ul className="space-y-4 lg:border-l lg:border-border/60 lg:pl-12">
                    {capability.points.map((point, i) => (
                      <motion.li
                        key={point}
                        className="flex gap-3 text-sm leading-relaxed text-muted-foreground"
                        initial={motionOK ? { opacity: 0, x: 16 } : false}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.08 * i + 0.12, duration: 0.4, ease: EASE }}
                      >
                        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand-a)]/12 text-[var(--brand-a)]">
                          <Check className="size-3" strokeWidth={3} />
                        </span>
                        {point}
                      </motion.li>
                    ))}
                  </ul>
                </div>
              </HoverLift>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  )
}
