"use client"

/**
 * Evidence section.
 *
 * The "inspect the bundle" dialog is a hand-rolled `AnimatePresence` modal
 * rather than the console's Radix dialog, because the exit animation is the
 * point of the demo. It still does the boring things properly: Escape closes,
 * the backdrop closes, the body scroll is locked while open, focus moves into
 * the panel and returns to the trigger on close.
 */

import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FileLock2, GitCompareArrows, Hash, ShieldCheck, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { BrandButton } from "@/components/landing/brand-button"
import {
  EASE,
  Reveal,
  Stagger,
  StaggerItem,
  useMotionOK,
} from "@/components/landing/motion-primitives"

const GUARANTEES = [
  {
    icon: FileLock2,
    title: "Captured, not reconstructed",
    body: "Exchanges are pulled while the ZAP session is still alive. Nothing is re-issued later against a changed application.",
  },
  {
    icon: GitCompareArrows,
    title: "A negative control, always",
    body: "A payload response means nothing on its own. The bundle carries the control request it has to differ from.",
  },
  {
    icon: Hash,
    title: "Canonical and hashed",
    body: "Redact, canonicalise, SHA-256. Re-hash at any time to prove the bundle has not been edited since capture.",
  },
  {
    icon: ShieldCheck,
    title: "Graded before it counts",
    body: "A bundle graded below B can never support a published verdict — the finding falls through to human review.",
  },
]

const EXCHANGE = [
  { kind: "meta", text: "── exchange 2 of 4 · ATTACK ─────────────────" },
  { kind: "req", text: "GET /api/search?q=widget%27%20AND%201%3D1--" },
  { kind: "req", text: "Host: shop.acme.io" },
  { kind: "req", text: "Cookie: session=[REDACTED]" },
  { kind: "gap", text: "" },
  { kind: "res", text: "HTTP/1.1 200 OK · 41.2 KB · 214 ms" },
  { kind: "res", text: "Content-Type: application/json" },
  { kind: "diff", text: '{ "results": [ …124 rows… ] }' },
  { kind: "gap", text: "" },
  { kind: "meta", text: "── exchange 3 of 4 · NEGATIVE CONTROL ───────" },
  { kind: "req", text: "GET /api/search?q=widget%27%20AND%201%3D2--" },
  { kind: "res", text: "HTTP/1.1 200 OK · 0.4 KB · 191 ms" },
  { kind: "diffOut", text: '{ "results": [] }' },
  { kind: "gap", text: "" },
  { kind: "verdict", text: "→ differential proven · detection = CONFIRMED" },
] as const

const LINE_TONE: Record<string, string> = {
  meta: "text-muted-foreground/70",
  req: "text-foreground/80",
  res: "text-foreground/80",
  diff: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 -mx-2 px-2 rounded",
  diffOut:
    "bg-[var(--color-critical)]/10 text-[var(--color-critical)] -mx-2 px-2 rounded",
  verdict: "text-[var(--brand-a)] font-semibold",
  gap: "",
}

