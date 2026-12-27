"use client"

import * as React from "react"
import Link from "next/link"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import {
  Activity,
  Archive,
  ArrowLeft,
  Bug,
  CalendarClock,
  Clock,
  Crosshair,
  FileText,
  FolderKanban,
  MoreHorizontal,
  ShieldX,
  User,
  Users,
} from "lucide-react"

import { AuditLogTable } from "@/components/audit/audit-log-table"
import { findingsHref } from "@/components/findings/finding-meta"
import { placeIn, Tags } from "@/components/projects/project-cards"
import { ProjectMembers } from "@/components/projects/project-members"
import { useProjectActions } from "@/components/projects/use-project-actions"
import { ActionsMenu } from "@/components/shared/actions-menu"
import {
  EngagementBadge,
  ProjectPriorityBadge,
  ProjectStatusBadge,
  ProjectVisibilityBadge,
} from "@/components/shared/badges"
import { DetailField, DetailIcon, DetailSection } from "@/components/shared/detail-sheet"
import { EmptyState } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { TargetsTable } from "@/components/targets/targets-table"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { isApiError } from "@/lib/api/errors"
import type { Project } from "@/lib/api/models"
import { useProject } from "@/lib/api/projects"
import { useSession } from "@/lib/auth/session"
import { replaceAddress } from "@/lib/navigation"
import { formatDate, formatDateTime } from "@/lib/utils"

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>()
  const { data: project, error, refetch } = useProject(id)

  // A refresh that fails with 403 or 404 means that the access was withdrawn.
  if (isApiError(error) && error.status >= 400 && error.status < 500) {
    return <NoProject denied={error.code === "PROJECT_ACCESS_DENIED"} />
  }
  if (project) {
    return (
      <React.Suspense>
        <Workspace project={project} />
      </React.Suspense>
    )
  }
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-8 w-24" />
      <Skeleton className="h-48 rounded-3xl" />
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-64 rounded-3xl" />
    </div>
  )
}

function NoProject({ denied }: { denied: boolean }) {
  return (
    <EmptyState
      icon={ShieldX}
      title={
        denied ? "You don't have access to this project" : "Project not found"
      }
      description={
        denied
          ? "Only its team and the administrators can open it."
          : "It was deleted, or you are not a member of it."
      }
    >
      <Button variant="outline" asChild>
        <Link href="/projects">
          <ArrowLeft className="size-4" /> Back to projects
        </Link>
      </Button>
    </EmptyState>
  )
}

