"use client"

import Link from "next/link"
import { Ban, LogOut, ScrollText, Trash2 } from "lucide-react"

import { SessionList } from "@/components/account/session-list"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { RoleBadge, UserStatusBadge } from "@/components/shared/badges"
import { useConfirm } from "@/components/shared/confirm-dialog"
import {
  DetailField,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { UserAvatar } from "@/components/shared/user-avatar"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { User, UserSummary } from "@/lib/api/models"
import {
  useRevokeUserSession,
  useRevokeUserSessions,
  useUser,
  useUserSessions,
} from "@/lib/api/users"
import { formatDateTime, humanize } from "@/lib/utils"

export function UserSheet({
  user,
  open,
  onOpenChange,
  actions,
}: {
  /** The row of the list, shown while the details load. */
  user: UserSummary
  open: boolean
  onOpenChange: (open: boolean) => void
  actions: (user: UserSummary) => Action[]
}) {
  const { data: details, error, refetch } = useUser(user.id, open)
  const current = details ?? user

  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      media={
        <UserAvatar
          name={current.name}
          tone="soft"
          className="size-14 rounded-2xl after:rounded-2xl *:data-[slot=avatar-fallback]:text-base"
        />
      }
      title={current.name}
      description={current.email}
      badges={
        <>
          <RoleBadge role={current.role} />
          <UserStatusBadge value={current.status} />
          <Badge variant={current.mfaEnabled ? "secondary" : "outline"}>
            {current.mfaEnabled ? "Two factors on" : "Two factors off"}
          </Badge>
        </>
      }
      footer={
        <>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/audit-logs?userId=${user.id}`}>
              <ScrollText className="size-4" /> Activity
            </Link>
          </Button>
          <div className="ml-auto">
            <ActionsMenu
              label={`Actions for ${current.name}`}
              actions={actions(current)}
            >
              <Button size="sm">Manage</Button>
            </ActionsMenu>
          </div>
        </>
      }
    >
      {details ? (
        <UserDetails user={details} />
      ) : error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-48 rounded-3xl" />
          <Skeleton className="h-32 rounded-3xl" />
        </div>
      )}
    </DetailSheet>
  )
}

function UserDetails({ user }: { user: User }) {
  const { suspension, deletion } = user
  return (
    <>
      {suspension ? (
        <Alert className="border-orange-500/40 bg-orange-500/10">
          <Ban />
          <AlertTitle>
            Suspended{suspension.by ? ` by ${suspension.by.name}` : ""}
            {suspension.since ? ` on ${formatDateTime(suspension.since)}` : ""}
          </AlertTitle>
          <AlertDescription>
            <p>{suspension.reason}</p>
            <p>
              {suspension.expiresAt
                ? `Ends on ${formatDateTime(suspension.expiresAt)}.`
                : "Lasts until an administrator lifts it."}
            </p>
          </AlertDescription>
        </Alert>
      ) : null}
      {deletion ? (
        <Alert variant="destructive" className="border-destructive/40">
          <Trash2 />
          <AlertTitle>
            Deleted{deletion.by ? ` by ${deletion.by.name}` : ""} on{" "}
            {formatDateTime(deletion.at)}
          </AlertTitle>
          <AlertDescription>
            Restore the account, or erase it permanently.
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs defaultValue="profile">
        <TabsList className="w-full">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="access">Access</TabsTrigger>
          <TabsTrigger value="sessions">Sessions</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-2">
          <DetailSection title="Identity">
            <DetailField label="First name">{user.firstName}</DetailField>
            <DetailField label="Last name">{user.lastName}</DetailField>
            <DetailField label="Phone">{user.phone}</DetailField>
            <DetailField label="E-mail">
              {user.emailVerified ? "Verified" : "Not verified"}
            </DetailField>
            <DetailField label="Created">{formatDateTime(user.createdAt)}</DetailField>
            <DetailField label="Updated">{formatDateTime(user.updatedAt)}</DetailField>
            <DetailField label="Identifier" mono wide>
              {user.id}
            </DetailField>
          </DetailSection>
        </TabsContent>

        <TabsContent value="access" className="mt-2">
          <DetailSection
            title="Access"
            description="How they sign in, and what they reach."
          >
            <DetailField label="Last sign-in">
              {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never"}
            </DetailField>
            <DetailField label="Last method">
              {user.lastLoginMethod ? humanize(user.lastLoginMethod) : null}
            </DetailField>
            <DetailField label="Second factor">
              {user.mfaEnabled ? "Set up" : "None"}
            </DetailField>
            <DetailField label="Passkeys">{String(user.passkeyCount)}</DetailField>
            <DetailField label="Projects owned">
              {String(user.ownedProjectCount)}
            </DetailField>
            <DetailField label="Project memberships">
              {String(user.membershipCount)}
            </DetailField>
          </DetailSection>
        </TabsContent>

        <TabsContent value="sessions" className="mt-2">
          <UserSessions user={user} />
        </TabsContent>
      </Tabs>
    </>
  )
}

function UserSessions({ user }: { user: User }) {
  const query = useUserSessions(user.id)
  const revoke = useRevokeUserSession()
  const revokeAll = useRevokeUserSessions()
  const [dialog, confirm] = useConfirm()

  return (
    <div className="space-y-3">
      <SessionList
        query={query}
        revoking={revoke.isPending ? revoke.variables.id : undefined}
        onRevoke={({ id }) => revoke.mutate({ userId: user.id, id })}
      />
      {query.data?.length ? (
        <Button
          variant="outline"
          className="w-full"
          disabled={revokeAll.isPending}
          onClick={() =>
            confirm({
              icon: LogOut,
              title: `Sign ${user.name} out everywhere?`,
              description:
                "Every session is closed. They can sign in again at once.",
              confirmLabel: "Sign out everywhere",
              destructive: true,
              onConfirm: () => revokeAll.mutate(user.id),
            })
          }
        >
          <LogOut className="size-4" /> Sign out everywhere
        </Button>
      ) : null}
      {dialog}
    </div>
  )
}
