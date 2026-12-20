"use client"

import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"

import {
  FormAlert,
  FormField,
  SelectField,
  showErrors,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { OwnerPicker, type Option } from "@/components/forms/search-select"
import { FormDialog } from "@/components/shared/form-dialog"
import { LoadError } from "@/components/shared/load-error"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { Project, ProjectSummary } from "@/lib/api/models"
import {
  useCreateProject,
  useProject,
  useTransferProject,
  useUpdateProject,
} from "@/lib/api/projects"
import {
  EDITABLE_STATUSES,
  PRIORITIES,
  projectSchema,
  toProjectBody,
  toProjectValues,
  VISIBILITIES,
} from "@/lib/project-values"
import { humanize } from "@/lib/utils"

const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: humanize(value) }))

export function CreateProjectDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const create = useCreateProject()
  return (
    <ProjectForm
      title="New project"
      description="Set up a security testing engagement. You can add its members next."
      submitLabel="Create project"
      onClose={onClose}
      onSubmit={async (body) => {
        const { id } = await create.mutateAsync(body)
        router.push(`/projects/${id}`)
      }}
    />
  )
}

/** The list only has a summary: the whole project is loaded first. */
export function EditProjectDialog({
  id,
  onClose,
}: {
  id: string
  onClose: () => void
}) {
  const { data: project, error, refetch } = useProject(id)
  const update = useUpdateProject()

  if (!project) {
    return (
      <Dialog open onOpenChange={onClose}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit project</DialogTitle>
            <DialogDescription>Loading its details…</DialogDescription>
          </DialogHeader>
          {error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <Skeleton className="h-64 rounded-2xl" />
          )}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <ProjectForm
      project={project}
      title={`Edit ${project.name}`}
      description="Its members see these details."
      submitLabel="Save changes"
      onClose={onClose}
      onSubmit={(body) => update.mutateAsync({ id, body })}
    />
  )
}

/** Where the API puts a mistake about the testing period. */
const FIELD_OF_API = {
  engagementStartsAt: "startsOn",
  engagementEndsAt: "endsOn",
} as const

const formSchema = projectSchema.and(
  z.object({ owner: z.custom<Option | null>() }),
)

function ProjectForm({
  project,
  title,
  description,
  submitLabel,
  onSubmit,
  onClose,
}: {
  project?: Project
  title: string
  description: string
  submitLabel: string
  onSubmit: (
    body: ReturnType<typeof toProjectBody> & { ownerId?: string },
  ) => Promise<unknown>
  onClose: () => void
}) {
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { ...toProjectValues(project), owner: null },
  })
  const { control, formState } = form

  const submit = form.handleSubmit(async ({ owner, ...values }) => {
    try {
      await onSubmit({
        ...toProjectBody(values),
        ...(owner && { ownerId: owner.id }),
      })
      onClose()
    } catch (error) {
      showErrors(
        error,
        form.setError,
        ["name", "description", "tags", "authorizationReference"],
        FIELD_OF_API,
      )
    }
  })

  return (
    <FormDialog
      title={title}
      description={description}
      className="sm:max-w-xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton
          pending={formState.isSubmitting}
          disabled={!!project && !formState.isDirty}
        >
          {submitLabel}
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <TextField
        control={control}
        name="name"
        label="Name"
        placeholder="Acme web application"
        maxLength={150}
        autoFocus
      />
      <TextareaField
        control={control}
        name="description"
        label="Description (optional)"
        placeholder="Scope, constraints, contacts"
        rows={3}
        maxLength={5000}
      />
      <div className="grid gap-5 sm:grid-cols-3 sm:gap-4">
        <SelectField
          control={control}
          name="status"
          label="Status"
          options={options(EDITABLE_STATUSES)}
        />
        <SelectField
          control={control}
          name="priority"
          label="Priority"
          options={options(PRIORITIES)}
        />
        <SelectField
          control={control}
          name="visibility"
          label="Visibility"
          options={options(VISIBILITIES)}
        />
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        Private: only its team knows that it exists. Internal: every signed-in
        user sees its name and status.
      </p>
      {project ? null : (
        <FormField
          control={control}
          name="owner"
          label="Owner (optional)"
          description="An administrator or a pentester. You, by default."
        >
          {(field) => (
            <OwnerPicker
              {...field}
              value={field.value as Option | null}
              placeholder="You"
              clearable
            />
          )}
        </FormField>
      )}
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
        <TextField
          control={control}
          name="startsOn"
          type="date"
          label="Testing starts (optional)"
        />
        <TextField
          control={control}
          name="endsOn"
          type="date"
          label="Testing ends (optional)"
        />
      </div>
      <TextField
        control={control}
        name="authorizationReference"
        label="Authorization (optional)"
        description="The document that authorises the tests: contract, order, signed letter."
        placeholder="SOW-2027-014"
        maxLength={255}
      />
      <TextField
        control={control}
        name="tags"
        label="Tags (optional)"
        description="Separated by commas."
        placeholder="web, api"
      />
    </FormDialog>
  )
}

const transferSchema = z.object({
  owner: z.custom<Option | null>((value) => !!value, "Choose the new owner."),
})

export function TransferProjectDialog({
  project,
  onClose,
}: {
  project: ProjectSummary
  onClose: () => void
}) {
  const transfer = useTransferProject()
  const form = useForm<z.infer<typeof transferSchema>>({
    resolver: zodResolver(transferSchema),
    defaultValues: { owner: null },
  })
  const { errors, isSubmitting, submitCount } = form.formState

  const submit = form.handleSubmit(async ({ owner }) => {
    if (!owner) return
    try {
      await transfer.mutateAsync({ id: project.id, ownerId: owner.id })
      onClose()
    } catch (error) {
      showErrors(error, form.setError)
    }
  })

  return (
    <FormDialog
      title={`Transfer ${project.name}`}
      description="The new owner is notified. If they were a member, the ownership replaces their membership."
      onSubmit={submit}
      onCancel={onClose}
      submit={<SubmitButton pending={isSubmitting}>Transfer</SubmitButton>}
    >
      <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
      <FormField
        control={form.control}
        name="owner"
        label="New owner"
        description="An active administrator or pentester."
      >
        {(field) => (
          <OwnerPicker
            {...field}
            value={field.value as Option | null}
            placeholder="Choose someone"
          />
        )}
      </FormField>
    </FormDialog>
  )
}
