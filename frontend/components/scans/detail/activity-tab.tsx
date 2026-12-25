"use client"

import {
  Archive,
  BadgeCheck,
  CircleCheck,
  CirclePause,
  CircleX,
  FileInput,
  FilePlus2,
  Flag,
  Hourglass,
  Play,
  Radio,
  type LucideIcon,
} from "lucide-react"

import { usePeople } from "@/components/scans/detail/use-people"
import { ERRORS, formatDuration, isPartial, STEPS } from "@/components/scans/scan-meta"
import { Panel } from "@/components/shared/panel"
import type { Project, Scan } from "@/lib/api/models"
import { isActive } from "@/lib/api/scans"
import { formatDateTime } from "@/lib/utils"

interface Moment {
  at: string | null
  icon: LucideIcon
  title: string
  text?: string
}

/** The dates that Vunlera keeps. It has no log of each request, and says so. */
export function ActivityTab({ scan, project }: { scan: Scan; project: Project }) {
  const nameOf = usePeople(project)
  const created: Moment = {
    at: scan.createdAt,
    icon: FilePlus2,
    title: "Created",
    text: `By ${nameOf(scan.createdBy)}`,
  }
  // It ran somewhere else: Vunlera only knows when its report came.
  const imported: Moment = { ...created, icon: FileInput, title: "Report imported" }
  const ran: Moment[] = [
    created,
    {
      at: scan.validatedAt,
      icon: BadgeCheck,
      title: "Validated",
      text: `By ${nameOf(scan.validatedBy)}. Its configuration no longer changes.`,
    },
    {
      at: scan.queuedAt,
      icon: Hourglass,
      title: "Asked to start",
      text: `By ${nameOf(scan.startedBy)}`,
    },
    { at: scan.startedAt, icon: Play, title: "ZAP took it" },
    {
      at: scan.cancelRequestedAt,
      icon: CirclePause,
      title: "Asked to stop",
    },
    { at: scan.finishedAt, ...ending(scan) },
  ]
  const known = [
    ...(scan.importedAt ? [imported] : ran),
    { at: scan.archivedAt, icon: Archive, title: "Archived" },
  ]
    .filter((moment): moment is Moment & { at: string } => !!moment.at)
    // A scan can be stopped before it begins, and archived at any time.
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

  return (
    <Panel
      title="Activity"
      description="The moments of this scan. Vunlera keeps no log of each request that ZAP sends."
      className="max-w-3xl"
    >
      <ol className="flex flex-col">
        {known.map(({ at, icon, title, text }, index) => (
          <Entry
            key={title}
            icon={icon}
            title={title}
            text={text}
            when={formatDateTime(at)}
            isLast={index === known.length - 1 && !isActive(scan)}
          />
        ))}
        {isActive(scan) ? (
          <Entry
            icon={Radio}
            title={scan.step ? STEPS[scan.step].doing : "Waiting for its turn"}
            text={scan.progress === null ? undefined : `${scan.progress}% of this step`}
            when="Now"
            isLast
          />
        ) : null}
      </ol>
    </Panel>
  )
}

function ending(scan: Scan): Omit<Moment, "at"> {
  const after =
    scan.durationSeconds === null
      ? ""
      : `After ${formatDuration(scan.durationSeconds)}. `
  if (scan.error) {
    return {
      icon: CircleX,
      title: scan.status === "TIMEOUT" ? "Ended out of time" : "Failed",
      text: `${after}${ERRORS[scan.error].title}.`,
    }
  }
  if (scan.status === "CANCELLED") {
    return { icon: Flag, title: "Stopped", text: after }
  }
  return {
    icon: CircleCheck,
    title: isPartial(scan) ? "Ended, with something left out" : "Completed",
    text: after,
  }
}

function Entry({
  icon: Icon,
  title,
  text,
  when,
  isLast,
}: {
  icon: LucideIcon
  title: string
  text?: string
  when: string
  isLast: boolean
}) {
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {isLast ? null : (
        <span
          aria-hidden="true"
          className="absolute top-8 bottom-0 left-3.5 w-px bg-border"
        />
      )}
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-3.5">
        <Icon aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground tabular-nums">{when}</p>
        </div>
        {text ? <p className="mt-0.5 text-xs text-muted-foreground">{text}</p> : null}
      </div>
    </li>
  )
}
