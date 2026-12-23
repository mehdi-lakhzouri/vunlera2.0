"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { FolderOpen, FolderSearch } from "lucide-react"

import { ProjectPicker } from "@/components/forms/search-select"
import { placeIn } from "@/components/projects/project-cards"
import { EmptyState } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { PageHeader } from "@/components/shared/page-header"
import { TargetsTable } from "@/components/targets/targets-table"
import { Skeleton } from "@/components/ui/skeleton"
import { isApiError } from "@/lib/api/errors"
import { useProject, useProjects } from "@/lib/api/projects"
import { useSession } from "@/lib/auth/session"

export default function TargetsPage() {
  return (
    <React.Suspense>
      <Targets />
    </React.Suspense>
  )
}

/** The targets of the project in the address, or of the last one that changed. */
function Targets() {
  const router = useRouter()
  const isAdmin = useSession().can("target:manage")
  const requested = useSearchParams().get("project")
  const recent = useProjects(
    { limit: 50, sortBy: "updatedAt", sortOrder: "desc" },
    !requested,
  )
  const latest = recent.data?.data.find(
    (project) =>
      project.status !== "ARCHIVED" && (isAdmin || placeIn(project) !== null),
  )
  const id = requested ?? latest?.id
  const { data: project, error, refetch } = useProject(id ?? "", !!id)
  const gone = isApiError(error) && error.status >= 400 && error.status < 500

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Targets"
        description="The applications of a project, and how far tests may go."
      >
        {id || recent.data ? (
          <div className="w-72 max-w-full">
            <ProjectPicker
              aria-label="Project"
              value={project && !gone ? { id: project.id, label: project.name } : null}
              onChange={(option) =>
                option &&
                router.replace(`/targets?project=${option.id}`, { scroll: false })
              }
              placeholder="Choose a project"
            />
          </div>
        ) : null}
      </PageHeader>

      {gone ? (
        <EmptyState
          icon={FolderSearch}
          title="Project not found"
          description="It was deleted, or you are not a member of it. Choose another one above."
        />
      ) : project ? (
        <TargetsTable key={project.id} project={project} />
      ) : (error ?? recent.error) ? (
        <LoadError
          error={error ?? recent.error}
          onRetry={() => void (id ? refetch() : recent.refetch())}
        />
      ) : recent.data && !id ? (
        <EmptyState
          icon={FolderOpen}
          title="No project to work on yet"
          description={
            isAdmin
              ? "A target belongs to a project. Create one from the Projects page."
              : "A target belongs to a project. An administrator adds you to yours."
          }
        />
      ) : (
        <Skeleton className="h-80 rounded-3xl" aria-busy="true" />
      )}
    </div>
  )
}
