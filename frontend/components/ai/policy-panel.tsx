"use client"

import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  CalendarDays,
  CalendarRange,
  Gauge,
  Layers,
  OctagonPause,
  Power,
  Ruler,
  ShieldCheck,
} from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { formatUsd } from "@/components/ai/ai-meta"
import {
  CheckboxField,
  FormAlert,
  showErrors,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldGroup, FieldSeparator } from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  useAiPolicy,
  useAiUsage,
  useSetAiEnabled,
  useUpdateAiPolicy,
} from "@/lib/api/ai"
import type { AiPolicy } from "@/lib/api/models"
import { cn, formatDateTime } from "@/lib/utils"

export function PolicyPanel() {
  const { data: policy, error, refetch } = useAiPolicy()
  if (error && !policy) {
    return <AiLoadError error={error} onRetry={() => void refetch()} />
  }
  if (!policy) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-28 rounded-3xl" />
        <Skeleton className="h-96 rounded-3xl" />
      </div>
    )
  }
  return (
    <>
      <KillSwitch policy={policy} />
      <LimitsForm policy={policy} />
    </>
  )
}

/** Applies at once, without the rest of the form. */
function KillSwitch({ policy }: { policy: AiPolicy }) {
  const setEnabled = useSetAiEnabled()
  const [dialog, confirm] = useConfirm()
  const { enabled } = policy

  const change = (next: boolean) => {
    const send = () =>
      setEnabled.mutate(next, {
        onSuccess: () =>
          toast.success(next ? "AI calls allowed again." : "Every AI call is stopped."),
      })
    if (next) return send()
    confirm({
      icon: OctagonPause,
      title: "Stop every AI call?",
      description:
        "Calls in progress finish; every new one is refused until you allow them again. Scans and settings keep working.",
      confirmLabel: "Stop AI calls",
      onConfirm: send,
    })
  }

  return (
    <Card className={cn(!enabled && "ring-destructive/40")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Power className="size-4" /> AI calls
          <Badge variant={enabled ? "secondary" : "destructive"}>
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                enabled ? "bg-green-500" : "bg-destructive-foreground",
              )}
            />
            {enabled ? "Allowed" : "Stopped"}
          </Badge>
        </CardTitle>
        <CardDescription>
          {enabled
            ? "The emergency stop: one switch refuses every call to every provider."
            : "Every call to a provider is refused. Turn this on to allow them again."}
        </CardDescription>
        <CardAction>
          <Switch
            checked={enabled}
            disabled={setEnabled.isPending}
            onCheckedChange={change}
            aria-label="Allow AI calls"
          />
        </CardAction>
      </CardHeader>
      {dialog}
    </Card>
  )
}

const integer = (min: number, max: number, unit: string) =>
  z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && +value >= min && +value <= max, {
      message: `A whole number of ${unit}, from ${min} to ${max.toLocaleString("en-US")}.`,
    })

const budget = z
  .string()
  .trim()
  .refine((value) => /^\d+(\.\d{1,6})?$/.test(value) && +value <= 1_000_000, {
    message: "An amount in USD, such as 25 or 12.50.",
  })

const schema = z
  .object({
    dailyBudgetUsd: budget,
    monthlyBudgetUsd: budget,
    maxTokensPerRequest: integer(1, 10_000_000, "tokens"),
    maxRequestsPerMinute: integer(1, 10_000, "requests"),
    maxConcurrentRequests: integer(1, 1_000, "requests"),
    fallbackEnabled: z.boolean(),
    sensitiveDataRedaction: z.boolean(),
    description: z.string().trim().max(500, "At most 500 characters."),
  })
  .refine(
    ({ dailyBudgetUsd, monthlyBudgetUsd }) => +dailyBudgetUsd <= +monthlyBudgetUsd,
    {
      path: ["dailyBudgetUsd"],
      message: "A day cannot cost more than the month.",
    },
  )

type Values = z.infer<typeof schema>

const toValues = (policy: AiPolicy): Values => ({
  dailyBudgetUsd: String(policy.dailyBudgetUsd),
  monthlyBudgetUsd: String(policy.monthlyBudgetUsd),
  maxTokensPerRequest: String(policy.maxTokensPerRequest),
  maxRequestsPerMinute: String(policy.maxRequestsPerMinute),
  maxConcurrentRequests: String(policy.maxConcurrentRequests),
  fallbackEnabled: policy.fallbackEnabled,
  sensitiveDataRedaction: policy.sensitiveDataRedaction,
  description: policy.description ?? "",
})

