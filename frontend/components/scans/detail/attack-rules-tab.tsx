"use client"

import * as React from "react"
import { CircleCheck, Swords } from "lucide-react"

import { Frame, NoResults } from "@/components/scans/detail/no-results"
import { formatDuration, hasEnded } from "@/components/scans/scan-meta"
import { ScanRuleStateBadge } from "@/components/shared/badges"
import { EmptyState } from "@/components/shared/empty-state"
import { Panel } from "@/components/shared/panel"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Scan, ScanAttackRule, ScanRuleState } from "@/lib/api/models"

/** What to know about first. */
const ORDER: ScanRuleState[] = ["INTERRUPTED", "SKIPPED", "NOT_STARTED", "COMPLETED"]

const NUMBER = new Intl.NumberFormat("en-GB")

/** What became of each rule: one that did not finish may have missed something. */
export function AttackRulesTab({ scan }: { scan: Scan }) {
  if (scan.attackRules) return <Rules rules={scan.attackRules} />
  if (hasEnded(scan) && scan.summary?.attack) {
    return (
      <Frame>
        <EmptyState
          icon={Swords}
          title="Not recorded"
          description="This scan ended before Vunlera could keep the state of each rule."
        />
      </Frame>
    )
  }
  return <NoResults scan={scan} what="rules" />
}

function Rules({ rules }: { rules: ScanAttackRule[] }) {
  const [onlyMissing, setOnlyMissing] = React.useState(false)
  const missing = rules.filter(({ state }) => state !== "COMPLETED")
  const shown = (onlyMissing ? missing : rules).toSorted(
    (a, b) =>
      ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name),
  )
  const hosts = new Set(rules.map(({ host }) => host)).size

  return (
    <Panel
      title="Rules of the attack"
      icon={Swords}
      description="A rule that did not finish proves nothing: the application may still have what it looks for."
    >
      <div className="flex flex-col gap-4">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          aria-label="Rules to show"
          value={onlyMissing ? "missing" : "all"}
          onValueChange={(value) => value && setOnlyMissing(value === "missing")}
        >
          <ToggleGroupItem value="all">All ({rules.length})</ToggleGroupItem>
          <ToggleGroupItem value="missing">
            Not fully tested ({missing.length})
          </ToggleGroupItem>
        </ToggleGroup>
        {shown.length === 0 ? (
          <EmptyState
            icon={CircleCheck}
            title="Every rule finished"
            description="ZAP ran each rule of the policy to its end."
          />
        ) : (
          <Table aria-label="Rules of the attack">
            <TableHeader>
              <TableRow>
                <TableHead>Rule</TableHead>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Requests</TableHead>
                <TableHead className="text-right">Alerts</TableHead>
                <TableHead className="text-right">Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((rule) => (
                <TableRow key={`${rule.host} ${rule.pluginId}`}>
                  <TableHead scope="row" className="h-auto py-2 whitespace-normal">
                    {rule.name}
                    <span className="block font-mono text-xs font-normal text-muted-foreground">
                      {rule.pluginId}
                      {hosts > 1 ? ` · ${rule.host}` : null}
                    </span>
                  </TableHead>
                  <TableCell className="whitespace-normal">
                    <ScanRuleStateBadge value={rule.state} />
                    {rule.reason ? (
                      <p className="mt-1 text-xs text-muted-foreground">{rule.reason}</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {NUMBER.format(rule.requests)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {NUMBER.format(rule.alerts)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {rule.state === "NOT_STARTED" ? "—" : formatDuration(rule.seconds)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </Panel>
  )
}
