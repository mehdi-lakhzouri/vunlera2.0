"use client"

/**
 * Landing-page motion kit.
 *
 * Every scroll-triggered primitive here is driven by `react-intersection-observer`
 * (not Framer's own `whileInView`) so a single `repeat` flag decides whether an
 * animation replays each time the element re-enters the viewport.
 *
 * Reduced motion is handled once, at the source: `useMotionOK()` reads
 * `prefers-reduced-motion` and every primitive collapses to an instant,
 * opacity-only state when it returns false. The decorative CSS loops are muted
 * separately, at the bottom of `app/globals.css`.
 */

import * as React from "react"
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  type MotionProps,
  type Transition,
  type Variants,
} from "framer-motion"
import { useInView } from "react-intersection-observer"

import { cn } from "@/lib/utils"

/** Shared easing — the same curve the console uses for its entrance animations. */
export const EASE = [0.16, 1, 0.3, 1] as const

export const SPRING: Transition = {
  type: "spring",
  stiffness: 260,
  damping: 26,
  mass: 0.9,
}

/** `true` when it is fine to animate. The inverse of `prefers-reduced-motion`. */
export function useMotionOK(): boolean {
  return !useReducedMotion()
}

/* -------------------------------------------------------------------------- */
/*  Scroll trigger                                                            */
/* -------------------------------------------------------------------------- */

export interface ScrollTriggerOptions {
  /** Replay the animation every time the element re-enters the viewport. */
  repeat?: boolean
  /** Fraction of the element that must be visible before firing. */
  amount?: number
  /** Shrinks the viewport box so animations fire a little before the edge. */
  rootMargin?: string
}

/**
 * Returns a ref to attach and whether the element is currently in view.
 * With `repeat: false` the `true` value is latched after the first hit.
 */
export function useScrollTrigger({
  repeat = true,
  amount = 0.25,
  rootMargin = "0px 0px -12% 0px",
}: ScrollTriggerOptions = {}) {
  const { ref, inView } = useInView({
    threshold: amount,
    rootMargin,
    triggerOnce: !repeat,
  })
  return { ref, inView }
}

/* -------------------------------------------------------------------------- */
/*  Reveal                                                                    */
/* -------------------------------------------------------------------------- */

export type RevealDirection =
  | "up"
  | "down"
  | "left"
  | "right"
  | "scale"
  | "rotate"
  | "blur"
  | "none"

function hiddenState(direction: RevealDirection, distance: number) {
  switch (direction) {
    case "up":
      return { opacity: 0, y: distance }
    case "down":
      return { opacity: 0, y: -distance }
    case "left":
      return { opacity: 0, x: -distance }
    case "right":
      return { opacity: 0, x: distance }
    case "scale":
      return { opacity: 0, scale: 0.86 }
    case "rotate":
      return { opacity: 0, rotate: -12, scale: 0.9 }
    case "blur":
      return { opacity: 0, filter: "blur(14px)", y: distance * 0.4 }
    case "none":
    default:
      return { opacity: 0 }
  }
}

function shownState(direction: RevealDirection) {
  return {
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    rotate: 0,
    ...(direction === "blur" ? { filter: "blur(0px)" } : null),
  }
}

/**
 * Builds the hidden/visible variant pair for a direction. Exported so grids can
 * stagger their own children with the same vocabulary.
 */
export function revealVariants(
  direction: RevealDirection = "up",
  {
    distance = 28,
    duration = 0.7,
    delay = 0,
    motionOK = true,
  }: {
    distance?: number
    duration?: number
    delay?: number
    motionOK?: boolean
  } = {},
): Variants {
  if (!motionOK) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: { duration: 0 } },
    }
  }
  return {
    hidden: hiddenState(direction, distance),
    visible: {
      ...shownState(direction),
      transition: { duration, delay, ease: EASE },
    },
  }
}

export interface RevealProps
  extends Omit<MotionProps, "initial" | "animate" | "variants"> {
  children: React.ReactNode
  className?: string
  /** Entrance style. Defaults to a fade-in-up. */
  direction?: RevealDirection
  delay?: number
  duration?: number
  distance?: number
  /** Replay on every re-entry (default) or only the first time. */
  repeat?: boolean
  amount?: number
  id?: string
}

/**
 * Fades / scales / rotates an element in when it scrolls into view.
 *
 * ```tsx
 * <Reveal direction="left" delay={0.1}>…</Reveal>
 * ```
 */
