"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { Crosshair, FileInput, FileJson, FolderOpen, Tag } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"

import {
  FormAlert,
  FormField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { FileDrop } from "@/components/forms/file-drop"
import {
  ProjectPicker,
  TargetPicker,
  type Option,
} from "@/components/forms/search-select"
import { ReportDetails } from "@/components/scans/list/report-content"
import { scanHref } from "@/components/scans/scan-meta"
import { FormDialog } from "@/components/shared/form-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { Button } from "@/components/ui/button"
import type { Target } from "@/lib/api/models"
import { useImportScan } from "@/lib/api/scans"
import { formatDate } from "@/lib/utils"
import { readReport, type ReportContent } from "@/lib/zap-report"

const NAME_MAX = 120
/** The API accepts no more. */
const MAX_MB = 10
const MAX_BYTES = MAX_MB * 1024 * 1024

interface Report {
  file: File
  /** Null: it is not a report of ZAP. Undefined: too large to be read. */
  content: ReportContent | null | undefined
}

const schema = z.object({
  project: z.custom<Option | null>().refine(Boolean, "Choose a project."),
  target: z.custom<Option | null>().refine(Boolean, "Choose a target."),
  name: z.string().trim().max(NAME_MAX, `Use at most ${NAME_MAX} characters.`),
  report: z
    .custom<Report | null>()
    .refine(Boolean, "Choose the report.")
    .refine(
      (report) => !report || report.file.size <= MAX_BYTES,
      `Choose a file of at most ${MAX_MB} MB.`,
    )
    .refine(
      (report) => report?.content !== null,
      "This is not the Traditional JSON Report of ZAP.",
    ),
})
type Values = z.infer<typeof schema>

/** Keeps the report of a ZAP that ran elsewhere, on one target or on the one chosen. */
export function ImportReport({
  target,
  size,
}: {
  target?: Target
} & Pick<React.ComponentProps<typeof Button>, "size">) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="outline" size={size} onClick={() => setOpen(true)}>
        <FileInput data-icon="inline-start" /> Import a report
      </Button>
      {open ? <ImportDialog target={target} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function ImportDialog({ target, onClose }: { target?: Target; onClose: () => void }) {
  const router = useRouter()
  const importScan = useImportScan()
  const suggested = `Imported report, ${formatDate(new Date().toISOString())}`
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      project: target ? { id: target.projectId, label: "" } : null,
      target: target ? { id: target.id, label: target.name } : null,
      name: "",
      report: null,
    },
  })
  const { control, formState, handleSubmit, setError, setValue } = form
  const project = useWatch({ control, name: "project" })
  const latest = React.useRef<File>(null)

  const pick = async (file: File | null) => {
    latest.current = file
    if (!file) return form.resetField("report")
    const content = file.size > MAX_BYTES ? undefined : await readReport(file)
    // A smaller file may be read before the one that it replaces.
    if (file === latest.current) {
      setValue("report", { file, content }, { shouldValidate: true })
    }
  }

  const submit = handleSubmit(async ({ project, target, name, report }) => {
    if (!project || !target || !report) return
    try {
      const scan = await importScan.mutateAsync({
        place: { projectId: project.id, targetId: target.id },
        name: name || suggested,
        report: report.file,
      })
      toast.success("Report imported.")
      onClose()
      router.push(scanHref(scan))
    } catch (error) {
      showErrors(error, setError, ["name", "report"])
    }
  })

  return (
    <FormDialog
      title="Import a ZAP report"
      description={`Keeps the alerts of a scan that ran in another ZAP${target ? `, on ${target.name}` : ""}. Those outside the approved scope are left out.`}
      onSubmit={submit}
      onCancel={onClose}
      submit={<SubmitButton pending={formState.isSubmitting}>Import</SubmitButton>}
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      {target ? null : (
        <>
          <FormField
            control={control}
            name="project"
            icon={FolderOpen}
            label="Project"
            need="required"
          >
            {({ value, onChange, ...field }) => (
              <ProjectPicker
                {...field}
                value={value as Option | null}
                placeholder="Choose a project"
                onChange={(option) => {
                  onChange(option)
                  // A target belongs to one project.
                  setValue("target", null)
                }}
              />
            )}
          </FormField>
          <FormField
            control={control}
            name="target"
            icon={Crosshair}
            label="Target"
            need="required"
          >
            {({ value, onChange, ...field }) => (
              <TargetPicker
                {...field}
                projectId={project?.id}
                value={value as Option | null}
                placeholder={project ? "Choose a target" : "Choose a project first"}
                onChange={onChange}
              />
            )}
          </FormField>
        </>
      )}
      <FormField
        control={control}
        name="report"
        icon={FileJson}
        label="Report"
        need="required"
        info={
          <InfoTip label="Where to find the report">
            In ZAP, open Report, then Generate Report, and choose the template
            Traditional JSON Report.
          </InfoTip>
        }
      >
        {({ value, ...field }) => {
          const report = value as Report | null
          return (
            <FileDrop
              {...field}
              file={report?.file ?? null}
              onFile={(file) => void pick(file)}
              title="the report"
              hint={`Traditional JSON Report, up to ${MAX_MB} MB`}
              icon={FileJson}
              // Otherwise its explanation takes the focus, and covers the dialog.
              autoFocus={!!target}
              accept=".json,application/json"
              disabled={formState.isSubmitting}
            >
              {report ? (
                <ReportDetails size={report.file.size} content={report.content} />
              ) : null}
            </FileDrop>
          )
        }}
      </FormField>
      <TextField
        control={control}
        name="name"
        icon={Tag}
        label="Name"
        need="optional"
        maxLength={NAME_MAX}
        placeholder={suggested}
        description="Left empty, it takes the name shown here."
      />
    </FormDialog>
  )
}
