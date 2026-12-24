"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlignLeft,
  CalendarRange,
  CircleDot,
  Eye,
  FileCheck,
  Flag,
  FolderOpen,
  Lock,
  PenLine,
  ShieldCheck,
  Tags,
  UserRound,
  Users,
} from "lucide-react"
import { z } from "zod"

import { ChoiceField } from "@/components/forms/choice-field"
import {
  FormField,
  SelectField,
  showErrors,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { PeriodPicker } from "@/components/forms/period-picker"
import { OwnerPicker, type Option } from "@/components/forms/search-select"
import { StepsDialog } from "@/components/forms/steps-dialog"
import { FieldDescription } from "@/components/ui/field"
import type { Project } from "@/lib/api/models"
import {
  EDITABLE_STATUSES,
  type Period,
  PRIORITIES,
  projectSchema,
  toProjectBody,
  toProjectValues,
} from "@/lib/project-values"
import { humanize } from "@/lib/utils"

const formSchema = projectSchema.extend({
  owner: z.custom<Option | null>(),
})

type FormValues = z.infer<typeof formSchema>

/** The API knows the testing period as two dates. */
const FIELD_OF_API = {
  engagementStartsAt: "period",
  engagementEndsAt: "period",
} as const

const VISIBILITY = [
  {
    value: "PRIVATE",
    label: "Private",
    icon: Lock,
    hint: "Only its team knows that it exists.",
  },
  {
    value: "INTERNAL",
    label: "Internal",
    icon: Users,
    hint: "Everyone sees its name and status.",
  },
] as const

const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: humanize(value) }))

/**
 * Creates or edits a project in two steps. A new project goes through both; an
 * existing one is saved from either.
 */
export function ProjectForm({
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
    body: ReturnType<typeof toProjectBody> & { ownerId?: string }
  ) => Promise<unknown>
  onClose: () => void
}) {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { ...toProjectValues(project), owner: null },
  })
  const { control } = form

  return (
    <StepsDialog
      form={form}
      isNew={!project}
      title={title}
      description={description}
      submitLabel={submitLabel}
      className="sm:max-w-xl"
      keepsSize
      onSubmit={({ owner, ...values }) =>
        onSubmit({
          ...toProjectBody(values),
          ...(owner && { ownerId: owner.id }),
        })
      }
      onRefused={(error) =>
        showErrors(
          error,
          form.setError,
          ["name", "description", "tags", "authorizationReference"],
          FIELD_OF_API
        )
      }
      onClose={onClose}
      steps={[
        {
          title: "Project",
          icon: FolderOpen,
          fields: ["name", "description", "status", "priority", "visibility"],
          content: (
            <>
              <TextField
                control={control}
                name="name"
                icon={PenLine}
                label="Name"
                placeholder="Acme web application"
                maxLength={150}
                autoFocus
              />
              <TextareaField
                control={control}
                name="description"
                icon={AlignLeft}
                label="Description (optional)"
                placeholder="Scope, constraints, contacts"
                className="min-h-24"
                maxLength={5000}
              />
              <div className="grid grid-cols-2 gap-4">
                <SelectField
                  control={control}
                  name="status"
                  icon={CircleDot}
                  label="Status"
                  options={options(EDITABLE_STATUSES)}
                />
                <SelectField
                  control={control}
                  name="priority"
                  icon={Flag}
                  label="Priority"
                  options={options(PRIORITIES)}
                />
              </div>
              <ChoiceField
                control={control}
                name="visibility"
                icon={Eye}
                label="Visibility"
                choices={VISIBILITY}
              />
            </>
          ),
        },
        {
          title: "Engagement",
          icon: ShieldCheck,
          fields: ["owner", "period", "authorizationReference", "tags"],
          content: (
            <>
              <FieldDescription>
                Everything here is optional. You can fill it in later.
              </FieldDescription>
              {project ? null : (
                <FormField
                  control={control}
                  name="owner"
                  icon={UserRound}
                  label="Owner"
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
              <FormField
                control={control}
                name="period"
                icon={CalendarRange}
                label="Testing period"
              >
                {(field) => (
                  <PeriodPicker {...field} value={field.value as Period | null} />
                )}
              </FormField>
              <TextField
                control={control}
                name="authorizationReference"
                icon={FileCheck}
                label="Authorization"
                description="The contract, order or signed letter that authorises the tests."
                placeholder="SOW-2027-014"
                maxLength={255}
              />
              <TextField
                control={control}
                name="tags"
                icon={Tags}
                label="Tags"
                description="Separated by commas."
                placeholder="web, api"
              />
            </>
          ),
        },
      ]}
    />
  )
}
