import type { Project } from "@/lib/api/models"
import { useProjectMembers } from "@/lib/api/projects"
import { useSession } from "@/lib/auth/session"

/** The names behind the identifiers of a scan: the API of the scans has none. */
export function usePeople(project: Project) {
  const { user } = useSession()
  const members = useProjectMembers(project.id, { limit: 100 })

  return (id: string | null): string => {
    if (!id) return "A deleted account"
    if (id === user?.userId) return `${user.name} (you)`
    if (id === project.owner?.id) return project.owner.name
    return (
      members.data?.data.find((member) => member.user.id === id)?.user.name ??
      // An administrator, or a former member.
      (members.isPending ? "…" : "Someone outside the project")
    )
  }
}
