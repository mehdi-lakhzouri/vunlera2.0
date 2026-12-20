"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { CheckCircle2, FileUp, XCircle } from "lucide-react"
import { z } from "zod"

import {
  FormAlert,
  FormField,
  SelectField,
  showErrors,
  SubmitButton,
  TextareaField,
} from "@/components/forms/fields"
import { ProjectPicker, type Option } from "@/components/forms/search-select"
import { FormDialog } from "@/components/shared/form-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { useInvite } from "@/lib/api/invitations"
import {
  GLOBAL_ROLES,
  PROJECT_ROLES,
  ROLE_DESCRIPTIONS,
} from "@/lib/auth/permissions"
import { MAX_INVITATIONS, parseInvitations } from "@/lib/invitation-list"
import { humanize } from "@/lib/utils"

const schema = z.object({
  emails: z.string().superRefine((text, context) => {
    const { entries, invalid } = parseInvitations(text, "VIEWER")
    const refuse = (message: string) =>
      context.addIssue({ code: "custom", message })
    if (invalid.length > 0) {
      const shown = invalid.slice(0, 3).join(", ")
      refuse(
        `Not an e-mail address or a role: ${shown}${invalid.length > 3 ? "…" : ""}`,
      )
    } else if (entries.length === 0) {
      refuse("Enter at least one e-mail address.")
    } else if (entries.length > MAX_INVITATIONS) {
      refuse(`Invite at most ${MAX_INVITATIONS} people at once.`)
    }
  }),
  role: z.enum(GLOBAL_ROLES),
  project: z.custom<Option | null>(),
  projectRole: z.enum(PROJECT_ROLES),
})

export function InviteDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // Mounted with the dialog, so that each opening starts empty.
  return open ? <Invite onClose={() => onOpenChange(false)} /> : null
}

function Invite({ onClose }: { onClose: () => void }) {
  const invite = useInvite()
  const file = React.useRef<HTMLInputElement>(null)
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      emails: "",
      role: "PENTESTER",
      project: null,
      projectRole: "PENTESTER",
    },
  })
  const { control, formState } = form
  const [emails, role, project] = useWatch({
    control,
    name: ["emails", "role", "project"],
  })
  const { entries } = parseInvitations(emails, role)
  const onlyViewers =
    role === "VIEWER" && entries.every((entry) => entry.role === "VIEWER")

  const submit = form.handleSubmit(async ({ project, projectRole }) => {
    try {
      await invite.mutateAsync(
        entries.map((entry) => ({
          ...entry,
          ...(project && {
            projectId: project.id,
            // A viewer cannot be more than that in a project.
            projectRole: entry.role === "VIEWER" ? "VIEWER" : projectRole,
          }),
        })),
      )
    } catch (error) {
      showErrors(error, form.setError)
    }
  })

  if (invite.data) return <Results results={invite.data} onClose={onClose} />

  return (
    <FormDialog
      title="Invite people"
      description="Each person receives a link to choose their password. It works for a limited time, and only once."
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton pending={formState.isSubmitting}>
          {entries.length > 1
            ? `Send ${entries.length} invitations`
            : "Send the invitation"}
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>

      <div className="space-y-3">
        <TextareaField
          control={control}
          name="emails"
          label="E-mail addresses"
          description={`One or several, up to ${MAX_INVITATIONS}. Write a role after an address to give it another one: ann@example.com, viewer`}
          placeholder="ann@example.com"
          rows={3}
          autoFocus
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => file.current?.click()}
          >
            <FileUp className="size-4" /> Import a CSV file
          </Button>
          <input
            ref={file}
            type="file"
            accept=".csv,text/csv,text/plain"
            aria-label="CSV file with e-mail and role columns"
            className="hidden"
            onChange={async ({ target }) => {
              const text = await target.files?.[0]?.text()
              target.value = ""
              if (text === undefined) return
              form.setValue("emails", text.trim(), {
                shouldDirty: true,
                shouldValidate: true,
              })
            }}
          />
          {entries.length > 1
            ? entries.slice(0, MAX_INVITATIONS).map((entry) => (
                <Badge
                  key={entry.email}
                  variant="secondary"
                  className="font-normal"
                >
                  {entry.email} · {humanize(entry.role)}
                </Badge>
              ))
            : null}
        </div>
      </div>

      <SelectField
        control={control}
        name="role"
        label="Role"
        options={GLOBAL_ROLES.map((value) => ({
          value,
          label: `${humanize(value)} — ${ROLE_DESCRIPTIONS[value]}`,
        }))}
      />

      <FormField
        control={control}
        name="project"
        label="Project (optional)"
        description="They become a member as soon as they accept."
      >
        {(field) => (
          <ProjectPicker
            {...field}
            value={field.value as Option | null}
            placeholder="No project"
            clearable
          />
        )}
      </FormField>
      {project && onlyViewers ? (
        <p className="text-xs text-muted-foreground">
          Viewers stay viewers in every project.
        </p>
      ) : project ? (
        <SelectField
          control={control}
          name="projectRole"
          label="Role in the project"
          options={PROJECT_ROLES.map((value) => ({
            value,
            label: humanize(value),
          }))}
        />
      ) : null}
    </FormDialog>
  )
}

function Results({
  results: { invited, refused, results },
  onClose,
}: {
  results: NonNullable<ReturnType<typeof useInvite>["data"]>
  onClose: () => void
}) {
  // What needs an answer comes first.
  const sorted = results.toSorted(
    (a, b) => Number(!!a.invitation) - Number(!!b.invitation),
  )

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {refused > 0
              ? `${invited} sent, ${refused} refused`
              : invited === 1
                ? "Invitation sent"
                : `${invited} invitations sent`}
          </DialogTitle>
          <DialogDescription>
            {refused > 0
              ? "The refused addresses did not receive anything."
              : "You will be notified if an e-mail cannot be delivered."}
          </DialogDescription>
        </DialogHeader>
        {/* Focusable, so that the keyboard can scroll it. */}
        <ItemGroup
          tabIndex={0}
          aria-label="Invitations"
          className="max-h-72 gap-2 overflow-y-auto rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          {sorted.map(({ email, invitation, message }) => (
            <Item key={email} role="listitem" variant="outline" size="sm">
              <ItemMedia variant="icon">
                {invitation ? (
                  <CheckCircle2 className="text-green-600" />
                ) : (
                  <XCircle className="text-destructive" />
                )}
              </ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle className="truncate">{email}</ItemTitle>
                <ItemDescription className="line-clamp-none">
                  {invitation
                    ? `${humanize(invitation.role)}${invitation.project ? ` · ${invitation.project.name}` : ""}`
                    : message}
                </ItemDescription>
              </ItemContent>
            </Item>
          ))}
        </ItemGroup>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
