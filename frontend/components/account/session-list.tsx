"use client"

import { LogOut, Monitor, ShieldCheck, Smartphone } from "lucide-react"

import { LoadError } from "@/components/shared/load-error"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import type { Session } from "@/lib/api/models"
import { describeDevice, isMobile } from "@/lib/user-agent"
import { formatDateTime, formatRelativeTime } from "@/lib/utils"

/** Open sessions: one's own, or those of a user for an administrator. */
export function SessionList({
  query,
  onRevoke,
  revoking,
}: {
  query: {
    data?: Session[]
    error: unknown
    isPending: boolean
    refetch: () => unknown
  }
  onRevoke: (session: Session) => void
  /** Identifier of the session being closed. */
  revoking?: string
}) {
  if (query.isPending) {
    return (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-16 rounded-2xl" />
        <Skeleton className="h-16 rounded-2xl" />
      </div>
    )
  }
  if (!query.data) {
    return <LoadError error={query.error} onRetry={() => void query.refetch()} />
  }
  if (query.data.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed py-8 text-center text-sm text-muted-foreground">
        No open session.
      </p>
    )
  }

  return (
    <ItemGroup className="gap-2">
      {query.data.map((session) => {
        const device = describeDevice(session.userAgent)
        const Icon = isMobile(session.userAgent) ? Smartphone : Monitor
        return (
          <Item key={session.id} role="listitem" variant="outline" size="sm">
            <ItemMedia variant="icon">
              <Icon />
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="flex-wrap">
                {device}
                {session.current ? <Badge>This device</Badge> : null}
                {session.mfaVerified ? (
                  <Badge variant="secondary">
                    <ShieldCheck /> MFA
                  </Badge>
                ) : null}
              </ItemTitle>
              <ItemDescription className="line-clamp-none wrap-anywhere">
                {session.ipAddress ?? "Unknown address"} · active{" "}
                {formatRelativeTime(session.lastActiveAt)} · expires{" "}
                {formatDateTime(session.expiresAt)}
              </ItemDescription>
            </ItemContent>
            {session.current ? null : (
              <ItemActions>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Sign out ${device}`}
                  disabled={revoking === session.id}
                  onClick={() => onRevoke(session)}
                >
                  <LogOut className="size-3.5" /> Sign out
                </Button>
              </ItemActions>
            )}
          </Item>
        )
      })}
    </ItemGroup>
  )
}
