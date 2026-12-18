/**
 * Animation token system for the application.
 *
 * All classes rely on tw-animate-css (already imported in globals.css).
 * Use via `cn(animations.pageEnter, ...)` to combine with other classes.
 *
 * Principles:
 * - Entrance animations communicate hierarchy (page → section → card → row)
 * - Transition utilities enforce interaction consistency (hover, press, focus)
 * - No purely decorative motion — every animation carries meaning
 */
export const animations = {
  // ─── Entrance ─────────────────────────────────────────────────────────────

  /** Full page wrapper on mount */
  pageEnter: "animate-in fade-in-0 slide-in-from-bottom-2 duration-300",

  /** Section-level blocks (panels, tab content) */
  sectionEnter: "animate-in fade-in-0 slide-in-from-bottom-2 duration-300",

  /** Card-level blocks (stat cards, info cards) */
  cardEnter: "animate-in fade-in-0 zoom-in-95 duration-300",

  /** Alert / status banners from top */
  alertEnter: "animate-in fade-in-0 slide-in-from-top-2 duration-300",

  /** Tab content area when switching tabs */
  tabEnter: "animate-in fade-in-0 slide-in-from-bottom-1 duration-200",

  /** Popover panels */
  popoverEnter:
    "animate-in fade-in-0 zoom-in-95 slide-in-from-top-1 duration-200",

  /** Dropdown menus */
  dropdownEnter:
    "animate-in fade-in-0 zoom-in-95 slide-in-from-top-1 duration-150",

  /** Modal / dialog overlays */
  dialogEnter: "animate-in fade-in-0 zoom-in-95 duration-200",

  /** Sheet sliding in from the right */
  sheetEnterRight: "animate-in slide-in-from-right-full duration-300",

  /** Drawer sliding in from the bottom */
  drawerEnterBottom: "animate-in slide-in-from-bottom-full duration-300",

  // ─── Interaction ──────────────────────────────────────────────────────────

  /** Subtle lift on interactive cards */
  hoverLift:
    "transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg",

  /** Table / list row hover */
  rowHover: "transition-colors duration-150 hover:bg-muted/50",

  /** Button press feedback */
  buttonPress: "transition-transform duration-150 active:scale-[0.98]",

  // ─── Transitions ──────────────────────────────────────────────────────────

  /** Generic all-property smooth transition */
  softTransition: "transition-all duration-200",

  /** Color / background-only transition */
  colorTransition: "transition-colors duration-200",

  /**
   * Smooth progress bar fill.
   * Targets the inner fill element rendered by shadcn's Progress component.
   */
  progressTransition:
    "[&_[data-slot=progress-indicator]]:transition-all [&_[data-slot=progress-indicator]]:duration-700 [&_[data-slot=progress-indicator]]:ease-out",

  /** Accessible focus ring with smooth appearance */
  focusRing:
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-shadow",

  // ─── Stagger helpers ──────────────────────────────────────────────────────

  /** CSS custom property stagger delays for sequential card entrance */
  stagger: {
    0: "delay-0",
    1: "delay-75",
    2: "delay-100",
    3: "delay-150",
    4: "delay-200",
    5: "delay-300",
  } as Record<number, string>,
} as const;
