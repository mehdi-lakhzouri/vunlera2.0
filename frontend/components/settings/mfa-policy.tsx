"use client"

import { ShieldCheck, ShieldOff } from "lucide-react"

import { RoleBadge } from "@/components/shared/badges"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { LoadError } from "@/components/shared/load-error"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  useSecurityPolicies,
  useUpdateSecurityPolicy,
} from "@/lib/api/administration"
import type { GlobalRole } from "@/lib/api/models"
import { GLOBAL_ROLES } from "@/lib/auth/permissions"
import { useSession } from "@/lib/auth/session"
import { humanize } from "@/lib/utils"

/** Whether each role needs a second factor. For administrators. */
export function MfaPolicy() {
  const { data: policies, error, refetch } = useSecurityPolicies()
  const { refresh } = useSession()
  const update = useUpdateSecurityPolicy({ inlineError: false })
  const [dialog, confirm] = useConfirm()

  const save = (role: GlobalRole, mfaRequired: boolean) =>
    update.mutate(
      { role, body: { mfaRequired } },
      // It may also be the role of whoever changes it.
      { onSuccess: () => void refresh() },
    )

  const change = (role: GlobalRole, required: boolean) => {
    if (required) return save(role, true)
    confirm({
      icon: ShieldOff,
      title: `Turn off the second factor for ${humanize(role)}?`,
      description:
        "A stolen password will be enough to sign in to these accounts. The other administrators are told.",
      confirmLabel: "Turn off",
      destructive: true,
      onConfirm: () => save(role, false),
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="size-4" /> Two-factor sign-in, by role
        </CardTitle>
        <CardDescription>
          On: every account of the role needs a second factor. Off: a password is
          enough, but an account that has an authenticator app still gives its
          code until the app is removed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && !policies ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          <ItemGroup className="gap-2">
            {GLOBAL_ROLES.map((role) => {
              const policy = policies?.find((policy) => policy.role === role)
              if (!policy) return <Skeleton key={role} className="h-14 rounded-2xl" />
              const { mfaRequired } = policy
              return (
                <Item key={role} role="listitem" variant="outline" size="sm">
                  <ItemContent>
                    <ItemTitle>
                      <RoleBadge role={role} />
                    </ItemTitle>
                    <ItemDescription>
                      {mfaRequired
                        ? "Second factor required"
                        : "Password alone accepted"}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Switch
                      checked={mfaRequired}
                      disabled={update.isPending}
                      onCheckedChange={(required) => change(role, required)}
                      aria-label={`Require a second factor for ${humanize(role)}`}
                    />
                  </ItemActions>
                </Item>
              )
            })}
          </ItemGroup>
        )}
      </CardContent>
      {dialog}
    </Card>
  )
}
