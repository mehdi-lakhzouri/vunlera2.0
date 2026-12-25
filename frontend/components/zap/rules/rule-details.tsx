"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowUpRight, ChevronDown } from "lucide-react"

import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { Panel } from "@/components/shared/panel"
import { RULE_TYPES } from "@/components/zap/rules/rule-meta"
import { MATURITIES, riskLevel } from "@/components/zap/zap-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ZapRule, ZapRuleItem } from "@/lib/api/models"
import { cn, formatDateTime, humanize } from "@/lib/utils"
import { groupTags, type Reference } from "@/lib/zap-tags"

/* The parts of a rule: its panel spreads them over tabs, its page shows them all. */

export const ruleHref = (id: string) => `/zap/rules/${id}`

export function RuleNature({ rule }: { rule: ZapRuleItem }) {
  const { icon: Icon, title, text } = RULE_TYPES[rule.ruleType]
  return (
    <Alert>
      <Icon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}

export const RuleFinding = ({ rule }: { rule: ZapRule }) => (
  <Panel title="What it finds" description="The weakness, as ZAP describes it.">
    <Prose none="ZAP publishes no description of this alert.">
      {rule.description}
    </Prose>
  </Panel>
)

export const RuleFix = ({ rule }: { rule: ZapRule }) => (
  <Panel title="How to fix it" description="What ZAP advises to the developers.">
    <Prose none="ZAP publishes no advice for this alert.">{rule.solution}</Prose>
  </Panel>
)

export function RuleGlance({ rule }: { rule: ZapRule }) {
  const level = riskLevel(rule.risk)
  const owasp = groupTags(rule.tags).find(({ id }) => id === "owasp")
  return (
    <DetailSection title="At a glance">
      <DetailField label={`Risk: ${level.label.toLowerCase()}`} wide>
        <span className="font-normal">{level.meaning}</span>
      </DetailField>
      {owasp ? (
        <DetailField label={owasp.title} wide>
          {owasp.references
            .map(({ label, title }) => `${label} ${title ?? ""}`.trim())
            .join(", ")}
        </DetailField>
      ) : null}
      <DetailField label="CWE, a catalog of weaknesses">
        <CweLink id={rule.cweId} />
      </DetailField>
      <DetailField label="WASC, a catalog of threats">
        {rule.wascId ? `WASC-${rule.wascId}` : null}
      </DetailField>
    </DetailSection>
  )
}

export function RuleStandards({ rule }: { rule: ZapRule }) {
  const groups = groupTags(rule.tags, rule.cweId)
  return (
    <Panel
      title="Standards"
      description="Where the security community files this weakness."
    >
      {groups.length > 0 ? (
        <ul className="flex flex-col divide-y">
          {groups.map(({ id, title, text, references }) => (
            <li key={id} className="py-4 first:pt-0 last:pb-0">
              <h3 className="text-sm font-medium">{title}</h3>
              <p className="mt-0.5 mb-2.5 text-xs text-pretty text-muted-foreground">
                {text}
              </p>
              <References references={references} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          ZAP links this alert to no standard.
        </p>
      )}
    </Panel>
  )
}

export const RuleSources = ({ rule }: { rule: ZapRule }) =>
  rule.referenceUrls.length > 0 ? (
    <Panel title="Read more" description="The sources that ZAP refers to.">
      <ul className="space-y-2">
        {rule.referenceUrls.map((url) => (
          <li key={url}>
            <ExternalLink href={url}>{url}</ExternalLink>
          </li>
        ))}
      </ul>
    </Panel>
  ) : null

export function RuleInZap({ rule }: { rule: ZapRule }) {
  return (
    <DetailSection
      title="In ZAP"
      description={
        rule.documentationUrl ? undefined : "ZAP has no official page for this alert."
      }
    >
      <DetailField label="Scan rule" wide>
        {rule.pluginName}
        <span className="block font-mono text-xs font-normal text-muted-foreground">
          {rule.pluginId}
        </span>
      </DetailField>
      {rule.maturity ? (
        <DetailField label="Maturity" wide>
          {humanize(rule.maturity)}
          <span className="block font-normal text-muted-foreground">
            {MATURITIES[rule.maturity]}
          </span>
        </DetailField>
      ) : null}
      <DetailField label="Add-on">
        {rule.addOnId
          ? [rule.addOnId, rule.addOnVersion].filter(Boolean).join(" ")
          : null}
      </DetailField>
      <DetailField label="ZAP version">{rule.zapVersion}</DetailField>
      <DetailField label="First seen">{formatDateTime(rule.createdAt)}</DetailField>
      <DetailField label="Changed">{formatDateTime(rule.updatedAt)}</DetailField>
      <DetailField label="Last read">{formatDateTime(rule.lastSyncedAt)}</DetailField>
      {rule.unavailableAt ? (
        <DetailField label="Gone from ZAP since" wide>
          {formatDateTime(rule.unavailableAt)}
        </DetailField>
      ) : null}
    </DetailSection>
  )
}

const SHOWN = 12

/** Some rules know hundreds of vulnerabilities. */
function References({ references }: { references: Reference[] }) {
  const [all, setAll] = React.useState(false)
  const shown = all ? references : references.slice(0, SHOWN)
  const hidden = references.length - shown.length
  return (
    <div className="flex flex-col items-start gap-3">
      <ul className="flex flex-wrap gap-1.5">
        {shown.map(({ label, title, href }) => (
          <li key={label}>
            <Badge
              variant="secondary"
              asChild={!!href}
              className="h-auto max-w-full py-1 whitespace-normal"
            >
              {href ? (
                <a href={href} target="_blank" rel="noreferrer">
                  {label}
                </a>
              ) : (
                <span>
                  {label}
                  {title ? <span className="font-normal"> {title}</span> : null}
                </span>
              )}
            </Badge>
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          <ChevronDown data-icon="inline-start" /> Show {hidden} more
        </Button>
      ) : null}
    </div>
  )
}

/** Above this many characters, a text starts folded. */
const LONG = 900

/** The text comes from the ZAP project: React shows it as text, never as HTML. */
export function Prose({ children, none }: { children: string | null; none: string }) {
  const [open, setOpen] = React.useState(false)
  if (!children) return <p className="text-sm text-muted-foreground">{none}</p>
  const long = children.length > LONG
  return (
    <div className="flex flex-col items-start gap-3">
      <p
        className={cn(
          "max-w-prose text-sm leading-relaxed break-words whitespace-pre-line",
          long && !open && "line-clamp-10",
        )}
      >
        {children}
      </p>
      {long ? (
        <Button
          variant="outline"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown
            data-icon="inline-start"
            className={cn("motion-safe:transition-transform", open && "rotate-180")}
          />
          {open ? "Show less" : "Read all of it"}
        </Button>
      ) : null}
    </div>
  )
}

export const CweLink = ({ id }: { id: number | null }) =>
  id ? (
    <ExternalLink href={`https://cwe.mitre.org/data/definitions/${id}.html`}>
      CWE-{id}
    </ExternalLink>
  ) : (
    "—"
  )

export const ExternalLink = ({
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
    className="rounded-sm text-sm break-all text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
  >
    {children}
  </a>
)

export const DocumentationButton = ({
  href,
  variant = "outline",
}: {
  href: string | null
  variant?: "outline" | "default"
}) =>
  href ? (
    <Button size="sm" variant={variant} asChild>
      <a href={href} target="_blank" rel="noreferrer">
        Official documentation <ArrowUpRight data-icon="inline-end" />
      </a>
    </Button>
  ) : null

export const FullPageButton = ({ href }: { href: string }) => (
  <Button size="sm" asChild>
    <Link href={href}>
      See in full page <ArrowUpRight data-icon="inline-end" />
    </Link>
  </Button>
)
