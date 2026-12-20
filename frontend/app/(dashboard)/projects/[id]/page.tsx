"use client"

import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import {
  Activity,
  Archive,
  ArrowLeft,
  CalendarClock,
  Clock,
  FileText,
  FolderKanban,
  MoreHorizontal,
  ShieldX,
  User,
  Users,
} from "lucide-react"

import { AuditLogTable } from "@/components/audit/audit-log-table"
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
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { EmptyState } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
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
import { formatDate, formatDateTime } from "@/lib/utils"

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>()
  const { data: project, error, refetch } = useProject(id)

  // A refresh that fails with 403 or 404 means that the access was withdrawn.
  if (isApiError(error) && error.status >= 400 && error.status < 500) {
    return <NoProject denied={error.code === "PROJECT_ACCESS_DENIED"} />
  }
  if (project) return <Workspace project={project} />
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-64 rounded-3xl" />
      <div className="grid gap-6 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <Skeleton className="h-9 rounded-3xl xl:h-32" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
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

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border bg-card shadow-sm ring-1 ring-foreground/5 dark:ring-foreground/10">
        <div className="border-b bg-muted/25 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <Button variant="ghost" size="sm" asChild className="-ml-2">
              <Link href="/projects">
                <ArrowLeft className="size-4" /> Projects
              </Link>
            </Button>
            <ActionsMenu
              label={`Actions for ${project.name}`}
              actions={actionsFor(project)}
            >
              <Button variant="outline" size="sm">
                <MoreHorizontal className="size-4" /> Manage
              </Button>
            </ActionsMenu>
          </div>
          <div className="mt-4 flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
              <FolderKanban className="size-6" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold break-words">
                  {project.name}
                </h1>
                {place ? <Badge>{place}</Badge> : null}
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
        </div>
        <dl className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          <Metric icon={<User />} label="Owner">
            {project.owner.name}
          </Metric>
          <Metric icon={<Users />} label="Members">
            {project.memberCount}
          </Metric>
          <Metric icon={<CalendarClock />} label="Testing period">
            <EngagementBadge value={project.engagementStatus} />
          </Metric>
          <Metric icon={<Clock />} label="Updated">
            {formatDate(project.updatedAt)}
          </Metric>
        </dl>
      </section>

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
        defaultValue="overview"
        className="grid gap-6 xl:grid-cols-[17rem_minmax(0,1fr)]"
      >
        {/* A row on small screens, a side menu on large ones. */}
        <TabsList className="w-full xl:sticky xl:top-20 xl:h-auto! xl:flex-col xl:gap-1 xl:self-start xl:rounded-3xl xl:border xl:bg-card xl:p-2 xl:shadow-sm">
          {tabs.map(({ id, label, icon: Icon }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="xl:h-9 xl:w-full xl:flex-none xl:justify-start xl:gap-3 xl:px-3 xl:data-active:bg-primary! xl:data-active:text-primary-foreground!"
            >
              <Icon />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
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
    <div className="rounded-2xl border bg-background/65 p-3 shadow-sm">
      <dt className="flex items-center gap-2 text-xs text-muted-foreground [&_svg]:size-4">
        {icon}
        {label}
      </dt>
      <dd className="mt-2 truncate text-sm font-semibold">{children}</dd>
    </div>
  )
}

function Overview({ project }: { project: Project }) {
  const { engagementStartsAt: start, engagementEndsAt: end } = project
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Project brief</CardTitle>
          <CardDescription>Scope and authorization of the tests.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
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
              {start && end
                ? `${formatDate(start)} – ${formatDate(end)}`
                : "Not set"}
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
