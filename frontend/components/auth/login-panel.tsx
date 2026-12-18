"use client"

/**
 * The form half of the split sign-in layout.
 *
 * The heading lives here rather than inside `<LoginForm>` so the complete card
 * can enter as one composed surface. The form still owns all validation,
 * submission and error handling.
 */

import * as React from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowLeft, Lock } from "lucide-react"

import { BrandMark } from "@/components/landing/brand-mark"
import { EASE, useMotionOK } from "@/components/landing/motion-primitives"
import { LoginForm } from "@/components/login-form"
import { LoginThemeToggle } from "@/components/login-theme-toggle"
import { PaletteSwitcher } from "@/components/palette-switcher"

export function LoginPanel() {
  const motionOK = useMotionOK()

  const zoomIn = {
    initial: motionOK ? { opacity: 0, scale: 0.94, y: 12 } : false,
    animate: { opacity: 1, scale: 1, y: 0 },
    transition: { duration: 0.72, ease: EASE },
  }

  return (
    <section className="relative flex flex-col px-5 py-6 sm:px-8 lg:px-10 xl:px-16">
      {/* A whisper of brand at the far corner, so the form side reads as part of
          the same surface as the showcase rather than a blank plate. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_50%_at_100%_100%,color-mix(in_oklch,var(--brand-b)_10%,transparent),transparent_70%)]"
      />
      {/* On small screens the showcase is hidden, so the wordmark moves here. */}
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/"
          aria-label="Vunlera — home"
          className="rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40 lg:invisible"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-2">
          <PaletteSwitcher className="size-10 border border-border/70 bg-card/80 shadow-sm backdrop-blur" />
          <LoginThemeToggle />
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center py-8 sm:py-10">
        <div className="w-full max-w-[26rem]">
          <motion.div
            {...zoomIn}
            className="brand-hairline relative overflow-hidden rounded-[2rem] border border-border/50 bg-card/80 p-6 shadow-[0_24px_70px_-34px_color-mix(in_oklch,var(--foreground)_35%,transparent)] backdrop-blur-xl sm:p-8 dark:bg-card/65"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[var(--brand-a)]/65 to-transparent"
            />

            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-[0.7rem] font-medium text-muted-foreground">
              <Lock className="size-3 text-[var(--brand-a)]" />
              Invitation-only access
            </span>

            <h1 className="font-heading mt-5 text-3xl font-semibold tracking-tight sm:text-[2rem]">
              Welcome <span className="brand-text-gradient">back.</span>
            </h1>

            <p className="mt-2.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Sign in to your secure workspace to pick up where the last scan
              left off.
            </p>

            <LoginForm showHeading={false} className="mt-7" />

            <div className="mt-6 border-t border-border/60 pt-5">
              <Link
                href="/"
                className="group inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
              >
                <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
                Back to home
              </Link>
            </div>
          </motion.div>

          <p className="mt-4 text-center text-[0.7rem] leading-relaxed text-muted-foreground">
            Protected by short-lived access tokens and rotating refresh
            families.
          </p>
        </div>
      </div>
    </section>
  )
}
