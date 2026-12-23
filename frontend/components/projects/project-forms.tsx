"use client"

import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"

import {
  FormAlert,
  FormField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields"
import { OwnerPicker, type Option } from "@/components/forms/search-select"
import { ProjectForm } from "@/components/projects/project-form"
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
import type { ProjectSummary } from "@/lib/api/models"
import {
  useCreateProject,
  useProject,
  useTransferProject,
  useUpdateProject,
} from "@/lib/api/projects"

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
        const { id } = await create.mutateAsync({
          type: "WEB_APPLICATION",
          ...body,
        })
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
