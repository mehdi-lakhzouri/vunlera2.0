"use client"

import { BookOpenCheck, RotateCcw, SlidersHorizontal } from "lucide-react"

import { RuleList } from "@/components/scans/wizard/rule-list"
import { LevelToggle } from "@/components/scans/wizard/level-toggle"
import { byRisk, canRun, ruleName } from "@/components/zap/policies/coverage"
import { levelLabel } from "@/components/zap/policies/policy-meta"
import { RuleProblems, RuleState } from "@/components/zap/policies/policy-rules"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import type { ActiveRule, ActiveScanSettings, ZapPolicyRule } from "@/lib/api/models"
import { useZapPolicyRuleSets } from "@/lib/api/zap-policies"
import {
  exceptionOf,
  levelsOf,
  MAX_RULES,
  runsByDefault,
  STRENGTHS,
  THRESHOLDS,
  type RuleLevels,
} from "@/lib/scan-attack"

/** The rules of the policy, and those that this scan runs in another way. */
export function AttackRules({
  policyId,
  attack,
  onChange,
}: {
  policyId: string
  attack: ActiveScanSettings
  /** Undefined: only to read. */
  onChange?: (rules: ActiveRule[]) => void
}) {
  const [query] = useZapPolicyRuleSets([policyId])
  // What the policy runs, then the others. The riskiest first, as in the policy itself.
  const rules = byRisk(query.data ?? [])
    .flatMap(({ risk, rules }) =>
      rules.map((rule) => ({ ...rule, risk, name: ruleName(rule) })),
    )
    .toSorted((one, other) => Number(runsByDefault(other)) - Number(runsByDefault(one)))
  const change = (pluginId: number, next: ActiveRule | null) =>
    onChange?.([
      ...attack.rules.filter((rule) => rule.pluginId !== pluginId),
      ...(next ? [next] : []),
    ])

  return (
    <RuleList
      info="Each rule tries one kind of attack. Fewer rules, or a lower strength, make a faster scan."
      description={
        onChange
          ? "Those of the policy. A change only holds for this scan: the policy stays as it is in ZAP. Beta and Alpha rules only run when you turn them on."
          : "Those of the policy, as they are in ZAP."
      }
      query={query}
      rules={rules}
      isChanged={(rule) => levelsOf(rule, attack).changed}
      changes={attack.rules.length}
      onReset={onChange && (() => onChange([]))}
      empty={{
        icon: BookOpenCheck,
        title: "This policy has no rule",
        description: "ZAP had no active rule when the policies were read.",
      }}
      note={(rule) => <RuleProblems rule={rule} />}
    >
      {(rule) => {
        const levels = levelsOf(rule, attack)
        const on = levels.alertThreshold !== "OFF"
        const full = attack.rules.length >= MAX_RULES && !levels.changed
        if (!onChange || !canRun(rule)) return <RuleState on={on} />
        return (
          <span className="flex items-center gap-2">
            {on ? (
              <LevelsButton
                rule={rule}
                levels={levels}
                disabled={full}
                onChange={(next) => change(rule.pluginId, next)}
              />
            ) : null}
            <Switch
              aria-label={`Run ${rule.name}`}
              checked={on}
              disabled={full}
              onCheckedChange={(next) =>
                change(rule.pluginId, switched(rule, next, attack))
              }
            />
          </span>
        )
      }}
    </RuleList>
  )
}

/** Back to the policy when it says the same, and an exception otherwise. */
const switched = (
  { pluginId, attackStrength, ...rule }: ZapPolicyRule,
  on: boolean,
  attack: ActiveScanSettings,
): ActiveRule | null =>
  runsByDefault(rule) === on
    ? null
    : exceptionOf(pluginId, {
        attackStrength: attack.attackStrength ?? attackStrength,
        alertThreshold: on ? (attack.alertThreshold ?? "DEFAULT") : "OFF",
      })

/** How hard one rule tries, and how sure it must be. */
function LevelsButton({
  rule: { pluginId, name },
  levels,
  disabled,
  onChange,
}: {
  rule: { pluginId: number; name: string }
  levels: RuleLevels & { changed: boolean }
  disabled: boolean
  onChange: (next: ActiveRule | null) => void
}) {
  const { attackStrength, alertThreshold, changed } = levels
  const set = (next: Partial<ActiveRule>) =>
    onChange({ ...exceptionOf(pluginId, levels), ...next })
  const text = `${levelLabel(attackStrength)} strength, ${levelLabel(alertThreshold).toLowerCase()} threshold`
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant={changed ? "secondary" : "ghost"}
          disabled={disabled}
          aria-label={`Levels of ${name}: ${text}`}
          title={text}
        >
          <SlidersHorizontal data-icon="inline-start" />
          {attackStrength === "DEFAULT" && alertThreshold === "DEFAULT"
            ? "As in the policy"
            : `${levelLabel(attackStrength)} / ${levelLabel(alertThreshold)}`}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <FieldGroup className="gap-4">
          <Field className="gap-2">
            <FieldLabel>Strength</FieldLabel>
            <LevelToggle
              label={`Strength of ${name}`}
              levels={STRENGTHS}
              value={attackStrength}
              onChange={(next) => set({ attackStrength: next })}
            />
            <FieldDescription className="text-xs">
              How many requests it sends.
            </FieldDescription>
          </Field>
          <Field className="gap-2">
            <FieldLabel>Threshold</FieldLabel>
            <LevelToggle
              label={`Threshold of ${name}`}
              levels={THRESHOLDS.filter((level) => level !== "OFF")}
              value={alertThreshold}
              onChange={(next) => set({ alertThreshold: next })}
            />
            <FieldDescription className="text-xs">
              How sure it must be before it reports something.
            </FieldDescription>
          </Field>
          {changed ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => onChange(null)}
            >
              <RotateCcw data-icon="inline-start" /> Back to the policy
            </Button>
          ) : null}
        </FieldGroup>
      </PopoverContent>
    </Popover>
  )
}
