"use client"

import Link from "next/link"
import { useFormContext, useWatch } from "react-hook-form"
import { ArrowUpRight, Globe, KeyRound } from "lucide-react"

import { METHODS, MethodIcon, STATUSES } from "@/components/auth-profiles/auth-meta"
import { ChoiceField } from "@/components/forms/choice-field"
import { FormField } from "@/components/forms/fields"
import { SearchSelect, type PickerProps } from "@/components/forms/search-select"
import { AuthProfileStatusBadge } from "@/components/shared/badges"
import { EmptyState } from "@/components/shared/empty-state"
import { InfoTip } from "@/components/shared/info-tip"
import { LoadError } from "@/components/shared/load-error"
import { profilesHref } from "@/components/targets/use-target-actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { FieldGroup } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import type { AuthProfile, Target } from "@/lib/api/models"
import { useAuthProfile, useAuthProfiles } from "@/lib/api/auth-profiles"
import type { ScanValues } from "@/lib/scan-values"
import { formatDateTime } from "@/lib/utils"

const ACCESS = [
  {
    value: "ANONYMOUS",
    label: "Anonymous",
    icon: Globe,
    hint: "ZAP only sees what any visitor sees.",
  },
  {
    value: "SIGNED_IN",
    label: "Signed in",
    icon: KeyRound,
    hint: "ZAP signs in first with a test account, and proves it.",
  },
]

/** Whether the scan signs in, and with which profile of the target. */
export function AccessCard({ target }: { target: Target | undefined }) {
  const { control } = useFormContext<ScanValues>()
  const [access, id] = useWatch({ control, name: ["access", "authProfileId"] })
  return (
    <Card>
      <CardContent>
        <FieldGroup>
          <ChoiceField
            control={control}
            name="access"
            label="How ZAP visits it"
            choices={ACCESS}
          />
          {access === "ANONYMOUS" ? null : target ? (
            <ProfileField key={target.id} target={target} id={id} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Choose a target first: a profile belongs to one target.
            </p>
          )}
        </FieldGroup>
      </CardContent>
    </Card>
  )
}

function ProfileField({ target, id }: { target: Target; id: string | null }) {
  const { control } = useFormContext<ScanValues>()
  const place = { projectId: target.projectId, targetId: target.id }
  const all = useAuthProfiles(place, { limit: 1 })
  const profile = useAuthProfile({ ...place, id: id ?? "" }, !!id)

  if (all.data?.data.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed">
        <EmptyState
          icon={KeyRound}
          title="This target has no profile yet"
          description="A profile says how to sign in, with which test account, and how to prove it."
        >
          <Button variant="outline" size="sm" asChild>
            <Link href={profilesHref(target)}>
              Create one on the target <ArrowUpRight data-icon="inline-end" />
            </Link>
          </Button>
        </EmptyState>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3 animate-in fade-in-0 motion-reduce:animate-none">
      <FormField
        control={control}
        name="authProfileId"
        icon={KeyRound}
        label="Authentication profile"
        need="required"
        info={
          <InfoTip label="About the authentication profile">
            Only a verified profile can sign in for a scan. Its credentials stay with
            it: nobody sees them here.
          </InfoTip>
        }
      >
        {({ value, onChange, ...field }) => (
          <ProfilePicker
            {...field}
            within={`${target.projectId}/${target.id}`}
            placeholder="Choose a profile"
            value={
              value ? { id: String(value), label: profile.data?.name ?? "…" } : null
            }
            onChange={(option) => onChange(option?.id ?? null)}
          />
        )}
      </FormField>
      {!id ? null : profile.data ? (
        <Chosen profile={profile.data} target={target} />
      ) : profile.error ? (
        <LoadError error={profile.error} onRetry={() => void profile.refetch()} />
      ) : (
        <Skeleton className="h-20 rounded-2xl" />
      )}
    </div>
  )
}

function useProfileOptions(
  search: string | undefined,
  enabled: boolean,
  within: string,
) {
  const [projectId, targetId] = within.split("/")
  const { data, error } = useAuthProfiles(
    { projectId, targetId },
    { search, limit: 50 },
    enabled,
  )
  const options = data?.data.map(({ id, name, role, method, status }) => ({
    id,
    label: name,
    hint: `${role} · ${METHODS[method].label}`,
    mark: <AuthProfileStatusBadge value={status} />,
  }))
  return { options, error }
}

/** `within` is the project, then the target. */
const ProfilePicker = (props: PickerProps & { within: string }) => (
  <SearchSelect {...props} useOptions={useProfileOptions} />
)

/** Whose account it is, and what the last test proved. */
function Chosen({ profile, target }: { profile: AuthProfile; target: Target }) {
  const { status, method, role, testIdentity, verifiedAt } = profile
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-2xl border bg-muted/25 p-3">
      <MethodIcon method={method} />
      <div className="min-w-0 flex-1 basis-64 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{role}</span>
          <AuthProfileStatusBadge value={status} />
        </p>
        <p className="mt-0.5 text-xs text-pretty text-muted-foreground">
          {STATUSES[status].text}
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Signs in as <span className="text-foreground">{testIdentity}</span>
          {verifiedAt ? `, last proven on ${formatDateTime(verifiedAt)}` : null}
        </p>
      </div>
      <Button variant="outline" size="sm" asChild>
        <Link href={profilesHref(target)}>
          See the profiles <ArrowUpRight data-icon="inline-end" />
        </Link>
      </Button>
    </div>
  )
}
