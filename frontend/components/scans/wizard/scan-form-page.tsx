"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ArrowLeft, Copy, FileLock2, Lock, ScanLine } from "lucide-react"

import { DetailPageFallback } from "@/components/shared/detail-page"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { newScanHref, scanHref } from "@/components/scans/scan-meta"
import { ScanWizard } from "@/components/scans/wizard/scan-wizard"
import { NO_RIGHT, useTargetRights } from "@/components/targets/use-target-actions"
import { Button } from "@/components/ui/button"
import type { Project, Target } from "@/lib/api/models"
import { useProject } from "@/lib/api/projects"
import { useScan, useScanOptions, type ScanPath } from "@/lib/api/scans"
import { useProjectTarget } from "@/lib/api/targets"
import { useSession } from "@/lib/auth/session"
import { toScanValues } from "@/lib/scan-values"

const LIST = { href: "/scans", label: "Scans" }

const asPlaces = (project: Project | undefined, target: Target | undefined) => ({
  project: project && { id: project.id, label: project.name },
  target: target && { id: target.id, label: target.name, hint: target.baseUrl },
})

function FormPage({
  title,
  description,
  back,
  children,
}: {
  title: string
  description: string
  back: { href: string; label: string }
  children: React.ReactNode
}) {
  return (
    <div className="dashboard-enter flex flex-col gap-5">
      <Button variant="ghost" size="sm" asChild className="-ml-2 self-start">
        <Link href={back.href}>
          <ArrowLeft data-icon="inline-start" /> {back.label}
        </Link>
      </Button>
      <PageHeader title={title} description={description} />
      {children}
    </div>
  )
}

/** Reached by its address: no button leads a reader here. */
const ReadOnly = ({ back }: { back: { href: string; label: string } }) => (
  <EmptyState
    icon={Lock}
    title="You can read the scans, not prepare them"
    description="The pentesters of the project prepare and start its scans."
  >
    <Button variant="outline" asChild>
      <Link href={back.href}>
        <ArrowLeft data-icon="inline-start" /> {back.label}
      </Link>
    </Button>
  </EmptyState>
)

/** Empty, on the target of the address, or the copy of a former scan. */
export function NewScanPage() {
  const isReader = useSession().user?.role === "VIEWER"
  const query = useSearchParams()
  const [projectId, targetId, from] = ["project", "target", "from"].map(
    (name) => query.get(name) ?? "",
  )
  const onTarget = !!projectId && !!targetId
  const options = useScanOptions()
  const project = useProject(projectId, !!projectId)
  const target = useProjectTarget({ projectId, id: targetId }, onTarget)
  const former = useScan({ projectId, targetId, id: from }, onTarget && !!from)

  const loading = [options, project, target, former].some(({ isLoading }) => isLoading)
  if (isReader) return <ReadOnly back={LIST} />
  // Without the project or the target, the form asks for them.
  // Asking again what can run may fail: the form that is being filled stays.
  const error = (options.data ? null : options.error) ?? former.error
  if (loading || error || !options.data) {
    return (
      <DetailPageFallback
        error={error}
        onRetry={() => void (options.error ? options.refetch() : former.refetch())}
        back={LIST}
        missing={{
          icon: Copy,
          title: "There is no scan to copy here",
          description: "It was removed, or you are not a member of its project.",
        }}
      />
    )
  }
  return (
    <FormPage
      title={former.data ? "Prepare a copy" : "New scan"}
      description={
        former.data
          ? `Starts with the settings of ${former.data.name}. The former scan does not change.`
          : "Nothing is sent to the application before you start the scan."
      }
      back={
        former.data ? { href: scanHref(former.data), label: former.data.name } : LIST
      }
    >
      <ScanWizard
        // Another address: another form.
        key={query.toString()}
        options={options.data}
        start={toScanValues(options.data, {
          ...asPlaces(project.data, target.data),
          scan: former.data,
          copied: true,
        })}
      />
    </FormPage>
  )
}

/** A draft is all that can change: what was validated stays as it was. */
export function EditScanPage(path: ScanPath) {
  const { projectId, targetId } = path
  const options = useScanOptions()
  const project = useProject(projectId)
  const target = useProjectTarget({ projectId, id: targetId })
  const scan = useScan(path)
  const { canEdit } = useTargetRights(project.data ?? NO_RIGHT)

  const queries = [scan, project, target, options]
  const failed = queries.find((query) => query.error && !query.data)
  if (!scan.data || !project.data || !target.data || !options.data) {
    return (
      <DetailPageFallback
        error={failed?.error}
        onRetry={() => queries.forEach((query) => query.error && void query.refetch())}
        back={LIST}
        missing={{
          icon: ScanLine,
          title: "Scan not found",
          description: "It was removed, or you are not a member of its project.",
        }}
      />
    )
  }
  const back = { href: scanHref(path), label: scan.data.name }
  // The form itself says that the project is archived.
  if (!canEdit && project.data.status !== "ARCHIVED") return <ReadOnly back={back} />
  if (scan.data.status !== "DRAFT") {
    return (
      <EmptyState
        icon={FileLock2}
        title="This scan can no longer change"
        description="Its settings were frozen when it was validated. Prepare a copy of it instead."
      >
        <Button variant="outline" asChild>
          <Link href={back.href}>Open the scan</Link>
        </Button>
        <Button asChild>
          <Link href={newScanHref({ projectId, targetId, from: path.id })}>
            Prepare a copy
          </Link>
        </Button>
      </EmptyState>
    )
  }
  return (
    <FormPage
      title="Finish the draft"
      description="Nothing is sent to the application before you start the scan."
      back={back}
    >
      <ScanWizard
        key={path.id}
        options={options.data}
        draft={scan.data}
        start={toScanValues(options.data, {
          ...asPlaces(project.data, target.data),
          scan: scan.data,
        })}
      />
    </FormPage>
  )
}