export function EvidenceSection() {
  const motionOK = useMotionOK()
  const [open, setOpen] = React.useState(false)
  // Captured on click rather than through a ref: BrandButton renders a motion
  // element and does not forward one.
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)

  // Escape to close + scroll lock, torn down together.
  React.useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    document.addEventListener("keydown", onKeyDown)
    panelRef.current?.focus()
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.body.style.overflow = previousOverflow
      triggerRef.current?.focus()
    }
  }, [open])

  return (
    <section
      id="evidence"
      className="relative scroll-mt-28 overflow-hidden border-y border-border/60 bg-muted/25 py-20 sm:py-28"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-14 px-5 sm:px-6 lg:grid-cols-2 lg:gap-16">
        <Reveal direction="up">
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
            Evidence
          </p>
          <h2 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Every verdict ships with the{" "}
            <span className="brand-text-gradient">bytes that justify it.</span>
          </h2>
          <p className="mt-5 max-w-xl leading-relaxed text-muted-foreground">
            An AI answer you cannot check is worth less than no answer at all.
            Vunlera stores the exchange, the control it was compared against, and
            a hash that proves neither has moved since.
          </p>

          <Stagger className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2" step={0.09}>
            {GUARANTEES.map((item) => (
              <StaggerItem key={item.title} direction="scale">
                <div className="h-full rounded-2xl border border-border/60 bg-card/70 p-5">
                  <span className="inline-flex size-9 items-center justify-center rounded-xl bg-[var(--brand-a)]/12 text-[var(--brand-a)]">
                    <item.icon className="size-4" />
                  </span>
                  <p className="mt-4 text-sm font-medium text-foreground">
                    {item.title}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {item.body}
                  </p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </Reveal>

        {/* ── Bundle preview ─────────────────────────────────────────────── */}
        <Reveal direction="right" delay={0.12}>
          <div className="brand-glass brand-hairline overflow-hidden rounded-3xl border border-border/60 shadow-xl">
            <div className="flex items-center gap-3 border-b border-border/60 px-5 py-4">
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[var(--brand-a)]/12 text-[var(--brand-a)]">
                <FileLock2 className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  Evidence bundle
                </p>
                <p className="font-mono truncate text-[0.7rem] text-muted-foreground">
                  finding f-8842 · 4 exchanges · grade A
                </p>
              </div>
              <span className="ml-auto shrink-0 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[0.65rem] font-medium text-emerald-600 dark:text-emerald-400">
                integrity ok
              </span>
            </div>

            <pre className="max-h-64 overflow-hidden px-5 py-4 font-mono text-[0.7rem] leading-relaxed [mask-image:linear-gradient(180deg,#000_58%,transparent)]">
              {EXCHANGE.slice(0, 9).map((line, i) => (
                <div key={i} className={cn(LINE_TONE[line.kind])}>
                  {line.text || " "}
                </div>
              ))}
            </pre>

            <div className="border-t border-border/60 p-4">
              <BrandButton
                variant="outline"
                size="sm"
                className="w-full"
                shimmer={false}
                onClick={(event) => {
                  triggerRef.current = event.currentTarget
                  setOpen(true)
                }}
              >
                Inspect the full bundle
              </BrandButton>
            </div>
          </div>
        </Reveal>
      </div>

      {/* ── Modal ────────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {open ? (
          <div className="fixed inset-0 z-100 flex items-center justify-center p-4 sm:p-6">
            <motion.div
              key="evidence-backdrop"
              initial={motionOK ? { opacity: 0 } : { opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-foreground/35 backdrop-blur-sm"
            />
            <motion.div
              key="evidence-panel"
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label="Evidence bundle for finding f-8842"
              tabIndex={-1}
              initial={
                motionOK ? { opacity: 0, scale: 0.94, y: 26 } : { opacity: 1 }
              }
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={motionOK ? { opacity: 0, scale: 0.96, y: 14 } : { opacity: 0 }}
              transition={{ duration: 0.32, ease: EASE }}
              className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border/60 bg-card shadow-2xl outline-none"
            >
              <div className="flex items-center gap-3 border-b border-border/60 px-5 py-4">
                <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[var(--brand-a)]/12 text-[var(--brand-a)]">
                  <GitCompareArrows className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">Sealed exchanges</p>
                  <p className="font-mono truncate text-[0.7rem] text-muted-foreground">
                    sha256 a41f7c2e…9c02 · captured 2026-08-19T09:14:22Z
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="ml-auto inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="overflow-y-auto px-5 py-4">
                <pre className="font-mono text-[0.72rem] leading-relaxed">
                  {EXCHANGE.map((line, i) => (
                    <motion.div
                      key={i}
                      className={cn(LINE_TONE[line.kind])}
                      initial={motionOK ? { opacity: 0, x: -8 } : false}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.02 * i + 0.1, duration: 0.28 }}
                    >
                      {line.text || " "}
                    </motion.div>
                  ))}
                </pre>
              </div>

              <p className="border-t border-border/60 bg-muted/40 px-5 py-3.5 text-xs leading-relaxed text-muted-foreground">
                Illustrative bundle. In the console this view also carries the
                replay exchange, the capture metadata and the per-exchange hash
                chain.
              </p>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>
    </section>
  )
}