export function Reveal({
  children,
  className,
  direction = "up",
  delay = 0,
  duration = 0.7,
  distance = 28,
  repeat = true,
  amount = 0.2,
  ...rest
}: RevealProps) {
  const motionOK = useMotionOK()
  const { ref, inView } = useScrollTrigger({ repeat, amount })
  const variants = React.useMemo(
    () => revealVariants(direction, { distance, duration, delay, motionOK }),
    [direction, distance, duration, delay, motionOK],
  )

  return (
    <motion.div
      ref={ref}
      className={className}
      variants={variants}
      initial="hidden"
      animate={inView ? "visible" : "hidden"}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Stagger                                                                   */
/* -------------------------------------------------------------------------- */

export interface StaggerProps {
  children: React.ReactNode
  className?: string
  /** Gap between each child's entrance, in seconds. */
  step?: number
  delay?: number
  repeat?: boolean
  amount?: number
}

/**
 * Orchestrates its `<StaggerItem>` children so they cascade in one by one.
 * The parent owns the scroll trigger; children only declare their direction.
 */
export function Stagger({
  children,
  className,
  step = 0.08,
  delay = 0,
  repeat = true,
  amount = 0.15,
}: StaggerProps) {
  const motionOK = useMotionOK()
  const { ref, inView } = useScrollTrigger({ repeat, amount })

  const container: Variants = {
    hidden: {},
    visible: {
      transition: motionOK
        ? { staggerChildren: step, delayChildren: delay }
        : { staggerChildren: 0, delayChildren: 0 },
    },
  }

  return (
    <motion.div
      ref={ref}
      className={className}
      variants={container}
      initial="hidden"
      animate={inView ? "visible" : "hidden"}
    >
      {children}
    </motion.div>
  )
}

/** Elements a `<StaggerItem>` may render as, so lists stay valid HTML. */
const STAGGER_TAGS = {
  div: motion.div,
  li: motion.li,
  span: motion.span,
  p: motion.p,
} as const

export type StaggerItemTag = keyof typeof STAGGER_TAGS

export interface StaggerItemProps extends Omit<MotionProps, "variants"> {
  children: React.ReactNode
  className?: string
  direction?: RevealDirection
  distance?: number
  duration?: number
  /** Rendered element. Use `li` inside a `ul`/`ol`. */
  as?: StaggerItemTag
}

export function StaggerItem({
  children,
  className,
  direction = "up",
  distance = 24,
  duration = 0.6,
  as = "div",
  ...rest
}: StaggerItemProps) {
  const motionOK = useMotionOK()
  const variants = React.useMemo(
    () => revealVariants(direction, { distance, duration, motionOK }),
    [direction, distance, duration, motionOK],
  )
  const Comp = STAGGER_TAGS[as]

  return (
    <Comp className={className} variants={variants} {...rest}>
      {children}
    </Comp>
  )
}

/* -------------------------------------------------------------------------- */
/*  Hover affordances                                                         */
/* -------------------------------------------------------------------------- */

export interface HoverLiftProps
  extends Omit<MotionProps, "whileHover" | "whileTap"> {
  children: React.ReactNode
  className?: string
  /** Pixels to raise the card on hover. */
  lift?: number
  scale?: number
  /** Adds a coloured shadow that blooms with the lift. */
  glow?: boolean
  /** Shrink on press. Set to 1 to disable. */
  tap?: number
}

/**
 * Wraps a card so it lifts, scales and (optionally) glows under the pointer,
 * and shrinks slightly when pressed.
 */
export function HoverLift({
  children,
  className,
  lift = 6,
  scale = 1.02,
  glow = true,
  tap = 0.985,
  ...rest
}: HoverLiftProps) {
  const motionOK = useMotionOK()

  return (
    <motion.div
      className={cn("will-change-transform", className)}
      whileHover={
        motionOK
          ? {
              y: -lift,
              scale,
              boxShadow: glow
                ? "0 24px 60px -24px color-mix(in oklch, var(--brand-a) 60%, transparent), 0 0 0 1px color-mix(in oklch, var(--brand-a) 28%, transparent)"
                : undefined,
            }
          : undefined
      }
      whileTap={motionOK ? { scale: tap, y: -lift * 0.4 } : undefined}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Typewriter                                                                */
/* -------------------------------------------------------------------------- */

export interface TypewriterProps {
  /** Phrases cycled through, one character at a time. */
  words: string[]
  className?: string
  caretClassName?: string
  typeSpeed?: number
  deleteSpeed?: number
  /** How long a completed phrase is held before it is deleted. */
  holdDelay?: number
}

/**
 * Types each phrase out, holds it, deletes it, then moves to the next.
 * Under reduced motion it renders the first phrase as plain static text.
 */
export function Typewriter({
  words,
  className,
  caretClassName,
  typeSpeed = 58,
  deleteSpeed = 28,
  holdDelay = 1700,
}: TypewriterProps) {
  const motionOK = useMotionOK()
  const [index, setIndex] = React.useState(0)
  const [text, setText] = React.useState("")
  const [deleting, setDeleting] = React.useState(false)

  const longest = React.useMemo(
    () => words.reduce((a, b) => (a.length >= b.length ? a : b), ""),
    [words],
  )

  React.useEffect(() => {
    if (!motionOK || words.length === 0) return

    const word = words[index % words.length]

    if (!deleting && text === word) {
      const hold = window.setTimeout(() => setDeleting(true), holdDelay)
      return () => window.clearTimeout(hold)
    }

    // Advance on a timer rather than synchronously in the effect body: it keeps
    // React out of a cascading render and gives a natural beat between phrases.
    if (deleting && text === "") {
      const advance = window.setTimeout(() => {
        setDeleting(false)
        setIndex((i) => (i + 1) % words.length)
      }, 260)
      return () => window.clearTimeout(advance)
    }

    const tick = window.setTimeout(
      () =>
        setText((current) =>
          deleting
            ? word.slice(0, current.length - 1)
            : word.slice(0, current.length + 1),
        ),
      deleting ? deleteSpeed : typeSpeed,
    )
    return () => window.clearTimeout(tick)
  }, [
    text,
    deleting,
    index,
    words,
    motionOK,
    typeSpeed,
    deleteSpeed,
    holdDelay,
  ])

  if (!motionOK) {
    return <span className={className}>{words[0]}</span>
  }

  return (
    <span className={cn("relative inline-block", className)}>
      {/* The longest phrase reserves the width so the layout never reflows. */}
      <span aria-hidden className="invisible">
        {longest}
      </span>
      <span className="absolute inset-y-0 left-0 whitespace-pre">
        <span aria-live="polite">{text}</span>
        <span
          aria-hidden
          className={cn(
            "animate-brand-caret ml-[0.06em] inline-block h-[0.95em] w-[2px] translate-y-[0.12em] bg-current align-baseline",
            caretClassName,
          )}
        />
      </span>
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/*  Decorative SVG lines                                                      */
/* -------------------------------------------------------------------------- */

export interface DrawPathProps
  extends React.ComponentProps<typeof motion.path> {
  /** Seconds the stroke takes to draw itself. */
  drawDuration?: number
  drawDelay?: number
  /** Drawing is tied to the parent's scroll trigger when passed. */
  inView?: boolean
}

/**
 * An SVG path that draws itself with `pathLength`. Pass `inView` down from a
 * parent `useScrollTrigger()` so several paths in one figure draw in sequence.
 */
export function DrawPath({
  drawDuration = 1.5,
  drawDelay = 0,
  inView = true,
  ...rest
}: DrawPathProps) {
  const motionOK = useMotionOK()

  return (
    <motion.path
      initial={{ pathLength: 0, opacity: 0 }}
      animate={
        inView
          ? { pathLength: 1, opacity: 1 }
          : { pathLength: motionOK ? 0 : 1, opacity: motionOK ? 0 : 1 }
      }
      transition={
        motionOK
          ? {
              pathLength: { duration: drawDuration, delay: drawDelay, ease: EASE },
              opacity: { duration: 0.25, delay: drawDelay },
            }
          : { duration: 0 }
      }
      {...rest}
    />
  )
}

/* -------------------------------------------------------------------------- */
/*  Count up                                                                  */
/* -------------------------------------------------------------------------- */

export interface CountUpProps {
  to: number
  from?: number
  duration?: number
  decimals?: number
  prefix?: string
  suffix?: string
  className?: string
  repeat?: boolean
}

/** Animates a number from `from` to `to` once it scrolls into view. */
export function CountUp({
  to,
  from = 0,
  duration = 1.6,
  decimals = 0,
  prefix = "",
  suffix = "",
  className,
  repeat = true,
}: CountUpProps) {
  const motionOK = useMotionOK()
  const { ref, inView } = useScrollTrigger({ repeat, amount: 0.4 })
  const value = useMotionValue(from)
  const [display, setDisplay] = React.useState(from)

  useMotionValueEvent(value, "change", (latest) => setDisplay(latest))

  React.useEffect(() => {
    if (!motionOK) return
    if (!inView) {
      // Rewind through the motion value so the subscription above — not the
      // effect body — is what pushes the new number into state.
      value.set(from)
      return
    }
    const controls = animate(value, to, { duration, ease: EASE })
    return () => controls.stop()
  }, [inView, motionOK, to, from, duration, value])

  // Under reduced motion the final figure is rendered outright; no counting.
  const shown = motionOK ? display : to

  return (
    <span ref={ref} className={className}>
      {prefix}
      {shown.toFixed(decimals)}
      {suffix}
    </span>
  )
}
