"use client"

/**
 * The landing page's call-to-action button.
 *
 * Three effects layered on one control:
 *  - **ripple** — a circle grows from the exact pointer-down coordinates;
 *  - **shimmer** — a light sweep crosses the face while hovered;
 *  - **tap shrink** — Framer's `whileTap` compresses the button on press.
 *
 * All three are suppressed under `prefers-reduced-motion`; the button keeps its
 * colour-only hover and focus states so it stays perfectly usable.
 */

import * as React from "react"
import Link from "next/link"
import { motion, type HTMLMotionProps } from "framer-motion"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { useMotionOK } from "@/components/landing/motion-primitives"

const MotionLink = motion.create(Link)

const brandButtonVariants = cva(
  "group/brand-btn relative isolate inline-flex shrink-0 select-none items-center justify-center gap-2 overflow-hidden rounded-full font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Gradient fill drawn from the active palette's brand ramp.
        primary:
          "text-primary-foreground shadow-[0_10px_36px_-12px_color-mix(in_oklch,var(--brand-a)_75%,transparent)]",
        // Frosted pill that sits on top of the hero artwork.
        glass:
          "brand-glass border border-border/70 text-foreground hover:border-border",
        outline:
          "border border-border/80 text-foreground hover:bg-muted/60",
        ghost: "text-muted-foreground hover:text-foreground hover:bg-muted/50",
      },
      size: {
        sm: "h-9 px-4 text-sm",
        md: "h-11 px-5 text-sm",
        lg: "h-12 px-7 text-[0.95rem]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
)

interface Ripple {
  id: number
  x: number
  y: number
  size: number
}

type BrandButtonBaseProps = VariantProps<typeof brandButtonVariants> & {
  children: React.ReactNode
  className?: string
  /** Renders a `next/link` instead of a `<button>`. */
  href?: string
  /** Disable the light sweep (e.g. on a low-emphasis ghost button). */
  shimmer?: boolean
  ripple?: boolean
}

// Extends the motion props rather than React's, so `onDrag` and friends keep
// Framer's gesture signatures instead of colliding with the DOM ones.
export type BrandButtonProps = BrandButtonBaseProps &
  Omit<HTMLMotionProps<"button">, keyof BrandButtonBaseProps | "ref">

export function BrandButton({
  children,
  className,
  variant = "primary",
  size = "md",
  href,
  shimmer = true,
  ripple = true,
  onPointerDown,
  ...rest
}: BrandButtonProps) {
  const motionOK = useMotionOK()
  const [ripples, setRipples] = React.useState<Ripple[]>([])
  const nextId = React.useRef(0)

  const spawnRipple = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!ripple || !motionOK) return
      const target = event.currentTarget
      const rect = target.getBoundingClientRect()
      // Cover the furthest corner from the press point.
      const size = Math.hypot(rect.width, rect.height) * 1.1
      const id = nextId.current++
      setRipples((current) => [
        ...current,
        {
          id,
          size,
          x: event.clientX - rect.left - size / 2,
          y: event.clientY - rect.top - size / 2,
        },
      ])
      window.setTimeout(
        () => setRipples((current) => current.filter((r) => r.id !== id)),
        640,
      )
    },
    [ripple, motionOK],
  )

  const decoration = (
    <>
      {variant === "primary" ? (
        <span
          aria-hidden
          className="absolute inset-0 -z-10 bg-[linear-gradient(105deg,var(--brand-a)_0%,var(--brand-c)_52%,var(--brand-b)_100%)] transition-[filter] duration-300 group-hover/brand-btn:brightness-110"
        />
      ) : null}

      {shimmer && motionOK ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-full"
        >
          <span className="absolute inset-y-0 -left-1/3 w-1/3 bg-[linear-gradient(90deg,transparent,color-mix(in_oklch,white_65%,transparent),transparent)] opacity-0 group-hover/brand-btn:animate-brand-shimmer group-hover/brand-btn:opacity-100 dark:bg-[linear-gradient(90deg,transparent,color-mix(in_oklch,white_28%,transparent),transparent)]" />
        </span>
      ) : null}

      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden
          className="animate-brand-ripple pointer-events-none absolute -z-10 rounded-full bg-current/25"
          style={{ left: r.x, top: r.y, width: r.size, height: r.size }}
        />
      ))}
    </>
  )

  const tap = motionOK ? { scale: 0.955 } : undefined
  const hover = motionOK ? { scale: 1.025, y: -1 } : undefined
  const transition = { type: "spring" as const, stiffness: 420, damping: 26 }
  const classes = cn(brandButtonVariants({ variant, size }), className)

  if (href) {
    return (
      <MotionLink
        href={href}
        className={classes}
        whileHover={hover}
        whileTap={tap}
        transition={transition}
        onPointerDown={spawnRipple}
      >
        {decoration}
        {children}
      </MotionLink>
    )
  }

  return (
    <motion.button
      className={classes}
      whileHover={hover}
      whileTap={tap}
      transition={transition}
      onPointerDown={(event) => {
        spawnRipple(event)
        onPointerDown?.(event)
      }}
      {...rest}
    >
      {decoration}
      {children}
    </motion.button>
  )
}

export { brandButtonVariants }
