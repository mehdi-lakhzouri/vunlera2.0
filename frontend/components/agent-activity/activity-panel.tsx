"use client"

import { Activity, CloudUpload, TriangleAlert } from "lucide-react"

import {
  EXPORT_ERRORS,
  formatMs,
  plural,
  RUN_STATUSES,
} from "@/components/agent-activity/activity-meta"
import { RunSheet } from "@/components/agent-activity/run-sheet"
import { AiLoadError } from "@/components/ai/ai-load-error"
import { formatTokens, formatUsd } from "@/components/ai/ai-meta"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { AgentRunStatusBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { DetailField } from "@/components/shared/detail-sheet"
import { InfoTip } from "@/components/shared/info-tip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useTarget } from "@/hooks/use-target"
import { useAgentActivity, useAgentTracing } from "@/lib/api/agent-activity"
import type { AgentActivity, AgentRunStatus } from "@/lib/api/models"
import { formatDateTime, humanize } from "@/lib/utils"

export function ActivityPanel() {
  return (
    <div className="flex flex-col gap-4">
      <Tracing />
      <Runs />
    </div>
  )
}

function Tracing() {
  const { data, error, refetch } = useAgentTracing()
  if (error && !data) return <AiLoadError error={error} onRetry={() => void refetch()} />
  if (!data) return <Skeleton className="h-40 rounded-3xl" aria-busy="true" />
  const { enabled, project, region, environment, waiting, failed, lastSentAt, lastError } =
    data.langsmith
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <CloudUpload aria-hidden className="size-4 text-muted-foreground" />
          LangSmith
          <Badge variant={enabled ? "secondary" : "outline"}>{enabled ? "On" : "Off"}</Badge>
          <InfoTip label="What LangSmith gets">
            The steps, times, statuses, models, tokens and cost of each run. Never a prompt, an
            answer, a finding or a project. What is there already stays until it expires in
            LangSmith, even when the project is deleted here.
          </InfoTip>
        </CardTitle>
        <CardDescription>
          {enabled
            ? "A copy of each new trace is sent to your workspace."
            : "Nothing is sent. The person who runs the server can turn it on in its settings."}{" "}
          Here, a trace is kept for {plural(data.retentionDays, "day")}.
        </CardDescription>
      </CardHeader>
      {enabled ? (
        <CardContent className="flex flex-col gap-4">
          {lastError ? (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>The last trace was not sent</AlertTitle>
              <AlertDescription>{EXPORT_ERRORS[lastError]}</AlertDescription>
            </Alert>
          ) : null}
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <DetailField label="Project">{project}</DetailField>
            <DetailField label="Region and environment">
              {region?.toUpperCase()}, {environment}
            </DetailField>
            <DetailField label="Last trace sent">
              {lastSentAt ? formatDateTime(lastSentAt) : "None yet"}
            </DetailField>
            <DetailField label="Not sent">
              {waiting} waiting{failed ? `, ${failed} given up` : null}
              {waiting > 0 && !lastError ? (
                <span className="block text-xs font-normal text-muted-foreground">
                  Its own worker sends them. Is it started?
                </span>
              ) : null}
            </DetailField>
          </dl>
        </CardContent>
      ) : null}
    </Card>
  )
}

function Runs() {
  const list = useListState<{ status: AgentRunStatus | undefined }>({
    filters: { status: undefined },
  })
  const { page, limit, status } = list.params
  const query = useAgentActivity({ page, limit, status })
  const details = useTarget<AgentActivity>()

  const columns: Column<AgentActivity>[] = [
    {
      id: "workflow",
      header: "Run",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={humanize(original.workflow)}
          subtitle={`Version ${original.workflowVersion}`}
          onOpen={() => details.show(original)}
        />
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row: { original } }) => (
        <span className="flex items-center gap-2">
          <AgentRunStatusBadge value={original.status} />
          {original.incomplete ? <Incomplete /> : null}
        </span>
      ),
    },
    {
      id: "duration",
      header: "Duration",
      cell: ({ row: { original } }) => (
        <span className="text-sm tabular-nums">{formatMs(original.durationMs)}</span>
      ),
    },
    {
      id: "usage",
      header: "Model",
      cell: ({ row: { original } }) => (
        <span className="text-sm text-muted-foreground tabular-nums">
          {original.calls
            ? `${plural(original.calls, "request")} · ${formatTokens(original.totalTokens)} tokens · ${formatUsd(original.costUsd)}`
            : "—"}
        </span>
      ),
    },
    {
      id: "createdAt",
      header: "Started",
      cell: ({ row }) => <DateCell value={row.original.createdAt} />,
    },
  ]

  return (
    <>
      <DataTable
        label="Agent runs"
        columns={columns}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        filters={
          <FilterSelect
            label="Status"
            all="All statuses"
            options={RUN_STATUSES}
            value={list.filters.status}
            onChange={(value) => list.setFilter("status", value)}
          />
        }
        empty={{
          icon: Activity,
          title: "No agent run yet",
          description:
            "Each run of an agent appears here with its steps, tools, tokens and errors. Never with what it read or wrote.",
        }}
        onRowClick={details.show}
      />
      {details.target ? (
        <RunSheet
          run={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
        />
      ) : null}
    </>
  )
}

const Incomplete = () => (
  <Tooltip>
    <TooltipTrigger asChild>
      <TriangleAlert
        role="img"
        aria-label="Incomplete trace"
        className="size-4 text-orange-600 dark:text-orange-400"
      />
    </TooltipTrigger>
    <TooltipContent>Something that happened was not recorded</TooltipContent>
  </Tooltip>
)
