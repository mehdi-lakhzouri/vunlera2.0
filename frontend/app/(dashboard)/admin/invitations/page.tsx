"use client"

import * as React from "react"
import Link from "next/link"
import { Eye, Mail, MailWarning, Plus } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { InviteDialog } from "@/components/invitations/invite-dialog"
import { useInvitationActions } from "@/components/invitations/use-invitation-actions"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { InvitationStatusBadge, RoleBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import {
  DetailField,
  DetailIcon,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { PageHeader } from "@/components/shared/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useTarget } from "@/hooks/use-target"
import { useInvitations, type InvitationFilters } from "@/lib/api/invitations"
import type { Invitation } from "@/lib/api/models"
import { GLOBAL_ROLES } from "@/lib/auth/permissions"
import { formatDateTime } from "@/lib/utils"

type Filters = {
  status: InvitationFilters["status"]
  role: InvitationFilters["role"]
}

export default function InvitationsPage() {
  const list = useListState<Filters>({
    filters: { status: undefined, role: undefined },
  })
  const query = useInvitations(list.params)
  const details = useTarget<string>()
  // From the list, so that the panel follows what its actions change.
  const shown = query.data?.data.find(({ id }) => id === details.target)

  const [inviting, setInviting] = React.useState(false)
  const { dialogs, actionsFor } = useInvitationActions()

  const columns: Column<Invitation>[] = [
    {
      id: "email",
      header: "E-mail",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.email}
          subtitle={original.invitedBy && `Invited by ${original.invitedBy.name}`}
          onOpen={() => details.show(original.id)}
        />
      ),
    },
    {
      id: "role",
      header: "Role",
      cell: ({ row }) => <RoleBadge role={row.original.role} />,
    },
    {
      id: "project",
      header: "Project",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.project?.name ?? "—"}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row: { original } }) => (
        <div className="flex items-center gap-1.5">
          <InvitationStatusBadge value={original.status} />
          {isUndelivered(original) ? (
            <Badge variant="destructive">
              <MailWarning /> Not sent
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      id: "expiresAt",
      header: "Expires",
      cell: ({ row }) => <DateCell value={row.original.expiresAt} />,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <ActionsMenu
            label={`Actions for ${original.email}`}
            actions={[
              {
                label: "View details",
                icon: Eye,
                shortcut: "V",
                onSelect: () => details.show(original.id),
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
        title="Invitations"
        description="The only way to create an account: invite people, then follow their answer."
      >
        <Button size="sm" onClick={() => setInviting(true)}>
          <Plus className="size-4" /> New invitation
        </Button>
      </PageHeader>

      <DataTable
        label="Invitations"
        columns={columns}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        searchLabel="Search by e-mail"
        filters={
          <>
            <FilterSelect
              label="Status"
              all="All statuses"
              options={["PENDING", "ACCEPTED", "EXPIRED", "REVOKED"]}
              value={list.filters.status}
              onChange={(value) => list.setFilter("status", value)}
            />
            <FilterSelect
              label="Role"
              all="All roles"
              options={GLOBAL_ROLES}
              value={list.filters.role}
              onChange={(value) => list.setFilter("role", value)}
            />
          </>
        }
        empty={{
          icon: Mail,
          title: "No invitations yet",
          description: "Invite your first teammate.",
        }}
        onRowClick={({ id }) => details.show(id)}
      />

      {shown ? (
        <InvitationSheet
          invitation={shown}
          open={details.open}
          onOpenChange={details.onOpenChange}
          actions={actionsFor(shown)}
        />
      ) : null}
      <InviteDialog open={inviting} onOpenChange={setInviting} />
      {dialogs}
    </div>
  )
}

const isUndelivered = ({ status, lastSentAt }: Invitation) =>
  status === "PENDING" && !lastSentAt

function InvitationSheet({
  invitation,
  open,
  onOpenChange,
  actions,
}: {
  invitation: Invitation
  open: boolean
  onOpenChange: (open: boolean) => void
  actions: Action[]
}) {
  const { email, role, status, project, projectRole, invitedBy } = invitation
  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      media={
        <DetailIcon>
          <Mail />
        </DetailIcon>
      }
      title={email}
      description={invitedBy ? `Invited by ${invitedBy.name}` : "Invitation"}
      badges={
        <>
          <RoleBadge role={role} />
          <InvitationStatusBadge value={status} />
        </>
      }
      footer={
        actions.length > 0 &&
        actions.map(({ label, icon: Icon, destructive, onSelect }) => (
          <Button
            key={label}
            size="sm"
            variant={destructive ? "destructive" : "outline"}
            onClick={onSelect}
          >
            <Icon className="size-4" /> {label}
          </Button>
        ))
      }
    >
      {isUndelivered(invitation) ? (
        <Alert variant="destructive" className="border-destructive/40">
          <MailWarning />
          <AlertTitle>The e-mail could not be sent</AlertTitle>
          <AlertDescription>Check the address, then resend it.</AlertDescription>
        </Alert>
      ) : null}
      <DetailSection title="Access">
        <DetailField label="Project">
          {project ? (
            <Link
              href={`/projects/${project.id}`}
              className="underline-offset-4 hover:underline"
            >
              {project.name}
            </Link>
          ) : (
            "None"
          )}
        </DetailField>
        <DetailField label="Role in the project">
          {projectRole ? <RoleBadge role={projectRole} /> : null}
        </DetailField>
      </DetailSection>
      <DetailSection title="Timeline">
        <DetailField label="Created">
          {formatDateTime(invitation.createdAt)}
        </DetailField>
        <DetailField label="Last sent">
          {invitation.lastSentAt ? formatDateTime(invitation.lastSentAt) : "Not sent"}
        </DetailField>
        <DetailField label="E-mails sent">{String(invitation.sendCount)}</DetailField>
        <DetailField label="Expires">
          {formatDateTime(invitation.expiresAt)}
        </DetailField>
        {invitation.acceptedAt ? (
          <DetailField label="Accepted">
            {formatDateTime(invitation.acceptedAt)}
          </DetailField>
        ) : null}
        {invitation.revokedAt ? (
          <DetailField label="Revoked">
            {formatDateTime(invitation.revokedAt)}
          </DetailField>
        ) : null}
      </DetailSection>
    </DetailSheet>
  )
}
