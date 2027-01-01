"use client"

import { useFormContext, useWatch } from "react-hook-form"
import {
  Braces,
  CircleOff,
  FileCode2,
  Globe,
  Link2,
  Loader2,
  TriangleAlert,
} from "lucide-react"

import { ChoiceField, type Choice } from "@/components/forms/choice-field"
import { CheckboxField, FormField, TextField } from "@/components/forms/fields"
import { FileDrop } from "@/components/forms/file-drop"
import { API_FORMATS, LEFT_OUT } from "@/components/scans/scan-meta"
import { LoadError } from "@/components/shared/load-error"
import { Panel } from "@/components/shared/panel"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { ItemDescription } from "@/components/ui/item"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { errorMessage, isApiError } from "@/lib/api/errors"
import type {
  ApiFormat,
  ApiOperations,
  ScanOptions,
  ScanPreview,
} from "@/lib/api/models"
import { useAddApiDescription, useScanPreview } from "@/lib/api/scans"
import {
  type ApiFile,
  readsApiFile,
  type ScanValues,
  toApiImport,
} from "@/lib/scan-values"
import { cn } from "@/lib/utils"

/** The API accepts no more. */
const MAX_MB = 5

const FORMATS: (Choice & { value: ScanValues["apiFormat"] })[] = [
  {
    value: "OFF",
    label: "None",
    icon: CircleOff,
    hint: "ZAP only knows what the spiders find.",
  },
  {
    value: "OPENAPI",
    label: "OpenAPI",
    icon: FileCode2,
    hint: "A REST API, also called Swagger. JSON or YAML.",
  },
  {
    value: "GRAPHQL",
    label: "GraphQL",
    icon: Braces,
    hint: "ZAP asks the API for its schema.",
  },
  {
    value: "SOAP",
    label: "SOAP",
    icon: Globe,
    hint: "A service that a WSDL file describes.",
  },
]

const SOURCES: (Choice & { value: ScanValues["apiSource"] })[] = [
  {
    value: "FILE",
    label: "A file",
    icon: FileCode2,
    hint: "You see now what the scan would call.",
  },
  {
    value: "ADDRESS",
    label: "An address",
    icon: Link2,
    hint: "ZAP reads it when the scan starts, as an anonymous visitor.",
  },
]

/** An API that no page shows: its description tells ZAP what to call. */
export function ApiCard({ options }: { options: ScanOptions }) {
  const { control } = useFormContext<ScanValues>()
  const [project, target, format, apiSource, apiAddress, apiFile, apiWrites] = useWatch({
    control,
    name: [
      "project",
      "target",
      "apiFormat",
      "apiSource",
      "apiAddress",
      "apiFile",
      "apiWrites",
    ],
  })
  const choice = { target, apiFormat: format, apiSource, apiAddress, apiFile, apiWrites }
  const apiImport = toApiImport(choice)
  // This part alone: the rest of the form may not be ready yet, and changes nothing here.
  const preview = useScanPreview(
    apiImport?.descriptionId && project && target
      ? { projectId: project.id, targetId: target.id }
      : undefined,
    { type: "DISCOVERY", preset: "FAST", apiImport },
  )
  // The form does not know the name of the file of a draft: the API does.
  const stored = apiImport?.descriptionId
    ? apiFile?.name || preview.data?.configuration.apiImport?.file?.name
    : null
  const missing = (format: ApiFormat) =>
    options.engines.some(
      ({ engine, available }) => engine === API_FORMATS[format].engine && !available,
    )

  return (
    <Panel
      title="API description"
      icon={Braces}
      description="A spider misses the operations that no page calls. With a description, ZAP calls those inside the scope, then analyses or attacks them too."
    >
      <div className="flex flex-col gap-5">
        <ChoiceField
          control={control}
          name="apiFormat"
          label="Kind of API"
          columns="sm:grid-cols-2"
          choices={FORMATS.map((choice) => ({
            ...choice,
            mark:
              choice.value !== "OFF" && missing(choice.value) ? (
                <Badge
                  variant="outline"
                  className="border-orange-500/40 text-orange-700 dark:text-orange-400"
                >
                  Missing in ZAP
                </Badge>
              ) : null,
          }))}
        />
        {format === "OFF" ? null : (
          <>
            {format === "GRAPHQL" ? null : (
              <ChoiceField
                control={control}
                name="apiSource"
                label="Where it is described"
                choices={SOURCES}
              />
            )}
            {format !== "GRAPHQL" && readsApiFile(choice) ? (
              <DescriptionFile key={format} format={format} stored={stored} />
            ) : (
              <TextField
                control={control}
                name="apiAddress"
                icon={Link2}
                label={format === "GRAPHQL" ? "Address of the API" : "Address"}
                need="required"
                type="url"
                spellCheck={false}
                maxLength={500}
                placeholder={API_FORMATS[format].example}
                description={
                  format === "GRAPHQL"
                    ? "Inside the approved scope. The scan stops when the API refuses to give its schema."
                    : "Inside the approved scope. Only the scan tells what it describes."
                }
              />
            )}
            <CheckboxField
              control={control}
              name="apiWrites"
              label="Also call the operations that change data"
              description={
                format === "OPENAPI"
                  ? "POST, PUT, PATCH and DELETE. Without it, ZAP only reads."
                  : `${API_FORMATS[format].label} does not tell a read from a write, so ZAP needs this to call it. It may create, change or delete data.`
              }
            />
            {!apiImport?.descriptionId ? null : preview.data ? (
              <Called preview={preview.data} stale={preview.isPlaceholderData} />
            ) : preview.error ? (
              <LoadError error={preview.error} onRetry={() => void preview.refetch()} />
            ) : null}
          </>
        )}
      </div>
    </Panel>
  )
}

