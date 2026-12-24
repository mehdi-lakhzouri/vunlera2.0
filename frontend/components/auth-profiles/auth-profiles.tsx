"use client"

import * as React from "react"
import { KeyRound, Plus } from "lucide-react"

import { METHODS, MethodIcon } from "@/components/auth-profiles/auth-meta"
import { ProfileCard } from "@/components/auth-profiles/profile-card"
import { ProfileSheet } from "@/components/auth-profiles/profile-sheet"
import {
  MethodStrip,
  ReadinessAlert,
  useReadiness,
} from "@/components/auth-profiles/readiness"
import { useProfileActions } from "@/components/auth-profiles/use-profile-actions"
import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { ViewToggle, type View } from "@/components/data-table/view-toggle"
import { ActionsMenu } from "@/components/shared/actions-menu"
import { AuthProfileStatusBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { useTargetRights } from "@/components/targets/use-target-actions"
import { Button } from "@/components/ui/button"
import { SectionHeader } from "@/components/zap/catalog"
import { useTarget } from "@/hooks/use-target"
import { useAuthProfiles, useStartAuthTest } from "@/lib/api/auth-profiles"
import type {
  AuthMethod,
  AuthProfile,
  AuthProfileState,
  AuthProfileStatus,
  Project,
  Target,
} from "@/lib/api/models"
import { METHOD_VALUES } from "@/lib/auth-profile-values"
import { returnFocusTo } from "@/lib/utils"

/** The active profiles are what the list shows without this filter. */
type State = Exclude<AuthProfileState, "ACTIVE">

type Filters = {
  method: AuthMethod | undefined
  status: AuthProfileStatus | undefined
  state: State | undefined
}

const STATUS_VALUES: AuthProfileStatus[] = [
  "NOT_TESTED",
  "TESTING",
  "VERIFIED",
  "FAILED",
  "INCONCLUSIVE",
  "STALE",
  "DISABLED",
]

/** The accounts with which ZAP can sign in to a target. */
export function AuthProfiles({
  project,
  target,
}: {
  project: Project
  target: Target
}) {
  const rights = useTargetRights(project)
  const live = target.status === "ACTIVE"
  const canEdit = rights.canEdit && live
  const canDelete = rights.canDelete && live

  const [view, setView] = React.useState<View>("table")
  const details = useTarget<AuthProfile>()
  const detailsTrigger = React.useRef<Element | null>(null)
  const readiness = useReadiness(project, target)
  const start = useStartAuthTest()

  const list = useListState<Filters>({
    filters: { method: undefined, status: undefined, state: undefined },
  })
  const query = useAuthProfiles(
    { projectId: project.id, targetId: target.id },
    { ...list.params, state: list.params.state ?? "ACTIVE" },
  )

  const openDetails = (profile: AuthProfile) => {
    detailsTrigger.current = document.activeElement
    details.show(profile)
  }
  const { dialogs, actionsFor, createProfile, changeCredentials } =
    useProfileActions({
      target,
      capabilities: readiness.capabilities,
      canEdit,
      canDelete,
      onCreated: details.show,
      onGone: details.close,
    })

  const columns: Column<AuthProfile>[] = [
    {
      id: "name",
      header: "Profile",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.name}
          subtitle={original.testIdentity}
          media={<MethodIcon method={original.method} className="size-8" />}
          onOpen={original.deletedAt ? undefined : () => openDetails(original)}
        />
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <AuthProfileStatusBadge value={row.original.status} />,
    },
    {
      id: "method",
      header: "Method",
      cell: ({ row }) => METHODS[row.original.method].label,
    },
    { id: "role", header: "Role", cell: ({ row }) => row.original.role },
    {
      id: "verifiedAt",
      header: "Last verified",
      cell: ({ row }) => <DateCell value={row.original.verifiedAt} none="Never" />,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <ActionsMenu
            label={`Actions for ${original.name}`}
            actions={actionsFor(original)}
          />
        </div>
      ),
    },
  ]

  const shared = {
    label: "Authentication profiles",
    query,
    list,
    getRowId: ({ id }: AuthProfile) => id,
    searchLabel: "Search by name, role or account",
    filters: (
      <>
        <FilterSelect
          label="Status"
          all="All statuses"
          options={STATUS_VALUES}
          value={list.filters.status}
          onChange={(value) => list.setFilter("status", value)}
        />
        <FilterSelect
          label="Method"
          all="All methods"
          options={METHOD_VALUES}
          value={list.filters.method}
          onChange={(value) => list.setFilter("method", value)}
          format={(value) => METHODS[value].label}
        />
        <FilterSelect<State>
          label="State"
          all="Active"
          options={rights.canSeeDeleted ? ["ARCHIVED", "DELETED"] : ["ARCHIVED"]}
          value={list.filters.state}
          onChange={(value) => list.setFilter("state", value)}
        />
      </>
    ),
    empty: {
      icon: KeyRound,
      title: "No authentication profile yet",
      description: canEdit
        ? "Without one, tests only see the public pages. Describe how a test account signs in."
        : "Without one, tests only see the public pages. The project's pentesters add them.",
      children: canEdit ? (
        <Button size="sm" onClick={createProfile}>
          <Plus className="size-4" /> New profile
        </Button>
      ) : undefined,
    },
  }

  return (
    <>
      <SectionHeader
        title="Authentication"
        description="How ZAP signs in, to see what is behind the login. Test accounts only."
      >
        <ViewToggle value={view} onChange={setView} />
        {canEdit ? (
          <Button size="sm" onClick={createProfile}>
            <Plus className="size-4" /> New profile
          </Button>
        ) : null}
      </SectionHeader>

      {live && project.status !== "ARCHIVED" ? (
        <ReadinessAlert obstacles={readiness.obstacles} />
      ) : null}
      <MethodStrip capabilities={readiness.capabilities} />

      {view === "table" ? (
        <DataTable
          {...shared}
          columns={columns}
          onRowClick={openDetails}
          canOpenRow={({ deletedAt }) => !deletedAt}
        />
      ) : (
        <DataCards {...shared}>
          {(profile) => (
            <ProfileCard
              profile={profile}
              actions={actionsFor(profile)}
              onOpen={profile.deletedAt ? undefined : () => openDetails(profile)}
            />
          )}
        </DataCards>
      )}

      {details.target ? (
        <ProfileSheet
          key={details.target.id}
          profile={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) =>
            returnFocusTo(detailsTrigger.current)(event)
          }
          canEdit={canEdit}
          reasonAgainst={readiness.reasonAgainst}
          onTest={(profile) => start.mutate(profile)}
          onCredentials={changeCredentials}
          actionsFor={actionsFor}
        />
      ) : null}
      {dialogs}
    </>
  )
}
