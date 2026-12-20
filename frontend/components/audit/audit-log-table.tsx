"use client"

import Link from "next/link"
import { Copy, ScrollText, Shield } from "lucide-react"
import { toast } from "sonner"

import { AUDIT_ACTIONS, AUDIT_OUTCOMES, AUDIT_RESOURCES } from "./audit-values"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { AuditOutcomeBadge, RoleBadge } from "@/components/shared/badges"
import { RowTitle } from "@/components/shared/cells"
import {
  DetailField,
  DetailIcon,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useTarget } from "@/hooks/use-target"
import { useAuditLogs, type AuditLogFilters } from "@/lib/api/administration"
import type {
  AuditAction,
  AuditLog,
  AuditOutcome,
  AuditResource,
} from "@/lib/api/models"
import { describeDevice } from "@/lib/user-agent"
import { endOfDay, formatDateTime, humanize, startOfDay } from "@/lib/utils"

type Filters = {
  action: AuditAction | undefined
  outcome: AuditOutcome | undefined
  resourceType: AuditResource | undefined
  /** Days, in the time zone of the browser. */
  from: string | undefined
  to: string | undefined
}

/** The audit log, or the part of it that concerns one user or one project. */
export function AuditLogTable({
  scope = {},
}: {
  scope?: Pick<AuditLogFilters, "userId" | "projectId">
}) {
  const list = useListState<Filters, "createdAt">({
    filters: {
      action: undefined,
      outcome: undefined,
      resourceType: undefined,
      from: undefined,
      to: undefined,
    },
    sort: { by: "createdAt", order: "desc" },
  })
  const { page, limit, action, outcome, resourceType, from, to } = list.params
  const query = useAuditLogs({
    ...scope,
    page,
    limit,
    action: action && [action],
    outcome,
    resourceType,
    from: from && startOfDay(from),
    to: to && endOfDay(to),
    sortOrder: list.sort?.order,
  })
  const details = useTarget<AuditLog>()

  const columns: Column<AuditLog>[] = [
    {
      id: "action",
      header: "Event",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={humanize(original.action)}
          subtitle={humanize(original.resourceType)}
          onOpen={() => details.show(original)}
        />
      ),
    },
    {
      id: "outcome",
      header: "Outcome",
      cell: ({ row }) => <AuditOutcomeBadge value={row.original.outcome} />,
    },
    {
      id: "actor",
      header: "Actor",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.actorEmail ?? "—"}
        </span>
      ),
    },
    {
      id: "ipAddress",
      header: "IP address",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.ipAddress ?? "—"}
        </span>
      ),
    },
    {
      id: "createdAt",
      header: "Date",
      cell: ({ row: { original } }) => (
        <time
          dateTime={original.createdAt}
          className="text-xs whitespace-nowrap text-muted-foreground"
        >
          {formatDateTime(original.createdAt)}
        </time>
      ),
    },
  ]

  return (
    <>
      <DataTable
        label="Audit events"
        columns={columns}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        sortable={["createdAt"]}
        filters={
          <>
            <FilterSelect
              label="Event"
              all="All events"
              options={AUDIT_ACTIONS}
              value={list.filters.action}
              onChange={(value) => list.setFilter("action", value)}
            />
            <FilterSelect
              label="Outcome"
              all="All outcomes"
              options={AUDIT_OUTCOMES}
              value={list.filters.outcome}
              onChange={(value) => list.setFilter("outcome", value)}
            />
            {scope.projectId ? null : (
              <FilterSelect
                label="Resource"
                all="All resources"
                options={AUDIT_RESOURCES}
                value={list.filters.resourceType}
                onChange={(value) => list.setFilter("resourceType", value)}
              />
            )}
            {(["from", "to"] as const).map((bound) => (
              <Input
                key={bound}
                type="date"
                aria-label={humanize(bound)}
                title={humanize(bound)}
                className="h-9 w-auto"
                value={list.filters[bound] ?? ""}
                onChange={({ target }) =>
                  list.setFilter(bound, target.value || undefined)
                }
              />
            ))}
          </>
        }
        empty={{
          icon: ScrollText,
          title: "No events",
          description: "Sensitive actions are recorded here.",
        }}
        onRowClick={details.show}
      />
      {details.target ? (
        <AuditLogSheet
          event={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
        />
      ) : null}
    </>
  )
}

function AuditLogSheet({
  event,
  open,
  onOpenChange,
}: {
  event: AuditLog
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      media={
        <DetailIcon>
          <Shield />
        </DetailIcon>
      }
      title={humanize(event.action)}
      description={formatDateTime(event.createdAt)}
      badges={<AuditOutcomeBadge value={event.outcome} />}
      footer={
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(JSON.stringify(event, null, 2))
            toast.success("Event copied.")
          }}
        >
          <Copy className="size-4" /> Copy as JSON
        </Button>
      }
    >
      <DetailSection title="Who" description="As they were when it happened.">
        <DetailField label="Actor">{event.actorEmail}</DetailField>
        <DetailField label="Role">
          {event.actorRole ? <RoleBadge role={event.actorRole} /> : null}
        </DetailField>
        <DetailField label="IP address" mono>
          {event.ipAddress}
        </DetailField>
        <DetailField label="Device">
          {event.userAgent ? describeDevice(event.userAgent) : null}
        </DetailField>
      </DetailSection>
      <DetailSection title="What">
        <DetailField label="Resource">
          {humanize(event.resourceType)}
        </DetailField>
        <DetailField label="Project">
          {event.projectId ? (
            <Link
              href={`/projects/${event.projectId}`}
              className="underline underline-offset-4"
            >
              Open the project
            </Link>
          ) : null}
        </DetailField>
        <DetailField label="Resource identifier" mono wide>
          {event.resourceId}
        </DetailField>
        {event.targetUserId ? (
          <DetailField label="User concerned" mono wide>
            {event.targetUserId}
          </DetailField>
        ) : null}
        <DetailField label="Request identifier" mono wide>
          {event.requestId}
        </DetailField>
        {event.metadata ? (
          <DetailField label="Details" mono wide>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap">
              {JSON.stringify(event.metadata, null, 2)}
            </pre>
          </DetailField>
        ) : null}
      </DetailSection>
    </DetailSheet>
  )
}