/** Sent as soon as it is chosen, so that the API tells what it holds. */
function DescriptionFile({
  format,
  stored,
}: {
  format: "OPENAPI" | "SOAP"
  /** The name of the file, which the API holds. Null: not for this target or format. */
  stored: string | null | undefined
}) {
  const { control, setValue, setError, clearErrors } = useFormContext<ScanValues>()
  const [project, target] = useWatch({ control, name: ["project", "target"] })
  const add = useAddApiDescription()

  const pick = async (file: File | null) => {
    setValue("apiFile", null, { shouldDirty: true })
    clearErrors("apiFile")
    if (!file || !project || !target) return
    if (file.size > MAX_MB * 1024 * 1024) {
      return setError("apiFile", { message: `Choose a file of at most ${MAX_MB} MB.` })
    }
    try {
      const place = { projectId: project.id, targetId: target.id }
      const { id, fileName } = await add.mutateAsync({ place, format, file })
      const kept: ApiFile = { id, format, name: fileName, targetId: target.id }
      setValue("apiFile", kept, { shouldDirty: true, shouldValidate: true })
    } catch (error) {
      const [issue] = isApiError(error, "VALIDATION_ERROR") ? error.issues : []
      setError("apiFile", {
        message: issue ? `This file ${issue.messages[0]}.` : errorMessage(error),
      })
    }
  }

  return (
    <FormField
      control={control}
      name="apiFile"
      icon={FileCode2}
      label="File"
      need="required"
    >
      {({ value, ...field }) => (
        <FileDrop
          {...field}
          file={
            add.isPending
              ? add.variables.file
              : value && stored !== null
                ? { name: stored ?? "The chosen file" }
                : null
          }
          onFile={(file) => void pick(file)}
          title="the description"
          hint={
            format === "SOAP"
              ? `A WSDL file, up to ${MAX_MB} MB`
              : `OpenAPI 2 or 3, in JSON or YAML, up to ${MAX_MB} MB`
          }
          icon={FileCode2}
          accept={format === "SOAP" ? ".wsdl,.xml" : ".json,.yaml,.yml"}
          disabled={add.isPending}
        >
          <ItemDescription className="flex items-center gap-1.5 text-xs">
            {add.isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Reading it
              </>
            ) : (
              "Kept for this scan. Nothing was called."
            )}
          </ItemDescription>
        </FileDrop>
      )}
    </FormField>
  )
}

/** What the scan would call of the file, and what it would not. */
function Called({ preview, stale }: { preview: ScanPreview; stale: boolean }) {
  const { api, issues } = preview
  return (
    <div
      aria-busy={stale}
      className={cn("flex flex-col gap-4", stale && "opacity-60")}
    >
      {issues
        .filter(({ field }) => field.startsWith("apiImport"))
        .map(({ field, message }) => (
          <Alert key={field} className="border-yellow-500/40 bg-yellow-500/10">
            <TriangleAlert />
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ))}
      {api ? <Operations api={api} /> : null}
    </div>
  )
}

function Operations({ api: { title, kept, total, operations } }: { api: ApiOperations }) {
  const hidden = total - operations.length
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">
        {title ? `${title}: ` : null}
        {kept.toLocaleString("en-GB")} of {total.toLocaleString("en-GB")}{" "}
        {total === 1 ? "operation" : "operations"} called
      </h3>
      <div className="max-h-80 overflow-y-auto rounded-2xl border">
        <Table>
          <TableHeader className="sticky top-0 bg-card">
            <TableRow>
              <TableHead className="w-24">Method</TableHead>
              <TableHead>Operation</TableHead>
              <TableHead className="w-44">In this scan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {operations.map(({ method, name, leftOut }, index) => (
              // The same operation can be there twice, once for each service.
              <TableRow key={`${index} ${method} ${name}`}>
                <TableCell className="font-mono text-xs">{method}</TableCell>
                <TableCell className="font-mono text-xs break-all whitespace-normal">
                  {name}
                </TableCell>
                <TableCell>
                  {leftOut ? (
                    <Badge variant="outline">{LEFT_OUT[leftOut]}</Badge>
                  ) : (
                    <Badge variant="secondary">Called</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {hidden > 0 ? (
        <p className="text-xs text-muted-foreground">
          And {hidden.toLocaleString("en-GB")} more.
        </p>
      ) : null}
    </section>
  )
}