function Workspace({ project }: { project: Project }) {
  const router = useRouter()
  const { can } = useSession()
  const { dialogs, canManage, actionsFor } = useProjectActions({
    onGone: () => router.replace("/projects"),
  })
  const archived = project.status === "ARCHIVED"
  const place = placeIn(project)

  const tabs = [
    {
      id: "overview",
      label: "Overview",
      icon: FileText,
      content: <Overview project={project} />,
    },
    {
      id: "targets",
      label: "Targets",
      icon: Crosshair,
      content: <TargetsTable project={project} />,
    },
    {
      id: "members",
      label: "Members",
      icon: Users,
      content: (
        <ProjectMembers project={project} canManage={canManage && !archived} />
      ),
    },
    ...(can("audit-log:read")
      ? [
          {
            id: "activity",
            label: "Activity",
            icon: Activity,
            content: <AuditLogTable scope={{ projectId: project.id }} />,
          },
        ]
      : []),
  ]
  const requested = useSearchParams().get("tab")
  const tab = tabs.find(({ id }) => id === requested)?.id ?? tabs[0].id

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/projects">
            <ArrowLeft data-icon="inline-start" /> Projects
          </Link>
        </Button>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={findingsHref({ project: project.id })}>
              <Bug data-icon="inline-start" /> Findings
            </Link>
          </Button>
          <ActionsMenu
            label={`Actions for ${project.name}`}
            actions={actionsFor(project)}
          >
            <Button variant="outline" size="sm">
              <MoreHorizontal data-icon="inline-start" /> Manage
            </Button>
          </ActionsMenu>
        </div>
      </div>
      <Card>
        <CardHeader>
          <div className="flex items-start gap-4">
            <DetailIcon><FolderKanban aria-hidden="true" /></DetailIcon>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 text-2xl font-semibold break-words">
                  {project.name}
                </h1>
                {place ? <Badge variant="secondary">{place}</Badge> : null}
              </div>
              <p className="mt-1 font-mono text-xs break-all text-muted-foreground">
                {project.slug}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <ProjectStatusBadge value={project.status} />
                <ProjectVisibilityBadge value={project.visibility} />
                <ProjectPriorityBadge value={project.priority} />
                <Tags tags={project.tags} />
              </div>
            </div>
          </div>
        </CardHeader>
        <Separator />
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)_minmax(0,1.8fr)_minmax(0,1fr)]">
            <Metric icon={<User />} label="Owner">
              {project.owner.name}
            </Metric>
            <Metric icon={<Users />} label="Members">
              {project.memberCount}
            </Metric>
            <Metric icon={<CalendarClock />} label="Testing period">
              <span>{testingDates(project)}</span>
              {project.engagementStatus !== "NOT_SET" ? (
                <EngagementBadge value={project.engagementStatus} />
              ) : null}
            </Metric>
            <Metric icon={<Clock />} label="Updated">
              {formatDate(project.updatedAt)}
            </Metric>
          </dl>
        </CardContent>
      </Card>

      {archived ? (
        <Alert className="border-orange-500/30 bg-orange-500/10">
          <Archive />
          <AlertTitle>This project is archived</AlertTitle>
          <AlertDescription>
            It is read-only
            {project.archivedAt
              ? ` since ${formatDate(project.archivedAt)}`
              : null}
            .{canManage ? " Unarchive it to change it or its team." : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(next) =>
          replaceAddress(`/projects/${project.id}?tab=${next}`)
        }
        className="gap-5"
      >
        <div className="overflow-x-auto overflow-y-hidden border-b">
          <TabsList variant="line" aria-label="Project workspace">
            {tabs.map(({ id, label, icon: Icon }) => (
              <TabsTrigger key={id} value={id} className="px-2 sm:px-3">
                <Icon />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map(({ id, content }) => (
          <TabsContent key={id} value={id} className="min-w-0">
            {content}
          </TabsContent>
        ))}
      </Tabs>
      {dialogs}
    </div>
  )
}

function Metric({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-2 text-xs text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0">
        {icon}
        {label}
      </dt>
      <dd className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium break-words">
        {children}
      </dd>
    </div>
  )
}

function testingDates(project: Project) {
  const { engagementStartsAt: start, engagementEndsAt: end } = project
  if (!start || !end) return "Not set"
  const first = formatDate(start)
  const last = formatDate(end)
  return first === last ? first : `${first} – ${last}`
}

function Overview({ project }: { project: Project }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Project brief</CardTitle>
          <CardDescription>Scope and authorization of the tests.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <p className="text-sm leading-6 break-words whitespace-pre-line">
            {project.description ?? (
              <span className="text-muted-foreground">
                No description provided.
              </span>
            )}
          </p>
          <Separator />
          <dl className="grid gap-3 sm:grid-cols-2">
            <DetailField label="Testing period">
              {testingDates(project)}
            </DetailField>
            <DetailField label="Authorization">
              {project.authorizationReference ?? "Not provided"}
            </DetailField>
          </dl>
        </CardContent>
      </Card>
      <DetailSection title="Ownership and lifecycle">
        <DetailField label="Owner">
          {project.owner.name}
          <span className="block text-xs font-normal text-muted-foreground">
            {project.owner.email}
          </span>
        </DetailField>
        <DetailField label="Created by">{project.createdBy?.name}</DetailField>
        <DetailField label="Created">
          {formatDateTime(project.createdAt)}
        </DetailField>
        <DetailField label="Updated">
          {formatDateTime(project.updatedAt)}
        </DetailField>
      </DetailSection>
    </div>
  )
}
