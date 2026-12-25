"use client"

import Link from "next/link"
import { ArrowRight, Radio } from "lucide-react"

import { formatDuration, scanHref, STEPS } from "@/components/scans/scan-meta"
import { StepBar } from "@/components/scans/scan-track"
import { ScanStatusBadge } from "@/components/shared/badges"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import type { ScanSearchItem } from "@/lib/api/models"

/** What ZAP does right now. It runs one scan at a time. */
export function LiveScan({ scan }: { scan: ScanSearchItem }) {
  const { step, progress, durationSeconds, status } = scan
  return (
    <Card className="border border-primary/30 bg-primary/5 ring-0 animate-in fade-in-0 slide-in-from-top-2 duration-300 motion-reduce:animate-none">
      <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Radio className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">{scan.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {scan.projectName} / {scan.targetName}
            </p>
          </div>
        </div>
        <div className="flex flex-1 basis-64 flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium">
              {step ? STEPS[step].doing : "Waiting for its turn"}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {progress === null ? null : `${progress}% of this step`}
            </span>
          </div>
          <StepBar value={progress} label={step ? STEPS[step].label : "Waiting"} />
        </div>
        <div className="flex items-center gap-3">
          {durationSeconds === null ? null : (
            <span className="text-sm text-muted-foreground tabular-nums">
              {formatDuration(durationSeconds)}
            </span>
          )}
          <ScanStatusBadge value={status} />
          <Button size="sm" asChild>
            <Link href={scanHref(scan)}>
              Watch <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
