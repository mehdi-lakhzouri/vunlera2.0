import Link from "next/link"
import { Clock, FolderKanban, FolderOpen, Lock } from "lucide-react"

import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import {
  ProjectPriorityBadge,
  ProjectStatusBadge,
  ProjectVisibilityBadge,
} from "@/components/shared/badges"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ProjectSummary } from "@/lib/api/models"
import { cn, formatRelativeTime, humanize } from "@/lib/utils"

const GRID = "grid gap-4 md:grid-cols-2 xl:grid-cols-3"

/** Their place in the project, or null when they only see its summary. */
export const placeIn = ({
  isOwner,
  memberRole,
}: Pick<ProjectSummary, "isOwner" | "memberRole">) =>
  isOwner ? "Owner" : memberRole ? humanize(memberRole) : null

export function ProjectCards({
  projects,
  isStale,
  actions,
  canOpen,
}: {
  /** Undefined while loading. */
  projects?: ProjectSummary[]
  isStale: boolean
  actions: (project: ProjectSummary) => Action[]
  canOpen: (project: ProjectSummary) => boolean
}) {
  if (!projects) {
    return (
      <div className={GRID} aria-busy="true">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-56 rounded-3xl" />
        ))}
      </div>
    )
  }

  return (
    <ul className={cn(GRID, "stagger-pop", isStale && "opacity-60")}>
      {projects.map((project) => (
        <li key={project.id}>
          <ProjectCard
            project={project}
            actions={actions(project)}
            canOpen={canOpen(project)}
          />
        </li>
      ))}
    </ul>
  )
}

function ProjectCard({
  project,
  actions,
  canOpen,
}: {
  project: ProjectSummary
  actions: Action[]
  canOpen: boolean
}) {
  const { id, name, slug, status, priority, visibility, tags, updatedAt } =
    project
  return (
    <Card className="h-full transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5">
      <CardHeader>
        <span
          className={cn(
            "mb-2 flex size-11 items-center justify-center rounded-2xl shadow-sm",
            status === "ARCHIVED"
              ? "bg-muted text-muted-foreground"
              : "bg-primary text-primary-foreground",
          )}
        >
          <FolderKanban className="size-5" />
        </span>
        <CardAction>
          <ActionsMenu label={`Actions for ${name}`} actions={actions} />
        </CardAction>
        <CardTitle className="truncate text-base">{name}</CardTitle>
        <CardDescription className="truncate font-mono text-xs">
          {slug}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          <ProjectStatusBadge value={status} />
          <ProjectPriorityBadge value={priority} />
          <ProjectVisibilityBadge value={visibility} />
        </div>
        <Tags tags={tags} />
        <div className="mt-auto flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>{placeIn(project) ?? "Not a member"}</span>
          <span className="flex items-center gap-1">
            <Clock className="size-3.5" /> {formatRelativeTime(updatedAt)}
          </span>
        </div>
      </CardContent>
      <CardFooter>
        {canOpen ? (
          <Button asChild size="sm" className="w-full">
            <Link href={`/projects/${id}`}>
              <FolderOpen className="size-4" /> Open
            </Link>
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="w-full" disabled>
            <Lock className="size-4" /> No access
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

export function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <Badge key={tag} variant="secondary" className="font-normal">
          {tag}
        </Badge>
      ))}
    </div>
  )
}
