"use client"

import * as React from "react"
import Link from "next/link"
import { useFormContext, useWatch } from "react-hook-form"
import { ListChecks } from "lucide-react"

import { FormField } from "@/components/forms/fields"
import { SearchSelect, type PickerProps } from "@/components/forms/search-select"
import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import { InfoTip } from "@/components/shared/info-tip"
import { LoadError } from "@/components/shared/load-error"
import { describePolicy } from "@/components/zap/policies/policy-details"
import { RuleCoverage, STATUSES } from "@/components/zap/policies/policy-meta"
import { PolicySheet } from "@/components/zap/policies/policy-sheet"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapPolicy } from "@/lib/api/models"
import { useZapPolicies, useZapPolicy } from "@/lib/api/zap-policies"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import type { ScanValues } from "@/lib/scan-values"
import { returnFocusTo } from "@/lib/utils"

function usePolicyOptions(search: string | undefined, enabled: boolean) {
  const { data, error } = useZapPolicies({ search, limit: 50 }, enabled)
  const options = data?.data.map(
    ({ id, name, status, enabledRules, disabledRules }) => ({
      id,
      label: name,
      hint: `${enabledRules} of ${enabledRules + disabledRules} rules on`,
      mark: status === "AVAILABLE" ? null : <ZapPolicyStatusBadge value={status} />,
    }),
  )
  return { options, error }
}

const PolicyPicker = (props: PickerProps) => (
  <SearchSelect {...props} useOptions={usePolicyOptions} />
)

/** Which rules attack: a policy of ZAP, which Vunlera never changes. */
export function AttackPolicy() {
  const { control } = useFormContext<ScanValues>()
  const id = useWatch({ control, name: "policyId" })
  const policy = useZapPolicy(id ?? "", !!id)
  const catalog = useZapPolicies({ limit: 1 })

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <FormField
          control={control}
          name="policyId"
          icon={ListChecks}
          label="Attack policy"
          need="required"
          info={
            <InfoTip label="About the attack policy">
              A policy of ZAP says which rules attack, and how hard. You can change its
              rules below for this scan only.
            </InfoTip>
          }
        >
          {({ value, onChange, ...field }) => (
            <PolicyPicker
              {...field}
              placeholder="Choose a policy"
              value={
                value ? { id: String(value), label: policy.data?.name ?? "…" } : null
              }
              onChange={(option) => onChange(option?.id ?? null)}
            />
          )}
        </FormField>
        {catalog.data?.data.length === 0 ? (
          <Alert>
            <ListChecks />
            <AlertTitle>The catalog of policies is empty</AlertTitle>
            <AlertDescription>
              An administrator reads the policies of ZAP from{" "}
              <Link href={tabHref(ZAP_PAGE, "policies")}>its page</Link>.
            </AlertDescription>
          </Alert>
        ) : null}
        {!id ? null : policy.data ? (
          <Chosen policy={policy.data} />
        ) : policy.error ? (
          <LoadError error={policy.error} onRetry={() => void policy.refetch()} />
        ) : (
          <Skeleton className="h-20 rounded-2xl" />
        )}
      </CardContent>
    </Card>
  )
}

/** What the policy holds, and whether a scan can use it. */
function Chosen({ policy }: { policy: ZapPolicy }) {
  const [open, setOpen] = React.useState(false)
  const button = React.useRef<HTMLButtonElement>(null)
  const { icon: Icon, tone, title, text } = STATUSES[policy.status]
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border bg-muted/25 p-3 animate-in fade-in-0 motion-reduce:animate-none">
        <p className="min-w-0 flex-1 basis-64 text-sm text-pretty text-muted-foreground">
          {describePolicy(policy)}
        </p>
        <RuleCoverage policy={policy} />
        <Button
          ref={button}
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
        >
          See the policy
        </Button>
      </div>
      {policy.status === "AVAILABLE" ? null : (
        <Alert className={tone}>
          <Icon />
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription>
            {text} A scan cannot use it as it is: choose another policy.
          </AlertDescription>
        </Alert>
      )}
      <PolicySheet
        policy={policy}
        open={open}
        onOpenChange={setOpen}
        onCloseAutoFocus={(event) => returnFocusTo(button.current)(event)}
      />
    </>
  )
}
