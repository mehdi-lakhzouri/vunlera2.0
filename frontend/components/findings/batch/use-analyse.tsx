"use client"

import * as React from "react"
import { Sparkles } from "lucide-react"
import { toast } from "sonner"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { AnalysisBlocked } from "@/components/findings/analysis/analysis-blocked"
import { count } from "@/components/findings/finding-meta"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useAnalysisPreview, useStartAnalyses } from "@/lib/api/analyses"
import type { AnalysisPreview, AnalysisSkipReason, FindingItem } from "@/lib/api/models"

const REASONS: Record<AnalysisSkipReason, string> = {
  NOT_SUPPORTED: "The agent does not support this kind. You can decide yourself on its page.",
  IN_PROGRESS: "Already being analysed.",
  WAITING_FOR_REVIEW: "A proposal already waits for a decision.",
  READ_ONLY: "You can only read its project, or its target is archived.",
  NOT_FOUND: "No longer there.",
  REFUSED: "It could not start.",
}
const REASON_VALUES = Object.keys(REASONS) as AnalysisSkipReason[]

/**
 * Asks before it analyses a selection: what will run, what will not, and why.
 *
 * `const [dialog, analyse] = useAnalyse({ onStarted })`, then `analyse(findings)`.
 */
export function useAnalyse({ onStarted }: { onStarted: (ids: string[]) => void }) {
  const [open, setOpen] = React.useState(false)
  // Kept while the dialog closes, so that its text does not vanish first.
  const [request, setRequest] = React.useState<{
    findings: FindingItem[]
    onDone: () => void
  }>()
  const start = useStartAnalyses()

  const analyse = (findings: FindingItem[], onDone: () => void) => {
    setRequest({ findings, onDone })
    setOpen(true)
  }

  const dialog = request ? (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <Selection
          findings={request.findings}
          starting={start.isPending}
          onCancel={() => setOpen(false)}
          onStart={(ids) =>
            start.mutate(ids, {
              onSuccess: ({ started, skipped }) => {
                setOpen(false)
                request.onDone()
                if (started.length > 0) {
                  onStarted(started)
                  toast.success(`${count(started.length, "analysis", "analyses")} started.`)
                }
                if (skipped.length > 0) {
                  toast.warning(
                    `${count(skipped.length, "finding")} could not start. Try again.`,
                  )
                }
              },
            })
          }
        />
      </DialogContent>
    </Dialog>
  ) : null

  return [dialog, analyse] as const
}

function Selection({
  findings,
  starting,
  onCancel,
  onStart,
}: {
  findings: FindingItem[]
  starting: boolean
  onCancel: () => void
  onStart: (ids: string[]) => void
}) {
  // The list goes on refreshing under the dialog: the selection does not.
  const [ids] = React.useState(() => findings.map(({ id }) => id))
  const { data, error, refetch } = useAnalysisPreview(ids)
  const ready = data && !data.blocker ? data.ready : []
  return (
    <>
      <DialogHeader>
        <DialogTitle>Analyse {count(ids.length, "finding")}</DialogTitle>
        <DialogDescription>
          The agent reads what the scans already kept. No scan starts, and nothing is sent to
          the applications.
        </DialogDescription>
      </DialogHeader>
      {error && !data ? (
        <AiLoadError error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <Preview preview={data} findings={findings} />
      ) : (
        <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-16" />
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={ready.length === 0 || starting} onClick={() => onStart(ready)}>
          {starting ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Sparkles data-icon="inline-start" />
          )}
          {starting ? "Starting" : `Analyse ${ready.length || ""}`.trim()}
        </Button>
      </DialogFooter>
    </>
  )
}

function Preview({
  preview: { blocker, ready, skipped },
  findings,
}: {
  preview: AnalysisPreview
  findings: FindingItem[]
}) {
  const find = (id: string) => findings.find((finding) => finding.id === id)
  const again = ready.filter((id) => find(id)?.analysisId).length
  return (
    <div className="flex max-h-[50dvh] flex-col gap-4 overflow-y-auto">
      {blocker ? <AnalysisBlocked blocker={blocker} /> : null}
      <div>
        <p className="font-medium">
          {ready.length > 0
            ? `${count(ready.length, "finding")} can be analysed`
            : "None of them can be analysed"}
        </p>
        {ready.length > 0 ? (
          <p className="text-muted-foreground">
            {again > 0
              ? `${again} of them again: the earlier analyses are kept. `
              : null}
            The limits and the budget of the AI policy apply. With a local model, count some
            minutes for each.
          </p>
        ) : null}
      </div>
      {REASON_VALUES.map((reason) => {
        const left = skipped.filter((one) => one.reason === reason)
        if (left.length === 0) return null
        const titles = new Map<string, number>()
        for (const { findingId } of left) {
          const title = find(findingId)?.title ?? "Unknown finding"
          titles.set(title, (titles.get(title) ?? 0) + 1)
        }
        return (
          <div key={reason}>
            <p className="font-medium">{count(left.length, "finding")} left out</p>
            <p className="text-muted-foreground">{REASONS[reason]}</p>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {[...titles].map(([title, times]) => (
                <li key={title} className="break-words">
                  {title}
                  {times > 1 ? ` (${times})` : null}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
