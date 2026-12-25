"use client"

import type { UseMutationResult } from "@tanstack/react-query"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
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
  what,
}: ReturnType<typeof useCatalogSync> & {
  variant?: "outline"
  /** Where the page does not tell, such as "the rules". */
  what?: string
}) => (
  <Button
    type="button"
    size="sm"
    variant={variant}
    disabled={isSyncing}
    aria-busy={isSyncing}
    onClick={sync}
  >
    <RefreshCw className={cn("size-4", isSyncing && "animate-spin")} />
    {isSyncing ? "Synchronizing…" : ["Synchronize", what].filter(Boolean).join(" ")}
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
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="min-w-0 flex-1 basis-72">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
    {children ? (
      <div className="flex flex-wrap items-center gap-2">{children}</div>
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

/** How fresh the catalog is, next to the button that refreshes it. */
export const SyncedAt = ({ sync }: { sync?: Sync }) =>
  sync?.lastSuccessAt ? (
    <span className="text-xs text-muted-foreground">
      Read{" "}
      <time
        dateTime={sync.lastSuccessAt}
        title={formatDateTime(sync.lastSuccessAt)}
      >
        {formatRelativeTime(sync.lastSuccessAt)}
      </time>
      {sync.zapVersion ? ` from ZAP ${sync.zapVersion}` : null}
    </span>
  ) : null
