"use client"

import * as React from "react"
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "framer-motion"

import { DrawPath, useMotionOK } from "@/components/landing/motion-primitives"

/** Seeded so server and client agree — `Math.random()` would break hydration. */
const PARTICLES = (() => {
  let seed = 20260822
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  return Array.from({ length: 16 }, (_, i) => ({
    id: i,
    left: 6 + random() * 88,
    top: 8 + random() * 84,
    size: 2 + random() * 4,
    delay: random() * 8,
    duration: 7 + random() * 6,
  }))
})()

/**
 * The backdrop of every sign-in page: drifting blobs, blueprint grid, seeded
 * particles, circuit lines and a spotlight that follows the pointer. Colours come
 * from the active palette, so it follows the theme. Put it in a `relative isolate
 * overflow-hidden` parent.
 */
export function AuthBackground() {
  const motionOK = useMotionOK()
  const ref = React.useRef<HTMLDivElement>(null)
  const lineId = React.useId()

  const pointerX = useMotionValue(50)
  const pointerY = useMotionValue(40)
  const smoothX = useSpring(pointerX, { stiffness: 55, damping: 20, mass: 0.6 })
  const smoothY = useSpring(pointerY, { stiffness: 55, damping: 20, mass: 0.6 })
  const spotlight = useMotionTemplate`radial-gradient(38rem 28rem at ${smoothX}% ${smoothY}%, color-mix(in oklch, var(--brand-a) 24%, transparent), transparent 70%)`

  React.useEffect(() => {
    const parent = ref.current?.parentElement
    if (!motionOK || !parent) return
    const follow = (event: PointerEvent) => {
      const rect = parent.getBoundingClientRect()
      pointerX.set(((event.clientX - rect.left) / rect.width) * 100)
      pointerY.set(((event.clientY - rect.top) / rect.height) * 100)
    }
    parent.addEventListener("pointermove", follow)
    return () => parent.removeEventListener("pointermove", follow)
  }, [motionOK, pointerX, pointerY])

  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      <div className="animate-brand-blob absolute -top-32 -left-24 size-[32rem] rounded-full bg-[radial-gradient(circle_at_30%_30%,color-mix(in_oklch,var(--brand-a)_46%,transparent),transparent_66%)] blur-3xl" />
      <div
        className="animate-brand-blob absolute -right-32 bottom-[-14rem] size-[34rem] rounded-full bg-[radial-gradient(circle_at_60%_40%,color-mix(in_oklch,var(--brand-b)_40%,transparent),transparent_68%)] blur-3xl"
        style={{ animationDelay: "-9s" }}
      />

      <motion.div
        style={{ backgroundImage: motionOK ? spotlight : undefined }}
        className="absolute inset-0"
      />
      <div className="brand-grid absolute inset-0" />

      {PARTICLES.map((particle) => (
        <span
          key={particle.id}
          className="animate-brand-float absolute rounded-full bg-[var(--brand-a)]"
          style={{
            left: `${particle.left}%`,
            top: `${particle.top}%`,
            width: particle.size,
            height: particle.size,
            animationDelay: `${particle.delay}s`,
            animationDuration: `${particle.duration}s`,
            opacity: 0.4,
          }}
        />
      ))}

      {/* Circuit lines, drawn on mount. */}
      <svg
        viewBox="0 0 600 400"
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-1/4 h-64 w-full opacity-60"
      >
        <defs>
          <linearGradient id={lineId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--brand-a)" stopOpacity="0" />
            <stop offset="50%" stopColor="var(--brand-a)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--brand-b)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <DrawPath
          d="M-20 120 C 140 120, 170 44, 320 44 S 500 190, 620 190"
          fill="none"
          stroke={`url(#${lineId})`}
          strokeWidth="1.4"
          drawDuration={2.4}
          drawDelay={0.5}
        />
        <DrawPath
          d="M-20 300 C 160 300, 200 350, 360 350 S 520 250, 620 250"
          fill="none"
          stroke={`url(#${lineId})`}
          strokeWidth="1.4"
          drawDuration={2.6}
          drawDelay={0.8}
        />
      </svg>
    </div>
  )
}