function LimitsForm({ policy }: { policy: AiPolicy }) {
  const update = useUpdateAiPolicy()
  const usage = useAiUsage(30)
  const [dialog, confirm] = useConfirm()
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    values: toValues(policy),
  })
  const redaction = useWatch({ control, name: "sensitiveDataRedaction" })

  const save = async (values: Values) => {
    try {
      await update.mutateAsync({
        dailyBudgetUsd: Number(values.dailyBudgetUsd),
        monthlyBudgetUsd: Number(values.monthlyBudgetUsd),
        maxTokensPerRequest: Number(values.maxTokensPerRequest),
        maxRequestsPerMinute: Number(values.maxRequestsPerMinute),
        maxConcurrentRequests: Number(values.maxConcurrentRequests),
        fallbackEnabled: values.fallbackEnabled,
        sensitiveDataRedaction: values.sensitiveDataRedaction,
        description: values.description || null,
      })
      toast.success("Policy saved.")
    } catch (error) {
      showErrors(error, setError, [
        "dailyBudgetUsd",
        "monthlyBudgetUsd",
        "maxTokensPerRequest",
        "maxRequestsPerMinute",
        "maxConcurrentRequests",
        "description",
      ])
    }
  }

  const submit = handleSubmit((values) => {
    // Sending secrets to a provider deserves a second thought.
    if (policy.sensitiveDataRedaction && !values.sensitiveDataRedaction) {
      confirm({
        icon: ShieldCheck,
        title: "Send secrets and e-mail addresses to the providers?",
        description:
          "Without redaction, tokens, passwords and addresses found in evidence reach the provider as they are. Keep it on unless a contract covers this data.",
        confirmLabel: "Turn redaction off",
        destructive: true,
        onConfirm: () => void save(values),
      })
      return
    }
    return save(values)
  })

  const spent = usage.data

  return (
    <form noValidate onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Budgets and limits</CardTitle>
          <CardDescription>
            Checked before every call, by every process of the engine. A call
            that would go over is refused, never sent.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
            <div className="grid gap-5 md:grid-cols-2">
              <BudgetField
                control={control}
                name="dailyBudgetUsd"
                icon={CalendarDays}
                label="Daily budget"
                spent={spent?.spentTodayUsd}
                limit={policy.dailyBudgetUsd}
                period="today"
              />
              <BudgetField
                control={control}
                name="monthlyBudgetUsd"
                icon={CalendarRange}
                label="Monthly budget"
                spent={spent?.spentThisMonthUsd}
                limit={policy.monthlyBudgetUsd}
                period="this month"
              />
            </div>
            <FieldSeparator />
            <div className="grid gap-5 md:grid-cols-3">
              <TextField
                control={control}
                name="maxTokensPerRequest"
                icon={Ruler}
                label="Tokens per request"
                description="Prompt and answer together."
                inputMode="numeric"
              />
              <TextField
                control={control}
                name="maxRequestsPerMinute"
                icon={Gauge}
                label="Requests per minute"
                description="Across every process."
                inputMode="numeric"
              />
              <TextField
                control={control}
                name="maxConcurrentRequests"
                icon={Layers}
                label="At the same time"
                description="Requests waiting for a provider."
                inputMode="numeric"
              />
            </div>
            <FieldSeparator />
            <div className="grid gap-5 md:grid-cols-2">
              <CheckboxField
                control={control}
                name="sensitiveDataRedaction"
                label="Hide secrets and e-mail addresses from providers"
                description={
                  redaction
                    ? "Replaced before the prompt leaves Vunlera."
                    : "Off: evidence reaches the provider as it is."
                }
              />
              <CheckboxField
                control={control}
                name="fallbackEnabled"
                label="Use fallback models"
                description="When a primary model fails, its profile's fallback answers."
              />
            </div>
            <TextareaField
              control={control}
              name="description"
              label="Notes (optional)"
              placeholder="Who approved these limits, and why"
              rows={2}
              maxLength={500}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-wrap justify-between gap-3 border-t pt-4">
          <p className="text-xs text-muted-foreground">
            Changed on {formatDateTime(policy.updatedAt)}. Saving asks for a
            recent sign-in.
          </p>
          <SubmitButton pending={isSubmitting} disabled={!isDirty}>
            Save policy
          </SubmitButton>
        </CardFooter>
      </Card>
      {dialog}
    </form>
  )
}

function BudgetField({
  control,
  name,
  icon,
  label,
  spent,
  limit,
  period,
}: {
  control: ReturnType<typeof useForm<Values>>["control"]
  name: "dailyBudgetUsd" | "monthlyBudgetUsd"
  icon: React.ComponentProps<typeof TextField>["icon"]
  label: string
  /** Undefined while the usage loads. */
  spent: number | undefined
  limit: number
  period: string
}) {
  const share = limit > 0 && spent !== undefined ? Math.min(100, (spent / limit) * 100) : 0
  return (
    <div className="space-y-2">
      <TextField
        control={control}
        name={name}
        icon={icon}
        label={
          <>
            {label}
            <span className="font-normal text-muted-foreground">(USD)</span>
          </>
        }
        inputMode="decimal"
      />
      <div className="space-y-1">
        <Progress
          value={share}
          aria-label={`${label} used`}
          className={cn(share >= 90 && "*:bg-destructive", share >= 70 && share < 90 && "*:bg-orange-500")}
        />
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          {spent === undefined
            ? "Loading what was spent…"
            : `${formatUsd(spent)} spent ${period}, of ${formatUsd(limit)}`}
          <InfoTip label={`How the ${label.toLowerCase()} is counted`}>
            Estimated from the tokens and the prices of each model. A call is
            refused when its worst case would go over.
          </InfoTip>
        </p>
      </div>
    </div>
  )
}
