import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Compact relative time (e.g. "just now", "5m ago", "3d ago") from an ISO string. */
export function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const diffSec = Math.round((Date.now() - then) / 1000)
  if (diffSec < 60) return "just now"
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`
  return formatDate(iso)
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" })
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

/** "PROJECT_MEMBER_ADDED" → "Project member added"; "ZAP_ENABLED" → "ZAP enabled" */
export function humanize(code: string): string {
  const words = code.toLowerCase().replace(/_/g, " ").replace(/\b(ai|api|zap)\b/g, (word) => word.toUpperCase())
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()
}

/** `2026-12-31`, in the time zone of the browser. */
export function toDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** A day such as "2026-12-31" covers the 24 hours of the browser's time zone. */
export const startOfDay = (day: string): string =>
  new Date(`${day}T00:00:00`).toISOString()

export const endOfDay = (day: string): string =>
  new Date(`${day}T23:59:59.999`).toISOString()

/**
 * For `onCloseAutoFocus` of a dialog that has no trigger of its own. Radix would
 * look for that trigger, and the keyboard would start again from the top.
 */
export const returnFocusTo = (element: Element | null) => (event: Event) => {
  event.preventDefault()
  if (element instanceof HTMLElement) element.focus()
}

/**
 * For `onPointerDownOutside` of a dialog or a sheet: only its overlay closes it.
 *
 * Radix waits for the click to end. A second dialog that this click closes is
 * then gone, and the one below would take the click for its own and close too.
 */
export function closeFromOverlayOnly(
  event: CustomEvent<{ originalEvent: PointerEvent }>
): void {
  const { target } = event.detail.originalEvent
  const isOverlay =
    target instanceof Element &&
    target.matches("[data-slot$=-overlay][data-state=open]")
  if (!isOverlay) event.preventDefault()
}
