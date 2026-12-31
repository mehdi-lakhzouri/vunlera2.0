import * as React from "react"

import { useAnalysedFindings } from "@/lib/api/findings"

/** What the API answers at once. */
const MOST = 100

/* The tab remembers which findings were launched, not how far they are: the API says it. */
const KEY = "analysed-findings"
const listeners = new Set<() => void>()

const read = () => sessionStorage.getItem(KEY) ?? ""

function write(ids: string[]) {
  sessionStorage.setItem(KEY, ids.join(","))
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The analyses launched together from this tab, even after leaving the page. */
export function useAnalysed() {
  const kept = React.useSyncExternalStore(subscribe, read, () => "")
  const ids = React.useMemo(() => (kept ? kept.split(",") : []), [kept])
  const { data } = useAnalysedFindings(ids)
  // Without those that were deleted, or that this user cannot read.
  const findings = ids.length > 0 ? (data ?? []) : []
  const running = findings.filter(({ analysisState }) => analysisState === "IN_PROGRESS")
  return {
    findings,
    running,
    /** Beside those that still run. The list itself follows the ones beyond the limit. */
    follow: (started: string[]) =>
      write([...new Set([...started, ...running.map(({ id }) => id)])].slice(0, MOST)),
    /** Those that were stopped have nothing to show. */
    forget: (stopped: string[]) => write(ids.filter((id) => !stopped.includes(id))),
    close: () => write([]),
  }
}
export type Analysed = ReturnType<typeof useAnalysed>
