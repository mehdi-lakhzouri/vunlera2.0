"use client"

import * as React from "react"
import { Eye, Trash2, UserPlus, Users, UserX } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { InviteDialog } from "@/components/invitations/invite-dialog"
import { ActionsMenu } from "@/components/shared/actions-menu"
import { RoleBadge, UserStatusBadge } from "@/components/shared/badges"
import { DateCell, UserTitle } from "@/components/shared/cells"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useUserActions } from "@/components/users/use-user-actions"
import { UserSheet } from "@/components/users/user-sheet"
import { useTarget } from "@/hooks/use-target"
import type { UserSummary } from "@/lib/api/models"
import { useUsers, type UserFilters } from "@/lib/api/users"
import { GLOBAL_ROLES } from "@/lib/auth/permissions"

type Filters = {
  role: UserFilters["role"]
  status: UserFilters["status"]
  mfa: "on" | "off" | undefined
}
type SortField = NonNullable<UserFilters["sortBy"]>

const SORTABLE: SortField[] = ["name", "email", "role", "createdAt", "lastLoginAt"]

export default function UsersPage() {
  const list = useListState<Filters, SortField>({
    filters: { role: undefined, status: undefined, mfa: undefined },
    sort: { by: "createdAt", order: "desc" },
  })
  const { mfa, ...params } = list.params
  const query = useUsers({
    ...params,
    mfaEnabled: mfa && mfa === "on",
    sortBy: list.sort?.by,
    sortOrder: list.sort?.order,
  })

  const details = useTarget<UserSummary>()
  const [inviting, setInviting] = React.useState(false)
  const { dialogs, actionsFor, suspendUsers, deleteUsers, self } =
    useUserActions({ onGone: details.close })

  const columns: Column<UserSummary>[] = [
    {
      id: "name",
      header: "User",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <UserTitle user={original} onOpen={() => details.show(original)} />
      ),
    },
    {
      id: "role",
      header: "Role",
      cell: ({ row }) => <RoleBadge role={row.original.role} />,
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <UserStatusBadge value={row.original.status} />,
    },
    {
      id: "mfa",
      header: "Two factors",
      cell: ({ row }) => (
        <Badge variant={row.original.mfaEnabled ? "secondary" : "outline"}>
          {row.original.mfaEnabled ? "On" : "Off"}
        </Badge>
      ),
    },
    {
      id: "lastLoginAt",
      header: "Last sign-in",
      cell: ({ row }) => <DateCell value={row.original.lastLoginAt} none="Never" />,
    },
    {
      id: "createdAt",
      header: "Created",
      cell: ({ row }) => <DateCell value={row.original.createdAt} />,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <ActionsMenu
            label={`Actions for ${original.name}`}
            actions={[
              {
                label: "View details",
                icon: Eye,
                shortcut: "V",
                onSelect: () => details.show(original),
              },
              ...actionsFor(original),
            ]}
          />
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage platform access, roles, and permissions."
      >
        <Button size="sm" onClick={() => setInviting(true)}>
          <UserPlus className="size-4" /> Invite
        </Button>
      </PageHeader>

      <DataTable
        label="Users"
        columns={columns}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        sortable={SORTABLE}
        searchLabel="Search by name or e-mail"
        filters={
          <>
            <FilterSelect
              label="Role"
              all="All roles"
              options={GLOBAL_ROLES}
              value={list.filters.role}
              onChange={(value) => list.setFilter("role", value)}
            />
            <FilterSelect
              label="Status"
              all="Active and suspended"
              options={["ACTIVE", "SUSPENDED", "DELETED"]}
              value={list.filters.status}
              onChange={(value) => list.setFilter("status", value)}
            />
            <FilterSelect
              label="Two factors"
              all="Any second factor"
              options={["on", "off"]}
              format={(value) => `Two factors ${value}`}
              value={list.filters.mfa}
              onChange={(value) => list.setFilter("mfa", value)}
            />
          </>
        }
        empty={{
          icon: Users,
          title: "No users yet",
          description: "Invite your teammates to get started.",
        }}
        onRowClick={details.show}
        canSelect={({ id, status }) => id !== self && status !== "DELETED"}
        bulkActions={(users) => {
          const active = users.filter(({ status }) => status === "ACTIVE")
          return (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                disabled={active.length === 0}
                onClick={() => suspendUsers(active)}
              >
                <UserX className="size-4" /> Suspend
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="h-9"
                onClick={() => deleteUsers(users)}
              >
                <Trash2 className="size-4" /> Delete
              </Button>
            </>
          )
        }}
      />

      {details.target ? (
        <UserSheet
          user={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          actions={actionsFor}
        />
      ) : null}
      <InviteDialog open={inviting} onOpenChange={setInviting} />
      {dialogs}
    </div>
  )
}
