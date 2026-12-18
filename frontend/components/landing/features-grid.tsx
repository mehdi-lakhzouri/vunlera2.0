"use client"

/**
 * Everything else the console ships with.
 *
 * Cards cascade in through `<Stagger>`, each icon arriving with a rotate-in,
 * and lift + glow under the pointer via `<HoverLift>`.
 */

import * as React from "react"
import {
  BellRing,
  BookMarked,
  FileText,
  KeyRound,
  Search,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react"

import {
  HoverLift,
  Reveal,
  Stagger,
  StaggerItem,
} from "@/components/landing/motion-primitives"

interface Feature {
  icon: LucideIcon
  title: string
  body: string
}

const FEATURES: Feature[] = [
  {
    icon: FileText,
    title: "Reports that leave the building",
    body: "PDF and DOCX exports with retention windows and per-user concurrency limits, so a report run never starves the queue.",
  },
  {
    icon: Search,
    title: "Hybrid vector search",
    body: "Dense and sparse retrieval fused with reciprocal rank fusion across findings and the knowledge base — find the finding you half remember.",
  },
  {
    icon: BookMarked,
    title: "Live ZAP rule knowledge",
    body: "Rule metadata enriched from three allow-listed official hosts, commit-pinned, so a rule's meaning never silently drifts under you.",
  },
  {
    icon: BellRing,
    title: "Audit trail & notifications",
    body: "An append-only audit log plus in-app notifications: who approved what, when a scan turned, which verdict an analyst overrode.",
  },
  {
    icon: SlidersHorizontal,
    title: "Runtime configuration",
    body: "ZAP base URL and an encrypted API key, plus the post-scan AI toggle — changed from the admin UI, no redeploy.",
  },
  {
    icon: KeyRound,
    title: "Invitation-only onboarding",
    body: "Admin invites, a temporary password, a forced change and profile completion. Sessions use rotating refresh families.",
  },
]

export function FeaturesGrid() {
  return (
    <section className="relative py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        <Reveal direction="up" className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
            And the rest of the console
          </p>
          <h2 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            The unglamorous parts,{" "}
            <span className="brand-text-gradient">already built.</span>
          </h2>
        </Reveal>

        <Stagger
          className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
          step={0.07}
        >
          {FEATURES.map((feature) => (
            <StaggerItem key={feature.title} direction="up" className="h-full">
              <HoverLift className="h-full rounded-[1.5rem]" lift={7} scale={1.015}>
                {/* `isolate` keeps the -z-10 tint above this card's own
                    background instead of behind it. */}
                <article className="group/feature brand-hairline relative isolate h-full overflow-hidden rounded-[1.5rem] border border-border/60 bg-card p-6 transition-colors">
                  {/* Pointer-following tint, revealed on hover. */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_60%_at_50%_0%,color-mix(in_oklch,var(--brand-a)_14%,transparent),transparent_70%)] opacity-0 transition-opacity duration-500 group-hover/feature:opacity-100"
                  />
                  <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-border/60 bg-background text-[var(--brand-a)] transition-transform duration-500 group-hover/feature:-rotate-6 group-hover/feature:scale-110">
                    <feature.icon className="size-5" />
                  </span>
                  <h3 className="font-heading mt-5 text-base font-medium text-foreground">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {feature.body}
                  </p>
                </article>
              </HoverLift>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  )
}
