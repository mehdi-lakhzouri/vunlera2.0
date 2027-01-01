"use client"

import { Copy } from "lucide-react"
import { toast } from "sonner"

import { AttackPanel } from "@/components/scans/attack-view"
import {
  AnalysisPanel,
  ChangesPanel,
  ExplorationPanel,
  SafeguardsPanel,
  ScopePanel,
} from "@/components/scans/configuration-view"
import { usePeople } from "@/components/scans/detail/use-people"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { Button } from "@/components/ui/button"
import type { Project, Scan, ScanSettings } from "@/lib/api/models"
import { attacks, changesOf, partsOf, usesBrowser } from "@/lib/scan-settings"
import { formatDateTime } from "@/lib/utils"

/** What was validated, as it was that day: the preset and the scope may have changed. */
export function ConfigurationTab({
  scan,
  settings,
  balanced,
  project,
}: {
  scan: Scan
  /** Of a draft. */
  settings: ScanSettings
  /** What a customization starts from. */
  balanced: ScanSettings
  project: Project
}) {
  const nameOf = usePeople(project)
  const frozen = scan.effectiveConfiguration
  const shown = frozen ?? partsOf(settings, scan.type)
  const api = frozen ? frozen.apiImport : scan.apiImport

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
      <div className="flex flex-col gap-5">
        <ExplorationPanel settings={shown} api={api} />
        {shown.passiveScan ? <AnalysisPanel passiveScan={shown.passiveScan} /> : null}
        {shown.activeScan ? (
          <AttackPanel
            attack={shown.activeScan}
            policyId={scan.policyId}
            configuration={frozen}
          />
        ) : null}
        {scan.preset === "CUSTOM" ? (
          <ChangesPanel changes={changesOf(shown, balanced)} />
        ) : null}
        {frozen ? (
          <DetailSection
            title="Validation"
            description="The worker checks this fingerprint before it sends anything."
          >
            <DetailField label="Validated by">{nameOf(scan.validatedBy)}</DetailField>
            <DetailField label="Validated">
              {scan.validatedAt ? formatDateTime(scan.validatedAt) : null}
            </DetailField>
            <DetailField label="ZAP version">{frozen.zapVersion}</DetailField>
            <DetailField label="Configuration format">
              Version {frozen.version}
            </DetailField>
            {scan.configurationHash ? (
              <DetailField label="Fingerprint, SHA-256" wide mono>
                <Fingerprint value={scan.configurationHash} />
              </DetailField>
            ) : null}
          </DetailSection>
        ) : null}
      </div>
      <div className="flex flex-col gap-5">
        {frozen ? <ScopePanel scope={frozen.scope} /> : null}
        <SafeguardsPanel
          withBrowser={usesBrowser(shown)}
          withAttack={attacks(scan.type)}
          api={api}
        />
      </div>
    </div>
  )
}

const Fingerprint = ({ value }: { value: string }) => (
  <span className="flex items-center gap-2">
    <span className="tracking-tight">{value}</span>
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label="Copy the fingerprint"
      onClick={() =>
        void navigator.clipboard
          .writeText(value)
          .then(() => toast.success("Fingerprint copied."))
      }
    >
      <Copy />
    </Button>
  </span>
)
