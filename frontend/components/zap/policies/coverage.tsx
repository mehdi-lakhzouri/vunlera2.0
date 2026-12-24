import { Panel } from "@/components/shared/panel"
import { RISK_LEVELS } from "@/components/zap/zap-meta"
import type { ZapPolicyRule } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/* What a policy tries, drawn: one square per active rule, the riskiest first. */

/** That of the worst alert it can raise. */
const levelOf = ({ alerts }: ZapPolicyRule) =>
  RISK_LEVELS.find(({ risk }) => alerts.some((alert) => alert.risk === risk)) ??
  RISK_LEVELS[RISK_LEVELS.length - 1]

/** Only the levels that hold a rule. */
export const byRisk = (rules: ZapPolicyRule[]) =>
  RISK_LEVELS.map((level) => ({
    ...level,
    rules: rules
      .filter((rule) => levelOf(rule) === level)
      .sort((a, b) => a.pluginId - b.pluginId),
  })).filter((level) => level.rules.length > 0)

export type RiskGroup = ReturnType<typeof byRisk>[number]

export const canRun = ({ available, dependenciesAvailable }: ZapPolicyRule) =>
  available && dependenciesAvailable

export const isTuned = ({ attackStrength, alertThreshold }: ZapPolicyRule) =>
  attackStrength !== "DEFAULT" || alertThreshold !== "DEFAULT"

export const ruleName = ({ name, pluginId }: Pick<ZapPolicyRule, "name" | "pluginId">) =>
  name ?? `Rule ${pluginId}`

const OFF = "border border-foreground/20 bg-muted/60"
const BLOCKED = "border border-dashed border-foreground/50 bg-transparent"
const DOT =
  "after:absolute after:inset-0 after:m-auto after:size-1 after:rounded-full after:bg-white"

/** Filled when on. Undefined: the policy does not name this rule. */
export const Square = ({
  rule,
  color,
  className,
  ...props
}: {
  rule: ZapPolicyRule | undefined
  color: string
} & React.ComponentProps<"span">) => (
  <span
    {...props}
    className={cn(
      "relative block rounded-[3px]",
      !rule?.enabled ? OFF : canRun(rule) ? color : BLOCKED,
      rule?.enabled && isTuned(rule) && DOT,
      className,
    )}
  />
)

export function CoverageLegend({
  levels,
  named = false,
}: {
  levels: RiskGroup[]
  /** The risks are already written next to their squares. */
  named?: boolean
}) {
  const has = (test: (rule: ZapPolicyRule) => boolean) =>
    levels.some(({ rules }) => rules.some((rule) => rule.enabled && test(rule)))
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
      {named ? (
        <Key square="bg-foreground/60">On</Key>
      ) : (
        levels.map(({ label, color }) => (
          <Key key={label} square={color}>
            {label}, on
          </Key>
        ))
      )}
      <Key square={OFF}>Off</Key>
      {has(isTuned) ? (
        <Key square={cn("relative bg-foreground/60", DOT)}>
          Its own strength or threshold
        </Key>
      ) : null}
      {has((rule) => !canRun(rule)) ? (
        <Key square={BLOCKED}>On, but cannot run in this ZAP</Key>
      ) : null}
    </ul>
  )
}

const Key = ({ square, children }: { square: string; children: React.ReactNode }) => (
  <li className="flex items-center gap-1.5">
    <span aria-hidden className={cn("size-3 rounded-[3px]", square)} />
    {children}
  </li>
)

/** Of one policy: how much of each risk it looks for. */
export function RiskCoverage({ rules }: { rules: ZapPolicyRule[] }) {
  const levels = byRisk(rules)
  return (
    <Panel
      title="What it looks for"
      description="One square per active rule of ZAP, from the most serious risk."
    >
      <dl className="mb-5 flex flex-col gap-4">
        {levels.map(({ label, color, rules }) => (
          <div
            key={label}
            className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[11rem_1fr] sm:items-center"
          >
            <dt className="text-sm">
              <span className="font-medium">{label}</span>{" "}
              <span className="text-muted-foreground tabular-nums">
                {rules.filter(({ enabled }) => enabled).length} of {rules.length} on
              </span>
            </dt>
            <dd aria-hidden className="flex flex-wrap gap-1">
              {rules.map((rule) => (
                <Square
                  key={rule.pluginId}
                  rule={rule}
                  color={color}
                  title={`${ruleName(rule)}: ${rule.enabled ? "on" : "off"}`}
                  className="size-4"
                />
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <CoverageLegend levels={levels} named />
    </Panel>
  )
}
