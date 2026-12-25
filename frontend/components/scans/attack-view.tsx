import Link from "next/link"

import { OwnRules } from "@/components/scans/own-rules"
import { SettingList } from "@/components/scans/setting-field"
import { STEPS } from "@/components/scans/scan-meta"
import { Panel } from "@/components/shared/panel"
import { policyHref } from "@/components/zap/policies/policy-details"
import { levelLabel } from "@/components/zap/policies/policy-meta"
import { Badge } from "@/components/ui/badge"
import type {
  ActiveScanSettings,
  EffectiveActiveRule,
  ScanConfiguration,
} from "@/lib/api/models"
import { useZapPolicy } from "@/lib/api/zap-policies"
import {
  BODY_FORMAT_VALUES,
  BODY_FORMATS,
  changesRules,
  INPUT_VALUES,
  INPUTS,
  LOCATIONS,
  sorted,
  SWITCH_VALUES,
  SWITCHES,
} from "@/lib/scan-attack"
import { humanize } from "@/lib/utils"

/* What an attack does, only to read: in the wizard and on the page of a scan. */

const Line = ({
  label,
  none,
  values,
}: {
  label: string
  none: string
  values: readonly { key: string; text: React.ReactNode }[]
}) => (
  <div className="flex flex-col gap-1.5">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd>
      {values.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {values.map(({ key, text }) => (
            <li key={key}>
              <Badge variant="secondary">{text}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-sm">{none}</span>
      )}
    </dd>
  </div>
)

/** Where it writes its attacks, and how. */
export function AttackOptions({ attack }: { attack: ActiveScanSettings }) {
  const { inputs, bodyFormats, excludedParameters } = attack
  return (
    <dl className="flex flex-col gap-4">
      <Line
        label="Attacked"
        none="Nothing"
        values={sorted(inputs, INPUT_VALUES).map((key) => ({
          key,
          text: INPUTS[key].label,
        }))}
      />
      {inputs.includes("POST_DATA") ? (
        <Line
          label="Bodies read value by value"
          none="None"
          values={sorted(bodyFormats, BODY_FORMAT_VALUES).map((key) => ({
            key,
            text: BODY_FORMATS[key],
          }))}
        />
      ) : null}
      <Line
        label="Parameters left alone"
        none="None"
        values={excludedParameters.map(({ name, location }) => ({
          key: `${location} ${name}`,
          text: (
            <>
              <span className="font-mono">{name}</span>
              <span className="font-normal text-muted-foreground">
                {LOCATIONS[location]}
              </span>
            </>
          ),
        }))}
      />
      <Line
        label="Also on"
        none="Nothing else"
        values={SWITCH_VALUES.filter((key) => attack[key]).map((key) => ({
          key,
          text: SWITCHES[key].label,
        }))}
      />
    </dl>
  )
}

const asIn = (level: string | null) => (level ? humanize(level) : "As in the policy")

/** The attack of a scan. A draft has neither its frozen policy nor its rules. */
export function AttackPanel({
  attack,
  policyId,
  configuration,
}: {
  attack: ActiveScanSettings
  policyId: string | null
  configuration: Pick<ScanConfiguration, "activePolicy" | "activeRules"> | null
}) {
  const { icon: Icon } = STEPS.ACTIVE_SCAN
  const rules = configuration?.activeRules
  return (
    <Panel
      title="Attack"
      icon={Icon}
      description="What ZAP sends to the pages that were found."
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <p className="text-sm">
            Policy:{" "}
            <PolicyName
              id={configuration?.activePolicy?.id ?? policyId}
              name={configuration?.activePolicy?.name}
            />
            {rules && rules.length > 0 ? (
              <span className="text-muted-foreground">
                , {rules.length} {rules.length === 1 ? "rule runs" : "rules run"}
              </span>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {changesRules(attack)
              ? "ZAP runs a temporary copy with the changes of this scan, then deletes it."
              : "Used as it is in ZAP."}
          </p>
        </div>
        <SettingList section="activeScan" settings={{ activeScan: attack }} />
        <p className="text-sm">
          Strength:{" "}
          <strong className="font-medium">{asIn(attack.attackStrength)}</strong>
          <span className="text-muted-foreground"> · </span>
          Threshold:{" "}
          <strong className="font-medium">{asIn(attack.alertThreshold)}</strong>
        </p>
        <AttackOptions attack={attack} />
        <ChangedRules attack={attack} running={rules} />
      </div>
    </Panel>
  )
}

/** The rules that this scan treats differently from the policy. */
function ChangedRules({
  attack: { rules },
  running,
}: {
  attack: ActiveScanSettings
  running: readonly EffectiveActiveRule[] | undefined
}) {
  if (rules.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-foreground">Rules with levels of their own</p>
      <OwnRules
        type="ACTIVE"
        rules={rules.map(({ pluginId, attackStrength, alertThreshold }) => {
          const off = running
            ? !running.some((rule) => rule.pluginId === pluginId)
            : alertThreshold === "OFF"
          return {
            pluginId,
            levels: off
              ? "Off"
              : `${levelLabel(attackStrength)} / ${levelLabel(alertThreshold)}`,
          }
        })}
      />
    </div>
  )
}

/** The name it had when the scan was validated, or the one it has now. */
export function PolicyName({ id, name }: { id: string | null; name?: string }) {
  const { data, error } = useZapPolicy(id ?? "", !!id && !name)
  if (!id) return <span className="text-muted-foreground">Not chosen yet</span>
  const shown = name ?? data?.name
  if (!shown) {
    return (
      <span className="text-muted-foreground">
        {error ? "No longer in the catalog" : "…"}
      </span>
    )
  }
  return (
    <Link
      href={policyHref(id)}
      className="rounded-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
    >
      {shown}
    </Link>
  )
}
