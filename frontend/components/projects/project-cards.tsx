import Link from "next/link"
import { FolderKanban, FolderOpen, Lock } from "lucide-react"

import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import {
  ProjectPriorityBadge,
  ProjectStatusBadge,
  ProjectVisibilityBadge,
} from "@/components/shared/badges"
import { ListCard } from "@/components/shared/list-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ProjectSummary } from "@/lib/api/models"
import { humanize } from "@/lib/utils"

/** Their place in the project, or null when they only see its summary. */
export const placeIn = ({
  isOwner,
  memberRole,
}: Pick<ProjectSummary, "isOwner" | "memberRole">) =>
  isOwner ? "Owner" : memberRole ? humanize(memberRole) : null

export function ProjectCard({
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
    <ListCard
      icon={FolderKanban}
      muted={status === "ARCHIVED"}
      title={name}
      subtitle={slug}
      menu={<ActionsMenu label={`Actions for ${name}`} actions={actions} />}
      badges={
        <>
          <ProjectStatusBadge value={status} />
          <ProjectPriorityBadge value={priority} />
          <ProjectVisibilityBadge value={visibility} />
        </>
      }
      note={placeIn(project) ?? "Not a member"}
      updatedAt={updatedAt}
      footer={
        canOpen ? (
          <Button asChild size="sm" className="w-full">
            <Link href={`/projects/${id}`}>
              <FolderOpen className="size-4" /> Open
            </Link>
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="w-full" disabled>
            <Lock className="size-4" /> No access
          </Button>
        )
      }
    >
      <Tags tags={tags} />
    </ListCard>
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
