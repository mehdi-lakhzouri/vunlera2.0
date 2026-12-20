"use client"

import * as React from "react"
import { FileDown } from "lucide-react"
import { PendingAction } from "@/components/scanning/pending-action"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import type { ReportFormat, ReportScope } from "@/lib/scanning/types"

interface GenerateReportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  scope: ReportScope
  /** Roughly how many findings this scope covers, for the size warning. */
  findingCount?: number
}

/** Above this, a bundle is slow enough that the user should be told. */
const LARGE_REPORT_THRESHOLD = 150

const SCOPE_LABEL: Record<ReportScope, string> = {
  FINDING: "this finding",
  SCAN: "this scan",
  PROJECT: "this project",
}

/**
 * Shell only. All form state lives in {@link GenerateReportForm}, which Radix
 * unmounts when the dialog closes — so the form resets by construction and
 * needs no reset effect (which would be a cascading render on every open).
 */
export function GenerateReportDialog(props: GenerateReportDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <GenerateReportForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function GenerateReportForm({
  onOpenChange,
  scope,
  findingCount,
}: GenerateReportDialogProps) {
  const isBundle = scope !== "FINDING"

  const [title, setTitle] = React.useState("")
  const [formats, setFormats] = React.useState<ReportFormat[]>(["PDF", "DOCX"])
  // Evidence and the reasoning trace default OFF for bundles: hundreds of
  // findings with full request/response pairs is a document nobody reads and a
  // render that can exhaust memory.
  const [includeHttpEvidence, setIncludeHttpEvidence] = React.useState(!isBundle)
  const [includeReasoningTrace, setIncludeReasoningTrace] =
    React.useState(!isBundle)
  const [includeAnalystHistory, setIncludeAnalystHistory] = React.useState(true)
  const [generateExplanations, setGenerateExplanations] = React.useState(true)

  function toggleFormat(format: ReportFormat, checked: boolean) {
    setFormats((current) =>
      checked
        ? [...new Set([...current, format])]
        : current.filter((entry) => entry !== format),
    )
  }

  const large = isBundle && (findingCount ?? 0) > LARGE_REPORT_THRESHOLD

  return (
    <>
        <DialogHeader>
          <DialogTitle>Generate report</DialogTitle>
          <DialogDescription>
            Builds a detailed report for {SCOPE_LABEL[scope]}: scanner facts,
            the automated verdict and why it was reached, the captured HTTP
            proof, and the analyst decision.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          <div className="space-y-2">
            <Label htmlFor="report-title">Title (optional)</Label>
            <Input
              id="report-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Leave blank to name it automatically"
              maxLength={160}
            />
          </div>

          <div className="space-y-2">
            <Label>Formats</Label>
            <div className="flex gap-4">
              {(["PDF", "DOCX"] as const).map((format) => (
                <label
                  key={format}
                  className="flex items-center gap-2 text-sm cursor-pointer"
                >
                  <Checkbox
                    checked={formats.includes(format)}
                    onCheckedChange={(checked) =>
                      toggleFormat(format, checked === true)
                    }
                  />
                  {format === "PDF" ? "PDF" : "Word (.docx)"}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <Label>Include</Label>
            <Option
              checked={includeHttpEvidence}
              onChange={setIncludeHttpEvidence}
              label="HTTP evidence"
              hint="The captured baseline, control and attacked request/response pairs — the proof behind the verdict."
            />
            <Option
              checked={includeAnalystHistory}
              onChange={setIncludeAnalystHistory}
              label="Analyst decision history"
              hint="Every recorded decision, not just the current one."
            />
            <Option
              checked={includeReasoningTrace}
              onChange={setIncludeReasoningTrace}
              label="Reasoning trace"
              hint="The agent's steps, where a model reasoned the verdict."
            />
            <Option
              checked={generateExplanations}
              onChange={setGenerateExplanations}
              label="Write missing explanations"
              hint="Generates the plain-language explanation where one is missing. Uses the local model, so this can add time."
            />
          </div>

          {large && (
            <Alert>
              <AlertDescription className="text-xs">
                This covers about {findingCount} findings and may take several
                minutes. Explanations are generated for the highest-risk,
                least-reviewed findings first, and the report states plainly
                which ones it could not reach.
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <PendingAction>
            <FileDown className="size-4" />
            Generate
          </PendingAction>
        </DialogFooter>
    </>
  )
}

function Option({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  hint: string
}) {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        className="mt-0.5"
      />
      <span className="space-y-0.5">
        <span className="text-sm block leading-none">{label}</span>
        <span className="text-xs text-muted-foreground block">{hint}</span>
      </span>
    </label>
  )
}
