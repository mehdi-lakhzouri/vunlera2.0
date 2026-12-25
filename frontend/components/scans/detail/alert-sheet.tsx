"use client"

import Link from "next/link"
import { ArrowUpRight, FileText, ShieldAlert, Wrench } from "lucide-react"

import { ConfidenceBadge, ZapRiskBadge } from "@/components/shared/badges"
import {
  DetailField,
  DetailIcon,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { Panel } from "@/components/shared/panel"
import { riskLevel } from "@/components/zap/zap-meta"
import {
  CweLink,
  DocumentationButton,
  ExternalLink,
  Prose,
} from "@/components/zap/rules/rule-details"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ScanAlert } from "@/lib/api/models"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"

/** One alert of ZAP, with what its rule says. No verdict: nobody checked it. */
export function AlertSheet({
  alert,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  alert: ScanAlert
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}) {
  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      media={
        <DetailIcon>
          <ShieldAlert aria-hidden="true" />
        </DetailIcon>
      }
      title={alert.name}
      description="Reported by ZAP. Nobody has confirmed it."
      badges={
        <>
          <ZapRiskBadge value={alert.risk} />
          <span className="text-xs text-muted-foreground">Confidence</span>
          <ConfidenceBadge value={alert.confidence} />
        </>
      }
      footer={
        <>
          <Button size="sm" variant="outline" asChild>
            <Link
              href={`${tabHref(ZAP_PAGE, "rules")}&search=${encodeURIComponent(alert.alertRef)}`}
            >
              Rule {alert.alertRef} <ArrowUpRight data-icon="inline-end" />
            </Link>
          </Button>
          <div className="ml-auto">
            <DocumentationButton href={alert.documentationUrl} />
          </div>
        </>
      }
    >
      <Tabs defaultValue="found" className="gap-4">
        <TabsList className="w-full" aria-label="Alert details">
          <TabsTrigger value="found">
            <FileText className="hidden sm:block" /> What ZAP saw
          </TabsTrigger>
          <TabsTrigger value="fix">
            <Wrench className="hidden sm:block" /> How to fix it
          </TabsTrigger>
        </TabsList>
        <TabsContent value="found" className="flex flex-col gap-4">
          <Found alert={alert} />
        </TabsContent>
        <TabsContent value="fix" className="flex flex-col gap-4">
          <Panel
            title="How to fix it"
            description="What ZAP advises to the developers."
          >
            <Prose none="ZAP publishes no advice for this alert.">
              {alert.remediation}
            </Prose>
          </Panel>
          {alert.referenceUrls.length > 0 ? (
            <Panel title="Read more" description="The sources that ZAP refers to.">
              <ul className="flex flex-col gap-2">
                {alert.referenceUrls.map((url) => (
                  <li key={url}>
                    <ExternalLink href={url}>{url}</ExternalLink>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </TabsContent>
      </Tabs>
    </DetailSheet>
  )
}

function Found({ alert }: { alert: ScanAlert }) {
  const level = riskLevel(alert.risk)
  return (
    <>
      <DetailSection title="Where">
        <DetailField label="Address" wide mono>
          {alert.method} {alert.url}
        </DetailField>
        {alert.param ? (
          <DetailField label="Parameter" wide mono>
            {alert.param}
          </DetailField>
        ) : null}
        {alert.attack ? (
          <DetailField label="What ZAP sent" wide mono>
            {alert.attack}
          </DetailField>
        ) : null}
        {alert.evidence ? (
          <DetailField label="Evidence, an extract without its secrets" wide mono>
            {alert.evidence}
          </DetailField>
        ) : null}
        {alert.details ? (
          <DetailField label="More from ZAP" wide>
            <span className="font-normal whitespace-pre-line">{alert.details}</span>
          </DetailField>
        ) : null}
      </DetailSection>
      <Panel title="What it means" description="The weakness, as ZAP describes it.">
        <Prose none="ZAP publishes no description of this alert.">
          {alert.description}
        </Prose>
      </Panel>
      <DetailSection title="Classification">
        <DetailField label={`Risk: ${level.label.toLowerCase()}`} wide>
          <span className="font-normal">{level.meaning}</span>
        </DetailField>
        <DetailField label="CWE, a catalog of weaknesses">
          <CweLink id={alert.cweId} />
        </DetailField>
        <DetailField label="WASC, a catalog of threats">
          {alert.wascId ? `WASC-${alert.wascId}` : null}
        </DetailField>
      </DetailSection>
    </>
  )
}
