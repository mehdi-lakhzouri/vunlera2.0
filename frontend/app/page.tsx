import type { Metadata } from "next"

import { LandingNav } from "@/components/landing/landing-nav"
import { Hero } from "@/components/landing/hero"
import { StatsBand } from "@/components/landing/stats-band"
import { ProblemSection } from "@/components/landing/problem-section"
import { PipelineSection } from "@/components/landing/pipeline-section"
import { PlatformTabs } from "@/components/landing/platform-tabs"
import { EvidenceSection } from "@/components/landing/evidence-section"
import { FeaturesGrid } from "@/components/landing/features-grid"
import { FaqSection } from "@/components/landing/faq-section"
import { CtaSection } from "@/components/landing/cta-section"
import { LandingFooter } from "@/components/landing/landing-footer"

export const metadata: Metadata = {
  title: "Vunlera — Scan the app. Trust the verdict.",
  description:
    "Vunlera drives OWASP ZAP through a governed, auditable workflow, seals HTTP evidence for every finding, and qualifies each one as a true or false positive behind a deterministic policy gate.",
  openGraph: {
    title: "Vunlera — Smart Security Testing Module",
    description:
      "Governed OWASP ZAP scanning, sealed evidence bundles, and TP/FP qualification published by a deterministic policy gate — never by the model.",
    type: "website",
  },
}

/**
 * Marketing entry point.
 *
 * Server component: only the sections that animate opt into the client, so the
 * copy is in the initial HTML. The console lives behind `/dashboard`.
 */
export default function LandingPage() {
  return (
    <div className="relative flex min-h-svh w-full flex-col overflow-x-clip bg-background">
      {/* Skip link — the nav is fixed, so keyboard users need a way past it. */}
      <a
        href="#main"
        className="sr-only rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-100"
      >
        Skip to content
      </a>

      <LandingNav />

      <main id="main" className="flex-1">
        <Hero />
        <StatsBand />
        <ProblemSection />
        <PipelineSection />
        <PlatformTabs />
        <EvidenceSection />
        <FeaturesGrid />
        <FaqSection />
        <CtaSection />
      </main>

      <LandingFooter />
    </div>
  )
}
