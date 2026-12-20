"use client"

import * as React from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { X } from "lucide-react"

import { AuditLogTable } from "@/components/audit/audit-log-table"
import { LoadError } from "@/components/shared/load-error"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useUser } from "@/lib/api/users"

export default function AuditLogsPage() {
  return (
    <React.Suspense>
      <AuditLogs />
    </React.Suspense>
  )
}

function AuditLogs() {
  const userId = useSearchParams().get("userId") ?? undefined
  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit logs"
        description="Security and compliance event traceability. Events cannot be changed or removed."
      />
      {userId ? <UserScope id={userId} /> : null}
      {/* Another user, another list: start from its first page. */}
      <AuditLogTable key={userId} scope={{ userId }} />
    </div>
  )
}

function UserScope({ id }: { id: string }) {
  const { data: user, error, refetch } = useUser(id)
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      What they did, and what was done to them:
      <Badge variant="secondary">{user?.name ?? "…"}</Badge>
      <Button variant="ghost" size="sm" asChild>
        <Link href="/admin/audit-logs">
          <X className="size-4" /> Everyone
        </Link>
      </Button>
    </div>
  )
}
