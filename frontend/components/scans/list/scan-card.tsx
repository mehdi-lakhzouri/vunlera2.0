import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { ResultsCell, StatusCell } from "@/components/scans/list/scan-cells"
import { formatDuration, originOf, scanHref, TYPES } from "@/components/scans/scan-meta"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { ListCard } from "@/components/shared/list-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ScanSearchItem } from "@/lib/api/models"

/** A scan in the cards of the list. */
export function ScanCard({
  scan,
  actions,
}: {
  scan: ScanSearchItem
  actions: Action[]
}) {
  const { icon, label } = TYPES[scan.type]
  return (
    <ListCard
      icon={icon}
      muted={!!scan.archivedAt || scan.status === "DRAFT"}
      title={scan.name}
      subtitle={`${scan.projectName} / ${scan.targetName}`}
      menu={<ActionsMenu label={`Actions for ${scan.name}`} actions={actions} />}
      badges={
        <>
          <Badge variant="secondary">{label}</Badge>
          <Badge variant="outline">{originOf(scan)}</Badge>
        </>
      }
      note={
        scan.durationSeconds !== null
          ? `Ran for ${formatDuration(scan.durationSeconds)}`
          : scan.importedAt
            ? "Ran in another ZAP"
            : "Not run"
      }
      updatedAt={scan.updatedAt}
      footer={
        <Button variant="outline" size="sm" className="w-full" asChild>
          <Link href={scanHref(scan)}>
            Open <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
      }
    >
      <div className="flex items-start justify-between gap-3">
        <StatusCell scan={scan} />
        <ResultsCell scan={scan} />
      </div>
    </ListCard>
  )
}
