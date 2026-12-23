"use client"

import { BookOpenCheck, ChevronDown, Info } from "lucide-react"

import { FilterSelect } from "@/components/data-table/filter-select"
import { ListToolbar } from "@/components/data-table/list-toolbar"
import { TablePagination } from "@/components/data-table/table-pagination"
import { useListState } from "@/components/data-table/use-list-state"
import { ZapRiskBadge } from "@/components/shared/badges"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { levelLabel, LIMITS } from "@/components/zap/policies/policy-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapPolicyRule, ZapRisk } from "@/lib/api/models"
import { useZapPolicyRules } from "@/lib/api/zap-policies"
import { cn, humanize } from "@/lib/utils"

const STATES = ["ON", "OFF"] as const
const PRESENCES = ["INSTALLED", "MISSING"] as const
const RISKS: ZapRisk[] = ["HIGH", "MEDIUM", "LOW", "INFORMATIONAL"]

type Filters = {
  state: (typeof STATES)[number] | undefined
  presence: (typeof PRESENCES)[number] | undefined
  risk: ZapRisk | undefined
}

/** How a policy sets each active rule. */
export function PolicyRules({ policyId }: { policyId: string }) {
  const list = useListState<Filters>({
    filters: { state: undefined, presence: undefined, risk: undefined },
  })
  const { state, presence, ...params } = list.params
  const query = useZapPolicyRules(policyId, {
    ...params,
    enabled: state && state === "ON",
    available: presence && presence === "INSTALLED",
  })
  const rules = query.data?.data

  return (
    <div className="space-y-4">
      <Alert>
        <Info />
        <AlertTitle>{LIMITS.defaults.title}</AlertTitle>
        <AlertDescription>{LIMITS.defaults.text}</AlertDescription>
      </Alert>

      <ListToolbar
        list={list}
        searchLabel="Search by name or ID"
        filters={
          <>
            <FilterSelect
              label="State"
              all="On and off"
              options={STATES}
              value={list.filters.state}
              onChange={(value) => list.setFilter("state", value)}
            />
            <FilterSelect
              label="Risk"
              all="All risks"
              options={RISKS}
              value={list.filters.risk}
              onChange={(value) => list.setFilter("risk", value)}
            />
            <FilterSelect
              label="Presence in ZAP"
              all="Installed or not"
              options={PRESENCES}
              value={list.filters.presence}
              onChange={(value) => list.setFilter("presence", value)}
            />
          </>
        }
      />

      {query.error && !rules ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : !rules ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading rules">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : rules.length === 0 ? (
        list.isFiltered ? (
          <NoMatch onClear={list.reset} />
        ) : (
          <EmptyState
            icon={BookOpenCheck}
            title="No rules"
            description="ZAP had no active scan rule when this policy was read."
          />
        )
      ) : (
        <ul
          aria-label="Rules of the policy"
          className={cn(
            "divide-y overflow-hidden rounded-2xl border",
            query.isPlaceholderData && "opacity-60"
          )}
        >
          {rules.map((rule) => (
            <li key={rule.pluginId}>
              <Rule rule={rule} />
            </li>
          ))}
        </ul>
      )}

      <TablePagination
        list={list}
        total={query.data?.meta.pagination?.total ?? 0}
      />
    </div>
  )
}

function Rule({ rule }: { rule: ZapPolicyRule }) {
  const { pluginId, enabled, available, alerts, dependencies } = rule
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex w-full items-start gap-3 px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-inset">
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block text-sm font-medium break-words",
              !enabled && "text-muted-foreground"
            )}
          >
            {rule.name ?? `Rule ${pluginId}`}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            <span className="font-mono">{pluginId}</span>
            {enabled ? (
              <>
                {" · "}Strength: {levelLabel(rule.attackStrength)}
                {" · "}Threshold: {levelLabel(rule.alertThreshold)}
              </>
            ) : null}
          </span>
          {available && (rule.dependenciesAvailable || !enabled) ? null : (
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {available ? null : <Problem>Missing in ZAP</Problem>}
              {rule.dependenciesAvailable || !enabled ? null : (
                <Problem>Needs a rule that ZAP lacks</Problem>
              )}
            </span>
          )}
        </span>
        <Badge variant={enabled ? "default" : "outline"}>
          {enabled ? "On" : "Off"}
        </Badge>
        <ChevronDown
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t bg-muted/25 px-4 py-3 text-sm">
        {alerts.length > 0 ? (
          <ul aria-label="Alerts it can raise" className="space-y-2">
            {alerts.map(({ id, name, alertRef, risk, cweId }) => (
              <li key={id} className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block break-words">{name}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {alertRef}
                    {cweId ? ` · CWE-${cweId}` : null}
                  </span>
                </span>
                <ZapRiskBadge value={risk} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            The catalog of rules has nothing about this one.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {[
            rule.addOnId && `Add-on ${rule.addOnId}`,
            rule.maturity && humanize(rule.maturity),
            dependencies.length > 0 &&
              `Runs after ${dependencies.join(", ")}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </CollapsibleContent>
    </Collapsible>
  )
}

const Problem = ({ children }: { children: React.ReactNode }) => (
  <Badge
    variant="outline"
    className="border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400"
  >
    {children}
  </Badge>
)
