"use client"

import type { UseMutationResult } from "@tanstack/react-query"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Toggle } from "@/components/ui/toggle"
import type { ZapPoliciesSync, ZapRulesSync } from "@/lib/api/models"
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils"

/* What the catalogs of rules and policies share: both are read from ZAP. */

type Sync = ZapRulesSync | ZapPoliciesSync

/** Runs a synchronization and says what it changed. */
export function useCatalogSync({
  mutate,
  isPending,
}: UseMutationResult<Sync, Error, void>) {
  const sync = () =>
    mutate(undefined, {
      onSuccess: ({ status, message, added, modified, unavailable }) => {
        if (status === "FAILED") {
          toast.error("The catalog was not synchronized.", {
            description: message ?? undefined,
          })
          return
        }
        const changes = [
          [added, "added"],
          [modified, "changed"],
          [unavailable, "no longer available"],
        ] as const
        toast.success("Catalog synchronized.", {
          description:
            changes
              .filter(([count]) => count)
              .map(([count, what]) => `${count} ${what}`)
              .join(", ") || "Nothing changed.",
        })
      },
    })

  return { sync, isSyncing: isPending }
}

export const SyncButton = ({
  sync,
  isSyncing,
  variant,
}: ReturnType<typeof useCatalogSync> & { variant?: "outline" }) => (
  <Button
    size="sm"
    variant={variant}
    disabled={isSyncing}
    aria-busy={isSyncing}
    onClick={sync}
  >
    <RefreshCw className={cn("size-4", isSyncing && "animate-spin")} />
    {isSyncing ? "Synchronizing…" : "Synchronize"}
  </Button>
)

/** Of a tab: what it lists, and its actions on the right. */
export const SectionHeader = ({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: React.ReactNode
}) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
    {children ? (
      <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
    ) : null}
  </div>
)

/** Nothing unless the last synchronization failed. */
export const SyncFailure = ({
  sync,
  isEmpty,
}: {
  sync?: Sync
  isEmpty: boolean
}) =>
  sync?.status === "FAILED" ? (
    <Alert className="border-orange-500/40">
      <AlertTriangle />
      <AlertTitle>The last synchronization failed</AlertTitle>
      <AlertDescription>
        {sync.message ? `${sync.message} ` : null}
        {isEmpty ? null : "The catalog is as it was before."}
      </AlertDescription>
    </Alert>
  ) : null

/** Parts of a whole. Those with a value filter the list when pressed. */
export function Breakdown<Value extends string>({
  parts,
  selected,
  onSelect,
}: {
  parts: { value: Value | null; label: string; count: number; color: string }[]
  selected?: Value
  onSelect: (value: Value | undefined) => void
}) {
  const present = parts.filter(({ count }) => count > 0)
  return (
    <>
      <div
        aria-hidden="true"
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
      >
        {present.map(({ value, count, color }) => (
          <span
            key={value}
            style={{ flexGrow: count }}
            className={cn(
              "min-w-1 basis-0 transition-opacity",
              color,
              selected && selected !== value && "opacity-25"
            )}
          />
        ))}
      </div>
      <div className="-ml-2.5 flex flex-wrap items-center gap-1">
        {present.map(({ value, label, count, color }) => {
          const content = (
            <>
              <span
                aria-hidden="true"
                className={cn("size-2 rounded-full", color)}
              />
              {label}
              <span className="text-muted-foreground tabular-nums">{count}</span>
            </>
          )
          return value ? (
            <Toggle
              key={value}
              size="sm"
              className="gap-1.5"
              pressed={selected === value}
              onPressedChange={(on) => onSelect(on ? value : undefined)}
            >
              {content}
            </Toggle>
          ) : (
            <span
              key="none"
              className="inline-flex h-7 items-center gap-1.5 px-2.5 text-sm font-medium"
            >
              {content}
            </span>
          )
        })}
      </div>
    </>
  )
}

export const Fact = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 font-medium tabular-nums">{children ?? "—"}</dd>
  </div>
)

/** Which ZAP the catalog was read from, and when. */
export const SyncFacts = ({ sync }: { sync?: Sync }) => (
  <>
    <Fact label="ZAP version">{sync?.zapVersion}</Fact>
    <Fact label="Synchronized">
      {sync?.lastSuccessAt ? (
        <time
          dateTime={sync.lastSuccessAt}
          title={formatDateTime(sync.lastSuccessAt)}
        >
          {formatRelativeTime(sync.lastSuccessAt)}
        </time>
      ) : null}
    </Fact>
  </>
)
