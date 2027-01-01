"use client"

import Link from "next/link"
import {
  FileInput,
  FileSearch,
  Info,
  Send,
  ShieldAlert,
  ShieldX,
  TriangleAlert,
} from "lucide-react"

import { PolicyName } from "@/components/scans/attack-view"
import { AttackProgress, CallbackCounts } from "@/components/scans/detail/attack-progress"
import { AutoAnalysis } from "@/components/scans/detail/auto-analysis"
import { SignInState } from "@/components/scans/detail/sign-in-state"
import { usePeople } from "@/components/scans/detail/use-people"
import {
  analysisText,
  apiText,
  formatDuration,
  PRESETS,
  TYPES,
} from "@/components/scans/scan-meta"
import { ScanPlan } from "@/components/scans/scan-plan"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { Panel } from "@/components/shared/panel"
import { profilesHref, targetHref } from "@/components/targets/use-target-actions"
import type {
  Project,
  Scan,
  ScanSettings,
  ScanSummary,
  Target,
  ZapRisk,
} from "@/lib/api/models"
import { isActive } from "@/lib/api/scans"
import { attacks, partsOf, reportsAlerts } from "@/lib/scan-settings"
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

/** What ZAP called. Only the scan of a description tells how many operations it has. */
const apiCounts = ({
  operations,
  leftOut,
  requests,
}: NonNullable<ScanSummary["apiImport"]>): string =>
  [
    operations === null ? null : `${operations.toLocaleString("en-GB")} operations given to ZAP`,
    leftOut ? `${leftOut.toLocaleString("en-GB")} left out` : null,
    `${requests.toLocaleString("en-GB")} requests`,
  ]
    .filter(Boolean)
    .join(", ")

export function OverviewTab({
  scan,
  settings,
  project,
  target,
  onRisk,
}: {
  scan: Scan
  /** What a draft would run with. Afterwards, the frozen configuration says it. */
  settings: ScanSettings
  project: Project
  target: Target
  onRisk: (risk: ZapRisk) => void
}) {
  const nameOf = usePeople(project)
  const { summary, effectiveConfiguration: frozen } = scan
  const ended = !isActive(scan)
  // One that failed before anything has no figure to show.
  const shows =
    !!summary &&
    ended &&
    [summary.resources, summary.messages, summary.alerts].some((known) => known != null)
  const alerting = reportsAlerts(scan.type)

  return (
    <>
      {shows ? (
        <KpiRow
          className={
            scan.importedAt
              ? "md:grid-cols-4 xl:grid-cols-4"
              : alerting
                ? undefined
                : "md:grid-cols-2 xl:grid-cols-2"
          }
        >
          {/* A report holds alerts only. */}
          {scan.importedAt ? null : (
            <>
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
                description="In the history of ZAP"
              />
            </>
          )}
          {alerting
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
        {scan.importedAt ? (
          <Panel
            title="Where it comes from"
            icon={FileInput}
            description="A report of a ZAP that Vunlera did not drive."
          >
            <p className="text-sm text-pretty text-muted-foreground">
              Only its alerts inside the approved scope were kept. A report tells
              neither the settings of the scan, nor the pages that it visited. Its type
              is deduced from its rules.
            </p>
          </Panel>
        ) : (
          <div className="flex flex-col gap-5">
            <Panel
              title={scan.startedAt ? "What it does" : "What it will do"}
              description={TYPES[scan.type].hint}
            >
              <ScanPlan
                plan={
                  frozen ?? {
                    ...partsOf(settings, scan.type),
                    authentication: scan.authProfileId,
                    apiImport: scan.apiImport,
                  }
                }
              />
            </Panel>
            {ended && summary?.attack ? (
              <Panel
                title="The attack"
                description="The rules that ZAP ran to their end, and those that it gave up."
              >
                <div className="flex flex-col gap-4">
                  <AttackProgress live={false} attack={summary.attack} />
                  {summary.callbacks ? (
                    <CallbackCounts callbacks={summary.callbacks} />
                  ) : null}
                </div>
              </Panel>
            ) : null}
            {scan.status === "COMPLETED" && scan.autoAnalysis ? (
              <AutoAnalysis scan={scan} />
            ) : null}
            {ended && summary?.signIn ? (
              <SignInState
                live={false}
                signIn={summary.signIn}
                profile={frozen?.authentication?.name}
              />
            ) : null}
          </div>
        )}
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
          {scan.importedAt ? null : (
            <>
              <DetailField label="Preset">{PRESETS[scan.preset].label}</DetailField>
              <DetailField label="Visits it">
                {scan.authProfileId ? (
                  <Link href={profilesHref(target)} className="hover:underline">
                    Signed in
                    {frozen?.authentication
                      ? `, with ${frozen.authentication.name}`
                      : null}
                  </Link>
                ) : (
                  "Anonymously"
                )}
              </DetailField>
              {scan.apiImport ? (
                <DetailField label="API">
                  {apiText(scan.apiImport)}
                  {summary?.apiImport ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {apiCounts(summary.apiImport)}
                    </span>
                  ) : null}
                </DetailField>
              ) : null}
              {alerting ? (
                <DetailField label="AI analysis after it">
                  {analysisText(scan.autoAnalysis)}
                </DetailField>
              ) : null}
            </>
          )}
          {attacks(scan.type) && !scan.importedAt ? (
            <DetailField label="Attack policy">
              <PolicyName id={scan.policyId} name={frozen?.activePolicy?.name} />
            </DetailField>
          ) : null}
          <DetailField label={scan.importedAt ? "Imported by" : "Created by"}>
            {nameOf(scan.createdBy)}
          </DetailField>
          <DetailField label={scan.importedAt ? "Imported" : "Created"}>
            {formatDateTime(scan.createdAt)}
          </DetailField>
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
              {summary?.retries ? (
                <DetailField label="Unanswered questions">
                  {summary.retries === 1 ? "1, asked again" : `${summary.retries}, asked again`}
                  <span className="block text-xs font-normal text-muted-foreground">
                    ZAP or the application was too busy to answer.
                  </span>
                </DetailField>
              ) : null}
            </>
          ) : null}
        </DetailSection>
      </div>
    </>
  )
}
