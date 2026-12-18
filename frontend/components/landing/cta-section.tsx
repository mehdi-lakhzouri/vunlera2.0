"use client"

/**
 * Closing call to action — a gradient panel with a slowly rotating conic sheen
 * behind it and a pair of decorative arcs that draw themselves on scroll-in.
 */

import * as React from "react"
import { ArrowRight } from "lucide-react"

import { BrandButton } from "@/components/landing/brand-button"
import {
  DrawPath,
  Reveal,
  useScrollTrigger,
} from "@/components/landing/motion-primitives"

export function CtaSection() {
  const { ref, inView } = useScrollTrigger({ amount: 0.35 })

  return (
    <section id="get-started" className="relative scroll-mt-28 px-5 pb-20 sm:px-6 sm:pb-28">
      <Reveal direction="scale" amount={0.25}>
        {/* Outer glow — sits behind the panel so the colour reads on the page,
            not just inside the box. */}
        <div className="relative mx-auto max-w-5xl">
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-8 -z-10 rounded-[3rem] bg-[radial-gradient(60%_60%_at_50%_50%,color-mix(in_oklch,var(--brand-a)_22%,transparent),transparent_72%)] blur-2xl"
          />

          {/* 1.5px animated gradient rim: a rotating conic layer with the panel
              painted on top, inset by the rim width. */}
          <div
            ref={ref}
            className="relative isolate overflow-hidden rounded-[2rem] p-[1.5px]"
          >
            <div
              aria-hidden
              className="animate-brand-spin-slow absolute top-1/2 left-1/2 -z-10 aspect-square w-[150%] -translate-x-1/2 -translate-y-1/2 bg-[conic-gradient(from_0deg,var(--brand-a),color-mix(in_oklch,var(--brand-a)_12%,transparent)_22%,var(--brand-b)_48%,color-mix(in_oklch,var(--brand-b)_12%,transparent)_72%,var(--brand-a))]"
            />

            <div className="relative isolate overflow-hidden rounded-[calc(2rem-1.5px)] bg-background px-6 py-16 text-center sm:px-12 sm:py-20">
              <div aria-hidden className="brand-grid absolute inset-0 -z-10 opacity-70" />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 -top-1/3 -z-10 h-2/3 bg-[radial-gradient(50%_60%_at_50%_100%,color-mix(in_oklch,var(--brand-a)_16%,transparent),transparent_70%)]"
              />

              {/* Decorative arcs */}
              <svg
                aria-hidden
                viewBox="0 0 800 300"
                fill="none"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 -z-10 size-full opacity-50"
              >
                <DrawPath
                  inView={inView}
                  d="M-40 250 C 180 250, 220 96, 400 96 S 620 250, 840 250"
                  stroke="color-mix(in oklch, var(--brand-a) 30%, transparent)"
                  strokeWidth="1"
                  drawDuration={2}
                />
                <DrawPath
                  inView={inView}
                  d="M-40 210 C 200 210, 240 140, 400 140 S 600 210, 840 210"
                  stroke="color-mix(in oklch, var(--brand-b) 26%, transparent)"
                  strokeWidth="1"
                  drawDuration={2.2}
                  drawDelay={0.25}
                />
              </svg>

              <p className="font-mono text-xs tracking-[0.2em] text-muted-foreground uppercase">
                Smart Security Testing Module
              </p>
              <h2 className="font-heading mx-auto mt-5 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-[2.75rem] sm:leading-[1.1]">
                Stop shipping your analysts a{" "}
                <span className="brand-text-gradient">queue.</span> Ship them a{" "}
                <span className="brand-text-gradient">verdict.</span>
              </h2>
              <p className="mx-auto mt-6 max-w-xl leading-relaxed text-balance text-muted-foreground">
                Governed scanning, sealed evidence and a qualification pipeline
                that has to show its work — running on infrastructure you
                control.
              </p>

              <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
                <BrandButton href="/dashboard" size="lg">
                  Open the console
                  <ArrowRight className="size-4" />
                </BrandButton>
                <BrandButton
                  href="/login"
                  variant="outline"
                  size="lg"
                  shimmer={false}
                >
                  Sign in
                </BrandButton>
              </div>

              <p className="mt-7 text-xs text-muted-foreground">
                Invitation-only access · Ask an administrator for an invite
              </p>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  )
}
