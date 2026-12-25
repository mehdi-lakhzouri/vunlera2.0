import { FileLock2, Hourglass, ScanSearch } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import type { Scan } from "@/lib/api/models"
import { hasEnded } from "@/components/scans/scan-meta"

/** Why there is nothing to list, which is not the same as an empty result. */
export function NoResults({ scan, what }: { scan: Scan; what: string }) {
  if (!hasEnded(scan)) {
    const started = !!scan.queuedAt
    return (
      <Frame>
        <EmptyState
          icon={started ? Hourglass : FileLock2}
          title={started ? "Not collected yet" : "Not run yet"}
          description={
            started
              ? `Vunlera copies the ${what} from ZAP at the end of the scan.`
              : `The ${what} appear here once the scan has run.`
          }
        />
      </Frame>
    )
  }
  return (
    <Frame>
      <EmptyState
        icon={ScanSearch}
        title="Nothing was analysed"
        description="The scan ended before its analysis, so it says nothing about the application."
      />
    </Frame>
  )
}

export const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-3xl border border-dashed">{children}</div>
)
