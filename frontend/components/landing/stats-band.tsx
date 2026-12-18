"use client"

/**
 * Proof band: the shipped-surface metrics, then the stack that produces them.
 *
 * Two panels with deliberately different construction so they don't read as one
 * undifferentiated wall:
 *  - the metrics use a hairline grid (a 1px-gap grid over a border-coloured
 *    background) and reveal as a single block, so no cell slides across a seam;
 *  - the stack uses separate bordered cards, which can stagger in individually.
 *
 * Logo marks are neutral until hovered — sixteen brand colours at rest would
 * read as a rainbow and pull against the palette.
 */

import * as React from "react"
import { BotOff, Boxes, ListChecks, Radar, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { TECH_LOGOS, type TechSlug } from "@/components/landing/tech-logos"
import {
  CountUp,
  Reveal,
  Stagger,
  StaggerItem,
} from "@/components/landing/motion-primitives"

/* -------------------------------------------------------------------------- */
/*  Data                                                                      */
/* -------------------------------------------------------------------------- */

interface Stat {
  icon: LucideIcon
  to: number
  suffix?: string
  label: string
  hint: string
  /** The thesis stat — rendered in the brand gradient with a tinted cell. */
  accent?: boolean
}

const STATS: Stat[] = [
  {
    icon: Boxes,
    to: 20,
    label: "Platform modules",
    hint: "Governance, scanning, evidence, AI and reporting — shipped, not sketched.",
  },
  {
    icon: Radar,
    to: 3,
    label: "Discovery engines",
    hint: "Regular Spider, AJAX Spider and Client Spider, each configurable per scan.",
  },
  {
    icon: ListChecks,
    to: 12,
    label: "Deterministic recipes",
    hint: "Rule-specific verifiers that run at import time, before any model sees a finding.",
  },
  {
    icon: BotOff,
    to: 0,
    label: "Verdicts issued by a model",
    hint: "The policy gate publishes. Always. There is no code path that lets the LLM write one.",
    accent: true,
  },
]

interface StackGroup {
  label: string
  caption: string
  items: TechSlug[]
}

const STACK: StackGroup[] = [
  {
    label: "Scan engine",
    caption: "Drives the daemon and captures evidence",
    items: ["zap", "docker", "puppeteer", "nodedotjs"],
  },
  {
    label: "Console & API",
    caption: "The governed workflow analysts work in",
    items: ["nextdotjs", "react", "nestjs", "typescript"],
  },
  {
    label: "Data & queues",
    caption: "Findings, evidence bundles and job state",
    items: ["postgresql", "prisma", "redis", "qdrant"],
  },
  {
    label: "AI plane",
    caption: "Investigates, but never publishes",
    items: ["fastapi", "langgraph", "langchain", "ollama"],
  },
]

/* -------------------------------------------------------------------------- */
/*  Pieces                                                                    */
/* -------------------------------------------------------------------------- */

/** One official brand mark plus its name. */
function TechRow({ slug }: { slug: TechSlug }) {
  const logo = TECH_LOGOS[slug]

  return (
    <li
      className="tech-row -mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/70"
      style={{ "--logo-color": logo.hex } as React.CSSProperties}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="tech-mark size-4.5 shrink-0 fill-current"
      >
        <path d={logo.path} />
      </svg>
      <span className="text-sm text-foreground">{logo.title}</span>
    </li>
  )
}

/* -------------------------------------------------------------------------- */
/*  Section                                                                   */
/* -------------------------------------------------------------------------- */

export function StatsBand() {
  return (
    <section className="relative border-y border-border/60 bg-muted/25 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        {/* ── Header ───────────────────────────────────────────────────── */}
        <Reveal direction="up" className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
            By the numbers
          </p>
          <h2 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Twenty modules shipped.{" "}
            <span className="brand-text-gradient">Zero verdicts</span> written by
            a model.
          </h2>
          <p className="mt-5 leading-relaxed text-balance text-muted-foreground">
            The line between what a model suggests and what the platform
            publishes is enforced in code, not in a policy document. These are
            the parts that enforce it.
          </p>
        </Reveal>

        {/* ── Metrics ──────────────────────────────────────────────────── */}
        <Reveal direction="up" delay={0.08} className="mt-14">
          {/* Hairline grid: a 1px gap over the border colour draws every
              divider, at any breakpoint, without per-cell border juggling. */}
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-3xl border border-border/60 bg-border/60 sm:grid-cols-2 lg:grid-cols-4">
            {STATS.map((stat, i) => (
              <div
                key={stat.label}
                className={cn(
                  "relative flex flex-col bg-card p-6 sm:p-7",
                  stat.accent && "bg-[color-mix(in_oklch,var(--brand-a)_7%,var(--card))]",
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <span className="font-mono text-[0.7rem] font-medium tracking-[0.2em] text-muted-foreground">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span
                    className={cn(
                      "inline-flex size-9 items-center justify-center rounded-xl border",
                      stat.accent
                        ? "border-[var(--brand-a)]/25 bg-[var(--brand-a)]/12 text-[var(--brand-a)]"
                        : "border-border/60 bg-background text-muted-foreground",
                    )}
                  >
                    <stat.icon className="size-4" />
                  </span>
                </div>

                <p
                  className={cn(
                    "font-heading mt-7 text-5xl leading-none font-semibold tracking-tight tabular-nums",
                    stat.accent ? "brand-text-gradient" : "text-foreground",
                  )}
                >
                  <CountUp to={stat.to} suffix={stat.suffix} duration={1.5} />
                </p>

                <p className="mt-4 text-sm font-medium text-foreground">
                  {stat.label}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {stat.hint}
                </p>
              </div>
            ))}
          </div>
        </Reveal>

        {/* ── Stack ────────────────────────────────────────────────────── */}
        <div className="mt-16 sm:mt-20">
          <Reveal
            direction="up"
            className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-border/60 pb-5"
          >
            <div>
              <h3 className="font-heading text-xl font-medium tracking-tight">
                The stack
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Sixteen tools your security team already knows how to audit.
              </p>
            </div>
            <p className="font-mono text-[0.7rem] text-muted-foreground">
              hover a mark
            </p>
          </Reveal>

          <Stagger
            className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            step={0.08}
          >
            {STACK.map((group) => (
              <StaggerItem key={group.label} direction="up" className="h-full">
                <div className="h-full rounded-2xl border border-border/60 bg-card p-5">
                  <p className="font-mono text-[0.65rem] font-semibold tracking-[0.18em] text-[var(--brand-a)] uppercase">
                    {group.label}
                  </p>
                  {/* Two lines reserved: without it a one-line caption pulls
                      its divider 20px above its neighbours' and the four cards
                      stop reading as a row. */}
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:min-h-10">
                    {group.caption}
                  </p>
                  <ul className="mt-5 space-y-0.5 border-t border-border/60 pt-4">
                    {group.items.map((slug) => (
                      <TechRow key={slug} slug={slug} />
                    ))}
                  </ul>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </div>
    </section>
  )
}
