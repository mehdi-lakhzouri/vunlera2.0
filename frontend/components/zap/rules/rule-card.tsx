import { ArrowUpRight, Bug, Eye, FileText } from "lucide-react"

import {
  AvailabilityBadge,
  ZapRiskBadge,
  ZapRuleTypeBadge,
} from "@/components/shared/badges"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { ZapRuleItem, ZapRuleType } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** The same icons as the capabilities of ZAP: it attacks, or it reads. */
export const RULE_ICONS = { ACTIVE: Bug, PASSIVE: Eye } as const

export function RuleIcon({
  type,
  className,
}: {
  type: ZapRuleType
  className?: string
}) {
  const Icon = RULE_ICONS[type]
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground",
        className
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </span>
  )
}

export function RuleCard({
  rule,
  onOpen,
}: {
  rule: ZapRuleItem
  onOpen: () => void
}) {
  const { name, alertRef, ruleType, risk, cweId, addOnId, available } = rule
  return (
    <Card
      className={cn(
        "h-full transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5",
        !available && "bg-muted/40"
      )}
    >
      <CardHeader>
        <RuleIcon type={ruleType} className="mb-2 size-10 rounded-2xl" />
        <CardAction>
          <ZapRiskBadge value={risk} />
        </CardAction>
        <CardTitle className="line-clamp-2 text-base" title={name}>
          {name}
        </CardTitle>
        <CardDescription className="font-mono text-xs">{alertRef}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap gap-1.5">
          <ZapRuleTypeBadge value={ruleType} />
          {available ? null : <AvailabilityBadge value="UNAVAILABLE" />}
        </div>
        <dl className="mt-auto grid grid-cols-2 gap-3 text-xs">
          <Fact label="CWE" value={cweId} />
          <Fact label="Add-on" value={addOnId} />
        </dl>
      </CardContent>
      <CardFooter className="gap-2">
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          aria-label={`View details of ${name}`}
          onClick={onOpen}
        >
          <FileText className="size-4" /> View details
        </Button>
        {rule.documentationUrl ? (
          <Button asChild size="icon-sm" variant="ghost">
            <a
              href={rule.documentationUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Official documentation of ${name}`}
            >
              <ArrowUpRight className="size-4" />
            </a>
          </Button>
        ) : null}
      </CardFooter>
    </Card>
  )
}

const Fact = ({
  label,
  value,
}: {
  label: string
  value: string | number | null
}) => (
  <div className="min-w-0">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 truncate font-mono font-medium">{value ?? "—"}</dd>
  </div>
)
