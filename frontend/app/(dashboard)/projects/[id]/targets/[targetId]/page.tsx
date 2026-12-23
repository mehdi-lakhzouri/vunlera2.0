"use client"

import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import {
  Archive,
  ArrowLeft,
  Copy,
  Crosshair,
  MoreHorizontal,
} from "lucide-react"
import { toast } from "sonner"

import { ActionsMenu } from "@/components/shared/actions-menu"
import {
  EnvironmentBadge,
  ScopeStatusBadge,
  TargetStatusBadge,
} from "@/components/shared/badges"
import {
  DetailField,
  DetailIcon,
  DetailSection,
} from "@/components/shared/detail-sheet"
import { EmptyState } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { ScopeApproval } from "@/components/targets/scope-approval"
import { ScopeCard } from "@/components/targets/scope-card"
import { useTargetActions } from "@/components/targets/use-target-actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { isApiError } from "@/lib/api/errors"
import type { Project, Target } from "@/lib/api/models"
import { useProject } from "@/lib/api/projects"
import { useProjectTarget } from "@/lib/api/targets"
import { formatDate, formatDateTime } from "@/lib/utils"

export default function TargetPage() {
  const { id: projectId, targetId } = useParams<{ id: string; targetId: string }>()
  const project = useProject(projectId)
  const target = useProjectTarget({ projectId, id: targetId })
  const error = project.error ?? target.error

  // A refresh that fails with 403 or 404 means that the access was withdrawn.
  if (isApiError(error) && error.status >= 400 && error.status < 500) {
    return (
      <EmptyState
        icon={Crosshair}
        title="Target not found"
        description="It was deleted, or you are not a member of its project."
      >
        <Button variant="outline" asChild>
          <Link href="/targets">
            <ArrowLeft className="size-4" /> Back to targets
          </Link>
        </Button>
      </EmptyState>
    )
  }
  if (project.data && target.data) {
    return <Workspace project={project.data} target={target.data} />
  }
  if (error) {
    return (
      <LoadError
        error={error}
        onRetry={() => {
          void project.refetch()
          void target.refetch()
        }}
      />
    )
  }
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <Skeleton className="h-8 w-24" />
      <Skeleton className="h-32 rounded-3xl" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Skeleton className="h-96 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    </div>
  )
}

function Workspace({ project, target }: { project: Project; target: Target }) {
  const router = useRouter()
  const back = `/projects/${project.id}?tab=targets`
  const { dialogs, canEdit, actionsFor } = useTargetActions({
    project,
    onGone: () => router.replace(back),
  })
  const archived = target.status === "ARCHIVED"
  const frozen = archived || project.status === "ARCHIVED"

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 min-w-0">
          <Link href={back}>
            <ArrowLeft data-icon="inline-start" />
            <span className="truncate">Targets of {project.name}</span>
          </Link>
        </Button>
        <ActionsMenu
          label={`Actions for ${target.name}`}
          actions={actionsFor(target)}
        >
          <Button variant="outline" size="sm">
            <MoreHorizontal data-icon="inline-start" /> Manage
          </Button>
        </ActionsMenu>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-start gap-4">
            <DetailIcon>
              <Crosshair aria-hidden="true" />
            </DetailIcon>
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold break-words">{target.name}</h1>
              <div className="mt-1 flex items-center gap-1">
                <p className="min-w-0 font-mono text-sm break-all text-muted-foreground">
                  {target.baseUrl}
                </p>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Copy the address"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(target.baseUrl)
                      .then(() => toast.success("Address copied."))
                  }
                >
                  <Copy />
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <EnvironmentBadge value={target.environment} />
                <TargetStatusBadge value={target.status} />
                {frozen ? <ScopeStatusBadge value={target.scopeStatus} /> : null}
              </div>
            </div>
          </div>
        </CardHeader>
      </Card>

      {frozen ? (
        <Alert className="border-orange-500/30 bg-orange-500/10">
          <Archive />
          <AlertTitle>
            {archived ? "This target is archived" : "Its project is archived"}
          </AlertTitle>
          <AlertDescription>
            It is read-only
            {archived && target.archivedAt
              ? ` since ${formatDate(target.archivedAt)}`
              : null}
            .
            {archived && canEdit ? " Unarchive it to change or test it." : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ScopeCard
          key={target.id}
          target={target}
          canEdit={canEdit && !frozen}
        />

        {/* What is left to do comes first on a small screen. */}
        <div className="space-y-5 max-xl:order-first">
          {frozen ? null : <ScopeApproval project={project} target={target} />}
          <DetailSection title="Details">
            <DetailField label="Description" wide>
              {target.description ? (
                <span className="whitespace-pre-line">{target.description}</span>
              ) : (
                "No description"
              )}
            </DetailField>
            <DetailField label="Created by">{target.createdBy?.name}</DetailField>
            <DetailField label="Created">
              {formatDateTime(target.createdAt)}
            </DetailField>
            <DetailField label="Last change by">
              {target.updatedBy?.name}
            </DetailField>
            <DetailField label="Last change">
              {formatDateTime(target.updatedAt)}
            </DetailField>
          </DetailSection>
        </div>
      </div>
      {dialogs}
    </div>
  )
}
