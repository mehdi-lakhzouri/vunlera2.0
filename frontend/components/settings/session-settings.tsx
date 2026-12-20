"use client"

import { LogOut } from "lucide-react"

import { SessionList } from "@/components/account/session-list"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from "@/lib/api/account"

export function SessionSettings() {
  const sessions = useSessions()
  const revoke = useRevokeSession()
  const revokeOthers = useRevokeOtherSessions()
  const [dialog, confirm] = useConfirm()
  const hasOthers = sessions.data?.some(({ current }) => !current)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Active sessions</CardTitle>
        <CardDescription>
          The devices signed in to your account. Sign out any you do not
          recognise, then change your password.
        </CardDescription>
        {hasOthers ? (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              disabled={revokeOthers.isPending}
              onClick={() =>
                confirm({
                  icon: LogOut,
                  title: "Sign out every other device?",
                  description: "This device stays signed in.",
                  confirmLabel: "Sign out others",
                  destructive: true,
                  onConfirm: () => revokeOthers.mutate(),
                })
              }
            >
              <LogOut className="size-3.5" /> Sign out others
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        <SessionList
          query={sessions}
          onRevoke={({ id }) => revoke.mutate(id)}
          revoking={revoke.isPending ? revoke.variables : undefined}
        />
      </CardContent>
      {dialog}
    </Card>
  )
}
