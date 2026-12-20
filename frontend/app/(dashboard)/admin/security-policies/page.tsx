"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"

import {
  CheckboxField,
  FormAlert,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { RoleBadge } from "@/components/shared/badges"
import { LoadError } from "@/components/shared/load-error"
import { PageHeader } from "@/components/shared/page-header"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldGroup } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useSecurityPolicies,
  useUpdateSecurityPolicy,
} from "@/lib/api/administration"
import type { SecurityPolicy } from "@/lib/api/models"
import { GLOBAL_ROLES, ROLE_DESCRIPTIONS } from "@/lib/auth/permissions"
import { formatDateTime } from "@/lib/utils"

export default function SecurityPoliciesPage() {
  const { data: policies, error, refetch } = useSecurityPolicies()

  return (
    <div className="dashboard-enter space-y-6">
      <PageHeader
        title="Security policies"
        description="How each role signs in, and how long its sessions last."
      />
      {error && !policies ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {GLOBAL_ROLES.map((role) => {
            const policy = policies?.find((policy) => policy.role === role)
            return policy ? (
              <PolicyForm key={role} policy={policy} />
            ) : (
              <Skeleton key={role} className="h-96 rounded-3xl" />
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The same limits as the API: from 5 minutes to 24 hours. */
const minutes = z
  .string()
  .regex(/^\d+$/, "Enter a whole number of minutes.")
  .refine((value) => Number(value) >= 5 && Number(value) <= 1440, {
    message: "Between 5 and 1440 minutes (24 hours).",
  })

const schema = z
  .object({
    mfaRequired: z.boolean(),
    idleTimeoutMinutes: minutes,
    sessionMaxMinutes: minutes,
  })
  .refine(
    ({ idleTimeoutMinutes, sessionMaxMinutes }) =>
      Number(idleTimeoutMinutes) <= Number(sessionMaxMinutes),
    {
      path: ["idleTimeoutMinutes"],
      message: "It cannot be longer than the session itself.",
    },
  )

function PolicyForm({ policy }: { policy: SecurityPolicy }) {
  const { role, mfaRequired, idleTimeoutMinutes, sessionMaxMinutes } = policy
  const update = useUpdateSecurityPolicy()
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(schema),
    values: {
      mfaRequired,
      idleTimeoutMinutes: String(idleTimeoutMinutes),
      sessionMaxMinutes: String(sessionMaxMinutes),
    },
  })

  const submit = handleSubmit(async (values) => {
    try {
      await update.mutateAsync({
        role,
        body: {
          mfaRequired: values.mfaRequired,
          idleTimeoutMinutes: Number(values.idleTimeoutMinutes),
          sessionMaxMinutes: Number(values.sessionMaxMinutes),
        },
      })
    } catch (error) {
      showErrors(error, setError, [
        "mfaRequired",
        "idleTimeoutMinutes",
        "sessionMaxMinutes",
      ])
    }
  })

  return (
    <form noValidate onSubmit={submit}>
      <Card className="h-full">
        <CardHeader>
          <CardTitle>
            <RoleBadge role={role} />
          </CardTitle>
          <CardDescription className="first-letter:uppercase">
            {ROLE_DESCRIPTIONS[role]}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex-1">
          <FieldGroup>
            <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
            <CheckboxField
              control={control}
              name="mfaRequired"
              label="Require a second factor"
              disabled={role === "ADMIN"}
              description={
                role === "ADMIN"
                  ? "Always required for administrators."
                  : "Those without one have to set it up before anything else."
              }
            />
            <TextField
              control={control}
              name="idleTimeoutMinutes"
              label="Sign out after inactivity"
              description="In minutes."
              inputMode="numeric"
            />
            <TextField
              control={control}
              name="sessionMaxMinutes"
              label="Maximum session length"
              description="In minutes, however active they are."
              inputMode="numeric"
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-3 border-t pt-4">
          <SubmitButton pending={isSubmitting} disabled={!isDirty}>
            Save
          </SubmitButton>
          <p className="text-xs text-muted-foreground">
            {policy.updatedBy
              ? `Changed by ${policy.updatedBy.name} on ${formatDateTime(policy.updatedAt)}`
              : "Default values"}
          </p>
        </CardFooter>
      </Card>
    </form>
  )
}
