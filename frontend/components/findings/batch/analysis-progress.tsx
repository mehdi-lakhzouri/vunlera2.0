"use client"

import { CircleCheck, CirclePause, X } from "lucide-react"
import { toast } from "sonner"

import type { Analysed } from "@/components/findings/batch/use-analysed"
import { count, VERDICT_VALUES } from "@/components/findings/finding-meta"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { useStopAnalyses } from "@/lib/api/analyses"
import type { FindingItem } from "@/lib/api/models"
import { humanize } from "@/lib/utils"

/** How far the analyses launched together are. Nothing without any. */
export function AnalysisProgress({
  analysed: { findings, running, forget, close },
  onShowWaiting,
}: {
  analysed: Analysed
  /** Narrows the list to those that ask a person. */
  onShowWaiting: () => void
}) {
  const stop = useStopAnalyses()
  const [dialog, confirm] = useConfirm()
  const total = findings.length
  if (total === 0) return null
  const done = total - running.length
  const moving = running.length > 0
  const waiting = findings.filter(
    ({ analysisState }) => analysisState === "WAITING_FOR_REVIEW",
  ).length

  return (
    <Card className={moving ? "border border-primary/30 ring-0" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {moving ? (
            <Spinner className="text-primary" />
          ) : (
            <CircleCheck aria-hidden className="size-4 text-muted-foreground" />
          )}
          <span aria-live="polite">
            {moving
              ? `${done} of ${count(total, "analysis", "analyses")} done`
              : `${count(total, "analysis", "analyses")} done`}
          </span>
        </CardTitle>
        <CardDescription>
          {moving
            ? "They go one after the other, behind the scans. You can leave this page."
            : "These are proposals of the AI. A person still has to decide."}
        </CardDescription>
        <CardAction>
          {moving ? (
            <Button
              variant="outline"
              size="sm"
              disabled={stop.isPending}
              onClick={() =>
                confirm({
                  icon: CirclePause,
                  title: `Stop ${count(running.length, "analysis", "analyses")}?`,
                  description:
                    "Those that are done keep their proposal. You can analyse the others again later.",
                  confirmLabel: "Stop the analyses",
                  onConfirm: () =>
                    stop.mutate(
                      running.map(({ id }) => id),
                      {
                        onSuccess: ({ stopped }) => {
                          forget(stopped)
                          toast.success(
                            `${count(stopped.length, "analysis", "analyses")} stopped.`,
                          )
                        },
                      },
                    ),
                })
              }
            >
              {stop.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <CirclePause data-icon="inline-start" />
              )}
              Stop
            </Button>
          ) : (
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={close}>
              <X />
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {moving ? (
          <Progress aria-label="Analyses done" value={(done / total) * 100} />
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{resultsOf(findings)}</p>
          {waiting > 0 ? (
            <Button variant="outline" size="sm" onClick={onShowWaiting}>
              Show those that wait for a person
            </Button>
          ) : null}
        </div>
      </CardContent>
      {dialog}
    </Card>
  )
}

/** "Proposed: 2 true positive, 1 inconclusive. 1 failed." */
function resultsOf(findings: FindingItem[]): string {
  const ended = findings.filter(({ analysisState }) => analysisState !== "IN_PROGRESS")
  const failed = ended.filter(({ analysisState }) => analysisState === "FAILED").length
  const verdicts = VERDICT_VALUES.flatMap((verdict) => {
    const found = ended.filter(({ aiVerdict }) => aiVerdict === verdict).length
    return found > 0 ? [`${found} ${humanize(verdict).toLowerCase()}`] : []
  })
  const parts = [
    verdicts.length > 0 && `Proposed: ${verdicts.join(", ")}.`,
    failed > 0 && `${failed} failed: open one to see why.`,
  ].filter(Boolean)
  return parts.join(" ") || "No result yet."
}
