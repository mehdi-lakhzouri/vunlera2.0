"use client"

import Link from "next/link"
import {
  FileSearch,
  Info,
  Send,
  ShieldAlert,
  ShieldX,
  TriangleAlert,
} from "lucide-react"

import { usePeople } from "@/components/scans/detail/use-people"
import { formatDuration, PRESETS, TYPES } from "@/components/scans/scan-meta"
import { ScanPlan } from "@/components/scans/scan-plan"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { Panel } from "@/components/shared/panel"
import { targetHref } from "@/components/targets/use-target-actions"
import type { Project, Scan, ScanSettings, Target, ZapRisk } from "@/lib/api/models"
import { isActive } from "@/lib/api/scans"
import { analyses } from "@/lib/scan-settings"
import { formatDateTime } from "@/lib/utils"

const ALERT_KPIS = [
  { risk: "HIGH", key: "high", title: "High", icon: ShieldX, tone: "critical" },
  {
    risk: "MEDIUM",
    key: "medium",
    title: "Medium",
    icon: ShieldAlert,
    tone: "warning",
  },
  { risk: "LOW", key: "low", title: "Low", icon: TriangleAlert },
  { risk: "INFORMATIONAL", key: "informational", title: "Informational", icon: Info },
] as const

export function OverviewTab({
  scan,
  settings,
  project,
  target,
  onRisk,
}: {
  scan: Scan
  /** Those it runs with, or would. */
  settings: ScanSettings | NonNullable<Scan["effectiveConfiguration"]>
  project: Project
  target: Target
  onRisk: (risk: ZapRisk) => void
}) {
  const nameOf = usePeople(project)
  const { summary } = scan
  // One that failed before anything has no figure to show.
  const shows =
    !!summary &&
    !isActive(scan) &&
    [summary.resources, summary.messages, summary.alerts].some((known) => known != null)
  const analysed = analyses(scan.type)

  return (
    <>
      {shows ? (
        <KpiRow className={analysed ? undefined : "md:grid-cols-2 xl:grid-cols-2"}>
          <Kpi
            title="Resources"
            icon={FileSearch}
            value={summary.resources ?? undefined}
            description="Different addresses kept"
          />
          <Kpi
            title="Requests"
            icon={Send}
            value={summary.messages ?? undefined}
            description="Sent through ZAP"
          />
          {analysed
            ? ALERT_KPIS.map(({ risk, key, title, ...kpi }) => (
                <Kpi
                  key={risk}
                  title={title}
                  value={summary.alerts?.[key]}
                  description="ZAP alerts, not checked"
                  onPress={summary.alerts?.[key] ? () => onRisk(risk) : undefined}
                  {...kpi}
                />
              ))
            : null}
        </KpiRow>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Panel
          title={scan.startedAt ? "What it does" : "What it will do"}
          description={TYPES[scan.type].hint}
        >
          <ScanPlan
            plan={{ ...settings, passiveScan: analysed ? settings.passiveScan : null }}
          />
        </Panel>
        <DetailSection title="Details">
          <DetailField label="Target">
            <Link href={targetHref(target)} className="hover:underline">
              {target.name}
            </Link>
            <span className="block font-mono text-xs font-normal break-all text-muted-foreground">
              {scan.effectiveConfiguration?.scope.baseUrl ?? target.baseUrl}
            </span>
          </DetailField>
          <DetailField label="Project">
            <Link href={`/projects/${project.id}`} className="hover:underline">
              {project.name}
            </Link>
          </DetailField>
          <DetailField label="Type">{TYPES[scan.type].label}</DetailField>
          <DetailField label="Preset">{PRESETS[scan.preset].label}</DetailField>
          <DetailField label="Created by">{nameOf(scan.createdBy)}</DetailField>
          <DetailField label="Created">{formatDateTime(scan.createdAt)}</DetailField>
          {scan.startedAt ? (
            <>
              <DetailField label="Started by">{nameOf(scan.startedBy)}</DetailField>
              <DetailField label="Started">
                {formatDateTime(scan.startedAt)}
              </DetailField>
              <DetailField label="Ended">
                {scan.finishedAt ? formatDateTime(scan.finishedAt) : null}
              </DetailField>
              <DetailField label="Duration">
                {scan.durationSeconds === null
                  ? null
                  : formatDuration(scan.durationSeconds)}
              </DetailField>
            </>
          ) : null}
        </DetailSection>
      </div>
    </>
  )
}
