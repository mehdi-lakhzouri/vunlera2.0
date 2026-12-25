"use client"

import * as React from "react"
import { Info, ShieldCheck } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { RISKS } from "@/components/scans/list/scan-cells"
import { AlertSheet } from "@/components/scans/detail/alert-sheet"
import { Frame, NoResults } from "@/components/scans/detail/no-results"
import { ConfidenceBadge, ZapRiskBadge } from "@/components/shared/badges"
import { RowTitle } from "@/components/shared/cells"
import { EmptyState } from "@/components/shared/empty-state"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useAddressed, useKeepAddress } from "@/hooks/use-address"
import { useTarget } from "@/hooks/use-target"
import type { Scan, ScanAlert, ScanAlertConfidence, ZapRisk } from "@/lib/api/models"
import { isActive, useScanAlerts } from "@/lib/api/scans"
import type { NavItem } from "@/lib/navigation"
import { attacks, reportsAlerts } from "@/lib/scan-settings"
import { returnFocusTo } from "@/lib/utils"

type Filters = {
  risk: ZapRisk | undefined
  confidence: ScanAlertConfidence | undefined
}

const RISK_VALUES = RISKS.map(([risk]) => risk)
const CONFIDENCES: ScanAlertConfidence[] = [
  "CONFIRMED",
  "HIGH",
  "MEDIUM",
  "LOW",
  "FALSE_POSITIVE",
]

/** The alerts as ZAP gave them. Vunlera says nothing yet about their truth. */
export function AlertsTab({ scan, page }: { scan: Scan; page: NavItem }) {
  if (!reportsAlerts(scan.type)) {
    return (
      <Frame>
        <EmptyState
          icon={Info}
          title="A discovery reports no alert"
          description="It lists the pages of the application. Run a baseline scan to analyse its answers, or an active one to attack it."
        />
      </Frame>
    )
  }
  // While it runs, ZAP counts them. Vunlera has none to list before the end.
  if (!scan.summary?.alerts || isActive(scan)) {
    return <NoResults scan={scan} what="alerts" />
  }
  return <Alerts scan={scan} page={page} />
}

function Alerts({ scan, page }: { scan: Scan; page: NavItem }) {
  const asked = useAddressed()
  const details = useTarget<ScanAlert>()
  const trigger = React.useRef<Element | null>(null)
  const list = useListState<Filters>({
    limit: 25,
    search: asked.text("search"),
    filters: {
      risk: asked.oneOf("risk", RISK_VALUES),
      confidence: asked.oneOf("confidence", CONFIDENCES),
    },
  })
  useKeepAddress(page, "alerts", { search: list.params.search, ...list.filters })
  const query = useScanAlerts(scan, list.params)

  const open = (alert: ScanAlert) => {
    trigger.current = document.activeElement
    details.show(alert)
  }

  const columns: Column<ScanAlert>[] = [
    {
      id: "name",
      header: "Alert",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.name}
          subtitle={`Rule ${original.alertRef}`}
          onOpen={() => open(original)}
          wide
        />
      ),
    },
    ...COLUMNS,
  ]

  return (
    <>
      <Alert>
        <Info />
        <AlertTitle>These are ZAP alerts, not confirmed vulnerabilities</AlertTitle>
        <AlertDescription>
          The risk and the confidence are the ones ZAP gave. Someone still has to check
          each of them.
        </AlertDescription>
      </Alert>
      <DataTable
        label="ZAP alerts"
        columns={columns}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        onRowClick={open}
        searchLabel="Search by name or address"
        filters={
          <>
            <FilterSelect
              label="Risk"
              all="All risks"
              options={RISK_VALUES}
              value={list.filters.risk}
              onChange={(value) => list.setFilter("risk", value)}
            />
            <FilterSelect
              label="Confidence"
              all="Any confidence"
              options={CONFIDENCES}
              value={list.filters.confidence}
              onChange={(value) => list.setFilter("confidence", value)}
            />
          </>
        }
        empty={{
          icon: ShieldCheck,
          title: "ZAP reported nothing",
          description: scan.summary?.pendingAnalysis
            ? "The scan ended before its passive rules had read every answer."
            : `${attacks(scan.type) ? "Its attacks" : "Its passive rules"} found nothing. That does not prove that the application is safe.`,
        }}
      />
      {details.target ? (
        <AlertSheet
          key={details.target.id}
          alert={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) => returnFocusTo(trigger.current)(event)}
        />
      ) : null}
    </>
  )
}

const COLUMNS: Column<ScanAlert>[] = [
  {
    id: "risk",
    header: "Risk",
    cell: ({ row }) => <ZapRiskBadge value={row.original.risk} />,
  },
  {
    id: "confidence",
    header: "Confidence",
    cell: ({ row }) => <ConfidenceBadge value={row.original.confidence} />,
  },
  {
    id: "url",
    header: "Where",
    cell: ({ row: { original } }) => (
      <div className="max-w-md">
        <p className="truncate font-mono text-xs" title={original.url}>
          <span className="text-muted-foreground">{original.method}</span>{" "}
          {original.url}
        </p>
        {original.param ? (
          <p className="truncate text-xs text-muted-foreground">
            Parameter {original.param}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    id: "cwe",
    header: "CWE",
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground tabular-nums">
        {row.original.cweId ? `CWE-${row.original.cweId}` : "—"}
      </span>
    ),
  },
]
