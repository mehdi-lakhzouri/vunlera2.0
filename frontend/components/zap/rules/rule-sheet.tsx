"use client"

import { ArrowUpRight } from "lucide-react"

import {
  AvailabilityBadge,
  ZapRiskBadge,
  ZapRuleTypeBadge,
} from "@/components/shared/badges"
import {
  DetailField,
  DetailIcon,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { RULE_ICONS } from "@/components/zap/rules/rule-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapRule, ZapRuleItem } from "@/lib/api/models"
import { useZapRule } from "@/lib/api/zap-rules"
import { formatDateTime, humanize } from "@/lib/utils"

export function RuleSheet({
  rule,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  rule: ZapRuleItem
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const { data, error, refetch } = useZapRule(rule.id, open)
  const current = data ?? rule
  const Icon = RULE_ICONS[current.ruleType]

  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      media={
        <DetailIcon>
          <Icon aria-hidden="true" />
        </DetailIcon>
      }
      title={current.name}
      description={`Alert ${current.alertRef}`}
      badges={
        <>
          <ZapRiskBadge value={current.risk} />
          <ZapRuleTypeBadge value={current.ruleType} />
          <AvailabilityBadge
            value={current.available ? "AVAILABLE" : "UNAVAILABLE"}
          />
        </>
      }
      footer={
        current.documentationUrl ? (
          <Button size="sm" asChild>
            <a href={current.documentationUrl} target="_blank" rel="noreferrer">
              Official documentation <ArrowUpRight data-icon="inline-end" />
            </a>
          </Button>
        ) : null
      }
    >
      {data ? (
        <RuleDetails rule={data} />
      ) : error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <div
          className="flex flex-col gap-4"
          aria-busy="true"
          aria-label="Loading rule details"
        >
          <Skeleton className="h-40 rounded-3xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      )}
    </DetailSheet>
  )
}

/** The text comes from the ZAP project: React shows it as text, never as HTML. */
function RuleDetails({ rule }: { rule: ZapRule }) {
  return (
    <>
      <DetailSection
        title="What it finds"
        description={
          rule.documentationUrl
            ? undefined
            : "ZAP has no official page for this rule."
        }
      >
        <DetailField label="Description" wide>
          <Prose>{rule.description}</Prose>
        </DetailField>
        <DetailField label="How to fix it" wide>
          <Prose>{rule.solution}</Prose>
        </DetailField>
      </DetailSection>

      <DetailSection title="Classification">
        <DetailField label="CWE">
          {rule.cweId ? (
            <ExternalLink
              href={`https://cwe.mitre.org/data/definitions/${rule.cweId}.html`}
            >
              CWE-{rule.cweId}
            </ExternalLink>
          ) : null}
        </DetailField>
        <DetailField label="WASC">
          {rule.wascId ? `WASC-${rule.wascId}` : null}
        </DetailField>
        {rule.tags.length > 0 ? (
          <DetailField label="Tags" wide>
            <span className="flex flex-wrap gap-1">
              {rule.tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="secondary"
                  className="font-mono text-[0.6875rem] font-normal"
                >
                  {tag}
                </Badge>
              ))}
            </span>
          </DetailField>
        ) : null}
        {rule.referenceUrls.length > 0 ? (
          <DetailField label="References" wide>
            <ul className="space-y-1">
              {rule.referenceUrls.map((url) => (
                <li key={url}>
                  <ExternalLink href={url}>{url}</ExternalLink>
                </li>
              ))}
            </ul>
          </DetailField>
        ) : null}
      </DetailSection>

      <DetailSection title="In ZAP">
        <DetailField label="Scan rule" wide>
          {rule.pluginName}
          <span className="block font-mono text-xs font-normal text-muted-foreground">
            {rule.pluginId}
          </span>
        </DetailField>
        <DetailField label="Add-on">
          {rule.addOnId
            ? [rule.addOnId, rule.addOnVersion].filter(Boolean).join(" ")
            : null}
        </DetailField>
        <DetailField label="Maturity">
          {rule.maturity ? humanize(rule.maturity) : null}
        </DetailField>
        <DetailField label="ZAP version">{rule.zapVersion}</DetailField>
        <DetailField label="Last synchronized">
          {formatDateTime(rule.lastSyncedAt)}
        </DetailField>
        {rule.unavailableAt ? (
          <DetailField label="Unavailable since" wide>
            {formatDateTime(rule.unavailableAt)}
          </DetailField>
        ) : null}
      </DetailSection>
    </>
  )
}

const Prose = ({ children }: { children: string | null }) =>
  children ? (
    <span className="leading-relaxed font-normal whitespace-pre-line">
      {children}
    </span>
  ) : null

const ExternalLink = ({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="rounded-sm break-all text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
  >
    {children}
  </a>
)
