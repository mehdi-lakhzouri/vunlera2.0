"use client"

import Link from "next/link"
import { ArrowUpRight, CalendarRange, FileText, FolderKanban, Users } from "lucide-react"

import { placeIn, Tags } from "@/components/projects/project-cards"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import {
  EngagementBadge,
  ProjectPriorityBadge,
  ProjectStatusBadge,
  ProjectVisibilityBadge,
} from "@/components/shared/badges"
import {
  DetailField,
  DetailIcon,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { isApiError } from "@/lib/api/errors"
import type { Project, ProjectSummary } from "@/lib/api/models"
import { useProject } from "@/lib/api/projects"
import { formatDate, formatDateTime } from "@/lib/utils"

export function ProjectSheet({
  project,
  open,
  onOpenChange,
  onCloseAutoFocus,
  actions,
}: {
  project: ProjectSummary
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
  actions: (project: ProjectSummary) => Action[]
}) {
  const { data, error, refetch } = useProject(project.id, open)
  const unavailable = isApiError(error) && (error.status === 403 || error.status === 404)
  const current = unavailable ? project : data ?? project
  const place = placeIn(current)

  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      media={<DetailIcon><FolderKanban aria-hidden="true" /></DetailIcon>}
      title={current.name}
      description={current.slug}
      badges={
        <>
          <ProjectStatusBadge value={current.status} />
          <ProjectVisibilityBadge value={current.visibility} />
          <ProjectPriorityBadge value={current.priority} />
          {place ? <Badge variant="secondary">{place}</Badge> : null}
        </>
      }
      footer={
        !unavailable && (
          <>
            <Button size="sm" asChild>
              <Link href={`/projects/${project.id}`}>
                See in full page <ArrowUpRight data-icon="inline-end" />
              </Link>
            </Button>
            <div className="ml-auto">
              <ActionsMenu label={`Actions for ${current.name}`} actions={actions(current)}>
                <Button variant="outline" size="sm">Manage</Button>
              </ActionsMenu>
            </div>
          </>
        )
      }
    >
      {data && !unavailable ? (
        <ProjectDetails project={data} />
      ) : error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading project details">
          <Skeleton className="h-8 rounded-2xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      )}
    </DetailSheet>
  )
}

function ProjectDetails({ project }: { project: Project }) {
  const { engagementStartsAt: start, engagementEndsAt: end } = project

  return (
    <Tabs defaultValue="overview">
      <TabsList className="w-full" aria-label="Project details">
        <TabsTrigger value="overview"><FileText className="hidden sm:block" /> Overview</TabsTrigger>
        <TabsTrigger value="engagement"><CalendarRange className="hidden sm:block" /> Engagement</TabsTrigger>
        <TabsTrigger value="team"><Users className="hidden sm:block" /> Team</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="mt-2">
        <DetailSection title="Project brief">
          <DetailField label="Description" wide>
            <span className="whitespace-pre-line">
              {project.description ?? "No description provided"}
            </span>
          </DetailField>
          {project.tags.length > 0 ? (
            <DetailField label="Tags" wide><Tags tags={project.tags} /></DetailField>
          ) : null}
          <DetailField label="Created">{formatDateTime(project.createdAt)}</DetailField>
          <DetailField label="Updated">{formatDateTime(project.updatedAt)}</DetailField>
        </DetailSection>
      </TabsContent>

      <TabsContent value="engagement" className="mt-2">
        <DetailSection title="Testing period">
          <DetailField label="Start date">{start ? formatDate(start) : "Not set"}</DetailField>
          <DetailField label="End date">{end ? formatDate(end) : "Not set"}</DetailField>
          <DetailField label="Schedule"><EngagementBadge value={project.engagementStatus} /></DetailField>
          <DetailField label="Authorization">{project.authorizationReference ?? "Not provided"}</DetailField>
        </DetailSection>
      </TabsContent>

      <TabsContent value="team" className="mt-2">
        <DetailSection title="Ownership and team">
          <DetailField label="Owner" wide>
            {project.owner.name}
            <span className="block text-xs font-normal text-muted-foreground">
              {project.owner.email}
            </span>
          </DetailField>
          <DetailField label="Members">{String(project.memberCount)}</DetailField>
          <DetailField label="Created by">{project.createdBy?.name}</DetailField>
        </DetailSection>
      </TabsContent>
    </Tabs>
  )
}
