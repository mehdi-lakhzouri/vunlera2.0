"use client"

/**
 * FAQ.
 *
 * A hand-rolled accordion so the answer can animate its own height through
 * `AnimatePresence` — Radix's height variables cannot be interpolated by
 * Framer. Keyboard and screen-reader semantics are the standard
 * button + `aria-expanded` + labelled region pair.
 */

import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plus } from "lucide-react"

import { cn } from "@/lib/utils"
import { BrandButton } from "@/components/landing/brand-button"
import {
  EASE,
  Reveal,
  useMotionOK,
} from "@/components/landing/motion-primitives"

const FAQS = [
  {
    q: "Does the language model decide the verdict?",
    a: "No, and it structurally cannot. The LLM investigates and writes a justification, a critic model reviews that reasoning, and then a deterministic policy gate reads the evidence grade, the detection result and the critic's position to publish the verdict. Nothing the model returns is written to the verdict field directly.",
  },
  {
    q: "What happens when something goes wrong mid-qualification?",
    a: "It fails closed. Missing evidence, an unreachable AI service, a critic that disagrees, or an evidence bundle graded below B all resolve to NEEDS REVIEW. There is no path in the gate that turns a failure into a FALSE POSITIVE — the worst case is that a human looks at it.",
  },
  {
    q: "Which scanner is under the hood?",
    a: "OWASP ZAP, driven as a daemon through a phase state machine: one isolated session per scan, its own context, three discovery engines, passive rules, then active rules if the launch was approved for them. Alerts are imported and normalised into project-scoped findings.",
  },
  {
    q: "Does anything leave my network?",
    a: "The reasoning model is self-hosted — the qualification pipeline runs against a local Ollama instance, so evidence never goes to a third-party API. The single outbound path is the ZAP rule-knowledge enrichment, which fetches rule metadata from three allow-listed official hosts and nothing else.",
  },
  {
    q: "Can it be pointed at production?",
    a: "Targets are classified LOCAL through PROD, and an active scan will not start without a scope, a policy, a guardrail set and an approval bound to that specific launch intent. An approval cannot be replayed against a different launch, so nothing attacks a host because a form was submitted twice.",
  },
  {
    q: "What if an analyst disagrees with a verdict?",
    a: "That is a first-class action. Findings can be validated, marked as false positives or reopened, and the override is recorded in the audit log. Human confirmations outrank machine verdicts: a later automated pass will retract a stale machine result but leaves a human-confirmed one alone.",
  },
  {
    q: "Is authenticated scanning supported?",
    a: "Partially, and honestly labelled as such. Vunlera sets up ZAP contexts, users, session management and forced-user mode — but a scan is only reported as authenticated when ZAP's own auth counters prove a session was actually held. A crawl that quietly fell back to anonymous is never presented as authenticated.",
  },
  {
    q: "How do people get accounts?",
    a: "By invitation only. An administrator invites a user, who receives a temporary password, is forced to change it on first sign-in, and then completes their profile. Sessions use short-lived access tokens with rotating refresh families.",
  },
]

function FaqItem({
  faq,
  isOpen,
  onToggle,
  index,
}: {
  faq: (typeof FAQS)[number]
  isOpen: boolean
  onToggle: () => void
  index: number
}) {
  const motionOK = useMotionOK()
  const panelId = `faq-panel-${index}`
  const buttonId = `faq-trigger-${index}`

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border transition-colors duration-300",
        isOpen
          ? "border-[var(--brand-a)]/30 bg-card"
          : "border-border/60 bg-card/50 hover:border-border",
      )}
    >
      <h3>
        <button
          type="button"
          id={buttonId}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full items-start gap-4 p-5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset sm:p-6"
        >
          <span className="text-sm leading-relaxed font-medium text-balance text-foreground sm:text-base">
            {faq.q}
          </span>
          <motion.span
            aria-hidden
            animate={{ rotate: isOpen ? 45 : 0 }}
            transition={{ duration: 0.32, ease: EASE }}
            className={cn(
              "ml-auto inline-flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors",
              isOpen
                ? "border-transparent bg-[var(--brand-a)] text-primary-foreground"
                : "border-border/60 text-muted-foreground",
            )}
          >
            <Plus className="size-4" />
          </motion.span>
        </button>
      </h3>

      <AnimatePresence initial={false}>
        {isOpen ? (
          <motion.div
            key="panel"
            id={panelId}
            role="region"
            aria-labelledby={buttonId}
            initial={motionOK ? { height: 0, opacity: 0 } : { height: "auto" }}
            animate={{ height: "auto", opacity: 1 }}
            exit={motionOK ? { height: 0, opacity: 0 } : { opacity: 0 }}
            transition={{
              height: { duration: 0.36, ease: EASE },
              opacity: { duration: 0.24 },
            }}
            className="overflow-hidden"
          >
            <p className="px-5 pb-6 text-sm leading-relaxed text-muted-foreground sm:px-6 sm:pr-16">
              {faq.a}
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

export function FaqSection() {
  const [openIndex, setOpenIndex] = React.useState<number | null>(0)

  return (
    <section id="faq" className="relative scroll-mt-28 py-20 sm:py-28">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-96 bg-[radial-gradient(50%_50%_at_50%_100%,color-mix(in_oklch,var(--brand-b)_14%,transparent),transparent_70%)] blur-2xl"
      />

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-5 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <Reveal direction="left" className="lg:sticky lg:top-28 lg:self-start">
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
            FAQ
          </p>
          <h2 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            The questions a{" "}
            <span className="brand-text-gradient">security reviewer</span> asks
            first.
          </h2>
          <p className="mt-5 leading-relaxed text-muted-foreground">
            Short answers, and none of them are &ldquo;the AI handles it&rdquo;.
          </p>
          <BrandButton
            href="/login"
            variant="outline"
            size="md"
            shimmer={false}
            className="mt-7"
          >
            Still have a question? Sign in and ask
          </BrandButton>
        </Reveal>

        <Reveal direction="right" delay={0.1} className="space-y-3">
          {FAQS.map((faq, i) => (
            <FaqItem
              key={faq.q}
              faq={faq}
              index={i}
              isOpen={openIndex === i}
              onToggle={() => setOpenIndex(openIndex === i ? null : i)}
            />
          ))}
        </Reveal>
      </div>
    </section>
  )
}
