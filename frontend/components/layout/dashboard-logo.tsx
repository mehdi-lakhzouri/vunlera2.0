"use client"

import { useId } from "react"

import { useTheme } from "@/components/theme-provider"

const IMAGE_WIDTH = 1448
const IMAGE_HEIGHT = 1086

// Both sources use the same canvas, with the shield immediately left of the wordmark.
const WORDMARK_VIEW_BOX = "80 320 1320 438"
const SHIELD_VIEW_BOX = "80 320 378 438"

interface DashboardLogoProps {
  collapsed?: boolean
}

export function DashboardLogo({ collapsed = false }: DashboardLogoProps) {
  const { colorScheme } = useTheme()
  const id = useId()
  const alphaId = `${id}-alpha`
  const maskId = `${id}-artwork`
  const source = colorScheme === "cobalt" ? "logo1.png" : "logo2.png"
  const accent = "color-mix(in oklch, var(--primary) 80%, currentColor)"

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={collapsed ? SHIELD_VIEW_BOX : WORDMARK_VIEW_BOX}
      width={collapsed ? 32 : 144}
      height={collapsed ? 32 : 48}
      className="shrink-0"
    >
      <defs>
        <filter id={alphaId} colorInterpolationFilters="sRGB">
          {/* The checkerboard has a high red channel even in the colored PNG.
              Map those pixels to zero alpha and keep a ramp for the edges. */}
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.2 0 0 2 0"
          />
        </filter>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width={IMAGE_WIDTH}
          height={IMAGE_HEIGHT}
          style={{ maskType: "alpha" }}
        >
          <image
            href={`/branding/${source}`}
            width={IMAGE_WIDTH}
            height={IMAGE_HEIGHT}
            filter={`url(#${alphaId})`}
          />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        {/* Split the ink at the gaps between the shield, Vunlera and IA. */}
        <rect width="462" height={IMAGE_HEIGHT} style={{ fill: accent }} />
        <rect x="462" width="750" height={IMAGE_HEIGHT} fill="currentColor" />
        <rect x="1212" width="236" height={IMAGE_HEIGHT} style={{ fill: accent }} />
      </g>
    </svg>
  )
}
