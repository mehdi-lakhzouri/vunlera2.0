"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Eye,
  Search,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react"
import { z } from "zod"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import {
  FormAlert,
  FormField,
  SelectField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { RoleBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { FormDialog } from "@/components/shared/form-dialog"
import { UserAvatar } from "@/components/shared/user-avatar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { useDebounced } from "@/hooks/use-debounced"
import { errorMessage } from "@/lib/api/errors"
import type {
  Project,
  ProjectMember,
  ProjectRole,
  UserSummary,
} from "@/lib/api/models"
import {
  useAddMembers,
  useChangeMemberRole,
  useProjectMembers,
  useRemoveMember,
} from "@/lib/api/projects"
import { useUsers } from "@/lib/api/users"
import { PROJECT_ROLES } from "@/lib/auth/permissions"
import { humanize } from "@/lib/utils"

type Filters = { role: ProjectRole | undefined }

export function ProjectMembers({
  project,
  canManage,
}: {
  project: Project
  /** Also requires a project that is not archived. */
  canManage: boolean
}) {
  const list = useListState<Filters>({ filters: { role: undefined } })
  const query = useProjectMembers(project.id, list.params)
  const changeRole = useChangeMemberRole()
  const remove = useRemoveMember()
  const [adding, setAdding] = React.useState(false)
  const [dialog, confirm] = useConfirm()

  function actionsFor({ user, role }: ProjectMember): Action[] {
    if (!canManage) return []
    const removeMember = () =>
      remove.mutate({ id: project.id, userId: user.id })
    const other: ProjectRole = role === "VIEWER" ? "PENTESTER" : "VIEWER"
    return [
      {
        label: `Make ${other.toLowerCase()}`,
        icon: other === "VIEWER" ? Eye : ShieldCheck,
        shortcut: "R",
        onSelect: () =>
          changeRole.mutate({ id: project.id, userId: user.id, role: other }),
      },
      {
        label: "Remove",
        icon: UserMinus,
        shortcut: "Delete",
        destructive: true,
        onSelect: () =>
          confirm({
            icon: UserMinus,
            title: `Remove ${user.name} from the project?`,
            description: "They lose access at once, and are notified.",
            confirmLabel: "Remove",
            destructive: true,
            onConfirm: removeMember,
          }),
        onHold: removeMember,
      },
    ]
  }

  const columns: Column<ProjectMember>[] = [
    {
      id: "user",
      header: "Member",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.user.name}
          subtitle={original.user.email}
          media={<UserAvatar name={original.user.name} tone="soft" />}
        />
      ),
    },
    {
      id: "role",
      header: "Role",
      cell: ({ row }) => <RoleBadge role={row.original.role} />,
    },
    {
      id: "addedBy",
      header: "Added by",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.addedBy?.name ?? "—"}
        </span>
      ),
    },
    {
      id: "createdAt",
      header: "Since",
      cell: ({ row }) => <DateCell value={row.original.createdAt} />,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <ActionsMenu
            label={`Actions for ${original.user.name}`}
            actions={actionsFor(original)}
          />
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {project.owner.name} owns the project, and is not in this list.
        </p>
        {canManage ? (
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus className="size-4" /> Add members
          </Button>
        ) : null}
      </div>
      <DataTable
        label="Members"
        columns={columns}
        getRowId={({ user }) => user.id}
        query={query}
        list={list}
        searchLabel="Search by name or e-mail"
        filters={
          <FilterSelect
            label="Role"
            all="All roles"
            options={PROJECT_ROLES}
            value={list.filters.role}
            onChange={(value) => list.setFilter("role", value)}
          />
        }
        empty={{
          icon: Users,
          title: "No members yet",
          description: "Only the owner and the administrators see this project.",
        }}
      />
      {adding ? (
        <AddMembersDialog project={project} onClose={() => setAdding(false)} />
      ) : null}
      {dialog}
    </div>
  )
}

