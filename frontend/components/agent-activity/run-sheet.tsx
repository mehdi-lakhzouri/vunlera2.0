"use client"

import { Activity, ExternalLink, TriangleAlert } from "lucide-react"

import {
  EXPORT_ERRORS,
  formatMs,
  KINDS,
  langsmithUrl,
  plural,
  spanFacts,
  spanTitle,
  whyIncomplete,
} from "@/components/agent-activity/activity-meta"
import { AiLoadError } from "@/components/ai/ai-load-error"
import { formatTokens, formatUsd } from "@/components/ai/ai-meta"
import { AgentRunStatusBadge, AgentTraceStatusBadge } from "@/components/shared/badges"
import {
  DetailField,
  DetailIcon,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useAgentRun } from "@/lib/api/agent-activity"
import type { AgentActivity, AgentCall, AgentExecution, AgentSpan } from "@/lib/api/models"
import { formatDateTime, humanize } from "@/lib/utils"

/** What one run did, in its order. */
export function RunSheet({
  run,
  open,
  onOpenChange,
}: {
  /** From the list: shown until the rest is there. */
  run: AgentActivity
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { data, error, refetch } = useAgentRun(run.id)
  const activity = data?.activity ?? run
  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      media={
        <DetailIcon>
          <Activity />
        </DetailIcon>
      }
      title={humanize(activity.workflow)}
      description={`Version ${activity.workflowVersion}, started on ${formatDateTime(activity.createdAt)}`}
      badges={<AgentRunStatusBadge value={activity.status} />}
    >
      <DetailSection title="Summary">
        <DetailField label="Working time">{formatMs(activity.durationMs)}</DetailField>
        <DetailField label="Questions to a person">{String(activity.questions)}</DetailField>
        <DetailField label="Requests to a model">{String(activity.calls)}</DetailField>
        <DetailField label="Tokens and cost">
          {formatTokens(activity.totalTokens)} · {formatUsd(activity.costUsd)}
        </DetailField>
        {activity.errorCode ? (
          <DetailField label="Error" wide>
            {humanize(activity.errorCode)}
          </DetailField>
        ) : null}
        <DetailField label="Run identifier" mono wide>
          {activity.id}
        </DetailField>
      </DetailSection>
      {data ? (
        data.executions.length ? (
          data.executions.map((execution, index) => (
            <Execution
              key={execution.id}
              execution={execution}
              title={
                data.executions.length > 1
                  ? `Execution ${index + 1} of ${data.executions.length}`
                  : "Execution"
              }
            />
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            {activity.status === "QUEUED"
              ? "It waits for a worker."
              : "There is no trace of it: it is older than what is kept."}
          </p>
        )
      ) : error ? (
        <AiLoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <Skeleton className="h-64 rounded-3xl" aria-busy="true" />
      )}
    </DetailSheet>
  )
}

function Execution({ execution, title }: { execution: AgentExecution; title: string }) {
  const { status, errorCode, startedAt, correlationId, spans, exportStatus, exportError } =
    execution
  const link = langsmithUrl(execution.exportUrl)
  const missing = whyIncomplete(execution)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {title}
          <AgentTraceStatusBadge value={status} />
        </CardTitle>
        <CardDescription>
          {formatDateTime(startedAt)}
          {errorCode ? `, ${humanize(errorCode)}` : null}
        </CardDescription>
        {link ? (
          <CardAction>
            <Button asChild size="sm" variant="outline">
              <a href={link} target="_blank" rel="noopener noreferrer">
                <ExternalLink data-icon="inline-start" />
                Open in LangSmith
              </a>
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {missing ? (
          <Alert>
            <TriangleAlert />
            <AlertTitle>Incomplete trace</AlertTitle>
            <AlertDescription>{missing}</AlertDescription>
          </Alert>
        ) : null}
        {spans.length ? (
          <Spans spans={spans} parent={null} />
        ) : (
          <p className="text-sm text-muted-foreground">Nothing was recorded.</p>
        )}
        <p className="text-xs break-all text-muted-foreground">
          {exportStatus && !link ? (
            <>
              LangSmith:{" "}
              {exportError
                ? EXPORT_ERRORS[exportError]
                : exportStatus === "SENT"
                  ? "sent."
                  : "waiting to be sent."}{" "}
            </>
          ) : null}
          In the logs: <span className="font-mono">{correlationId}</span>
        </p>
      </CardContent>
    </Card>
  )
}

/** The operations of one parent, each with its own ones below. */
function Spans({ spans, parent }: { spans: AgentSpan[]; parent: string | null }) {
  const children = spans.filter(({ parentId }) => parentId === parent)
  if (!children.length) return null
  return (
    <ul className={parent ? "ml-2 flex flex-col gap-3 border-l pl-4" : "flex flex-col gap-3"}>
      {children.map((span) => (
        <li key={span.id} className="flex flex-col gap-3">
          <Span span={span} />
          <Spans spans={spans} parent={span.id} />
        </li>
      ))}
    </ul>
  )
}

function Span({ span }: { span: AgentSpan }) {
  const { label, icon: Icon } = KINDS[span.kind]
  const facts = spanFacts(span)
  return (
    <div className="flex items-start gap-3 text-sm">
      <Icon role="img" aria-label={label} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium break-words">{spanTitle(span)}</span>
          {span.status === "SUCCEEDED" ? null : <AgentTraceStatusBadge value={span.status} />}
          {span.truncated ? <Badge variant="outline">Details cut</Badge> : null}
        </p>
        {span.errorCode ? (
          <p className="text-xs text-destructive">{humanize(span.errorCode)}</p>
        ) : null}
        {facts.length ? (
          <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>
        ) : null}
        {span.calls.map((call, index) => (
          <Call key={index} call={call} />
        ))}
      </div>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {formatMs(span.durationMs)}
      </span>
    </div>
  )
}

const Call = ({ call }: { call: AgentCall }) => (
  <p className="text-xs break-words text-muted-foreground">
    <span className="font-mono">{call.model}</span> · {plural(call.inputTokens, "token")} in,{" "}
    {plural(call.outputTokens, "token")} out · {formatUsd(call.costUsd)}
    {call.fallbackUsed ? " · fallback" : null}
    {call.errorCode ? (
      <span className="text-destructive"> · {humanize(call.errorCode)}</span>
    ) : call.status === "PENDING" ? (
      " · no answer recorded"
    ) : null}
  </p>
)
