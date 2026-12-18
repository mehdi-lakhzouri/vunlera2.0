"use client"

/**
 * Vector wordmark for the marketing page.
 *
 * The console's `<DashboardLogo>` crops two ~900 KB PNGs whose offsets are tuned
 * for the sidebar; on a landing hero that costs real LCP and the dark-mode plate
 * shows through. This redraws the same identity — shield, checked V, signal arcs
 * and circuit node — as inline SVG: it inherits `currentColor` for the wordmark,
 * paints the mark from the active palette's brand ramp, and weighs nothing.
 */

import * as React from "react"

import { cn } from "@/lib/utils"

interface BrandMarkProps {
  className?: string
  /** Hide the wordmark and render the shield alone. */
  iconOnly?: boolean
}

export function BrandMark({ className, iconOnly = false }: BrandMarkProps) {
  const gradientId = React.useId()

  return (
    <span
      className={cn("inline-flex items-center gap-2.5 text-foreground", className)}
    >
      <svg
        viewBox="0 0 24 26"
        fill="none"
        aria-hidden
        className="size-8 shrink-0"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--brand-a)" />
            <stop offset="55%" stopColor="var(--brand-c)" />
            <stop offset="100%" stopColor="var(--brand-b)" />
          </linearGradient>
        </defs>

        {/* Shield */}
        <path
          d="M12 1.6 21.2 5v7.1c0 5.3-4 9.2-9.2 11-5.2-1.8-9.2-5.7-9.2-11V5Z"
          fill={`url(#${gradientId})`}
          fillOpacity="0.12"
          stroke={`url(#${gradientId})`}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />

        {/* Checked V */}
        <path
          d="M7.3 10.1 11.4 17l5.4-9.3"
          stroke={`url(#${gradientId})`}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Signal arcs + circuit node */}
        <path
          d="M9.9 8.2a3.4 3.4 0 0 1 4.6-1.1M8.6 6a5.9 5.9 0 0 1 7.9-1.9"
          stroke={`url(#${gradientId})`}
          strokeWidth="1.1"
          strokeLinecap="round"
          opacity="0.75"
        />
        <circle cx="18.7" cy="7.4" r="1.5" fill={`url(#${gradientId})`} />
      </svg>

      {iconOnly ? null : (
        <span className="font-heading text-lg leading-none font-semibold tracking-tight">
          Vunlera
          <span className="brand-text-gradient ml-1 font-semibold">IA</span>
        </span>
      )}
      <span className="sr-only">Vunlera IA</span>
    </span>
  )
}