/** The API adds at most this many people at once. */
const MAX_MEMBERS = 50

const schema = z.object({
  role: z.enum(PROJECT_ROLES),
  users: z
    .array(z.custom<UserSummary>())
    .min(1, "Choose at least one person.")
    .max(MAX_MEMBERS, `Add at most ${MAX_MEMBERS} people at once.`),
})

function AddMembersDialog({
  project,
  onClose,
}: {
  project: Project
  onClose: () => void
}) {
  const add = useAddMembers()
  const members = useProjectMembers(project.id, { limit: 100 })
  const taken = new Set([
    project.owner.id,
    ...(members.data?.data.map(({ user }) => user.id) ?? []),
  ])

  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { role: "PENTESTER", users: [] },
  })
  const { errors, isSubmitting, submitCount } = form.formState

  const submit = form.handleSubmit(async ({ role, users }) => {
    try {
      await add.mutateAsync({
        id: project.id,
        members: users.map((user) => ({
          userId: user.id,
          // A viewer cannot be more than that in a project.
          role: user.role === "VIEWER" ? "VIEWER" : role,
        })),
      })
      onClose()
    } catch (error) {
      showErrors(error, form.setError)
    }
  })

  return (
    <FormDialog
      title="Add members"
      description="They get access at once, and are notified."
      onSubmit={submit}
      onCancel={onClose}
      submit={<SubmitButton pending={isSubmitting}>Add members</SubmitButton>}
    >
      <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
      <SelectField
        control={form.control}
        name="role"
        label="Role in the project"
        description="Viewers of the platform stay viewers in every project."
        options={PROJECT_ROLES.map((value) => ({
          value,
          label: humanize(value),
        }))}
      />
      <FormField control={form.control} name="users" label="People">
        {({ value, ...field }) => (
          <PeoplePicker
            {...field}
            selected={value as UserSummary[]}
            taken={taken}
          />
        )}
      </FormField>
    </FormDialog>
  )
}

/** Several users at once. The choice survives a new search. */
function PeoplePicker({
  selected,
  onChange,
  taken,
  ...input
}: {
  selected: UserSummary[]
  onChange: (users: UserSummary[]) => void
  /** Already in the project. */
  taken: Set<string>
} & Omit<React.ComponentProps<"input">, "onChange">) {
  const [search, setSearch] = React.useState("")
  const settled = useDebounced(search.trim())
  const { data, error } = useUsers({
    search: settled || undefined,
    status: "ACTIVE",
    sortBy: "name",
    sortOrder: "asc",
    limit: 50,
  })

  return (
    <div className="space-y-2">
      <InputGroup className="h-10">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          {...input}
          type="search"
          placeholder="Search by name or e-mail…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          {selected.length} selected
        </InputGroupAddon>
      </InputGroup>
      <ScrollArea className="h-64 rounded-2xl border">
        {error ? (
          <p role="alert" className="p-6 text-center text-sm text-destructive">
            {errorMessage(error)}
          </p>
        ) : !data ? (
          <div className="space-y-2 p-3" aria-busy="true">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-10" />
            ))}
          </div>
        ) : data.data.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            No match.
          </p>
        ) : (
          <ul className="divide-y">
            {data.data.map((user) => {
              const present = taken.has(user.id)
              const chosen = selected.some(({ id }) => id === user.id)
              return (
                <li key={user.id}>
                  <label className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50 has-disabled:opacity-50">
                    <Checkbox
                      checked={present || chosen}
                      disabled={present}
                      onCheckedChange={() =>
                        onChange(
                          chosen
                            ? selected.filter(({ id }) => id !== user.id)
                            : [...selected, user],
                        )
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {user.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {present ? "Already in the project" : user.email}
                      </span>
                    </span>
                    <RoleBadge role={user.role} />
                  </label>
                </li>
              )
            })}
          </ul>
        )}
      </ScrollArea>
    </div>
  )
}
