"use client"

import * as React from "react"
import { BadgeCheck, ChevronRight, Trash2 } from "lucide-react"

import { AuthScriptStatusBadge } from "@/components/shared/badges"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { LoadError } from "@/components/shared/load-error"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useApproveAuthScript,
  useAuthScript,
  useRemoveAuthScript,
} from "@/lib/api/auth-profiles"
import { isApiError } from "@/lib/api/errors"
import type { AuthProfile } from "@/lib/api/models"
import { keys } from "@/lib/api/query"
import { formatDateTime } from "@/lib/utils"
import { readScript } from "@/lib/zest"
import { useQueryClient } from "@tanstack/react-query"

/** A person reads what the AI wrote before ZAP runs it again. */
export function ScriptReview({
  profile,
  script,
  canEdit,
}: {
  profile: AuthProfile
  script: NonNullable<AuthProfile["script"]>
  canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const { data, error, refetch } = useAuthScript(profile, script.hash)
  const approve = useApproveAuthScript()
  const remove = useRemoveAuthScript()
  const [dialog, confirm] = useConfirm()
  const pending = script.status === "PENDING_APPROVAL"
  const steps = React.useMemo(() => data && readScript(data.content), [data])

  const approveIt = () => {
    if (!data) return
    approve.mutate(
      { path: profile, hash: data.hash },
      {
        onError: (failure) => {
          // Another script took its place while this one was read.
          if (isApiError(failure) && failure.status === 409) {
            void queryClient.invalidateQueries({ queryKey: keys.authProfiles })
          }
        },
      },
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Script written by the AI</CardTitle>
        <CardDescription>
          {pending
            ? "Read what it does. Until you approve it, each test asks the model for a new one."
            : "ZAP replays it as it is, without calling the model."}
        </CardDescription>
        <CardAction>
          <AuthScriptStatusBadge value={script.status} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <Skeleton className="h-40 rounded-2xl" aria-busy="true" />
        ) : (
          <>
            {steps ? (
              <ol className="space-y-2 text-sm">
                {steps.map(({ text, detail }, index) => (
                  <li key={index} className="flex gap-3">
                    <span className="w-5 shrink-0 text-right text-xs leading-5 text-muted-foreground tabular-nums">
                      {index + 1}
                    </span>
                    <span className="min-w-0">
                      {text}{" "}
                      {detail ? (
                        <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs break-all">
                          {detail}
                        </code>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
            <Collapsible defaultOpen={!steps}>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="group -ml-2">
                  <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />
                  Source
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <pre
                  tabIndex={0}
                  aria-label="Source of the script"
                  className="max-h-80 overflow-auto rounded-2xl border bg-muted/40 p-3 font-mono text-xs"
                >
                  {data.content}
                </pre>
              </CollapsibleContent>
            </Collapsible>
            <p className="text-xs text-muted-foreground">
              Written {formatDateTime(script.generatedAt)}
              {script.approvedAt
                ? `, approved ${formatDateTime(script.approvedAt)}`
                : null}
              . Fingerprint{" "}
              <span className="font-mono break-all">{script.hash.slice(0, 16)}</span>
              : a script that changes is never run.
            </p>
          </>
        )}
      </CardContent>
      {canEdit ? (
        <CardFooter className="gap-2">
          {pending ? (
            <Button
              size="sm"
              disabled={!data || approve.isPending}
              onClick={approveIt}
            >
              <BadgeCheck className="size-4" /> Approve this script
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            disabled={remove.isPending}
            onClick={() =>
              confirm({
                icon: Trash2,
                title: "Remove this script?",
                description:
                  "The next test asks the model of ZAP to write another one.",
                confirmLabel: "Remove",
                onConfirm: () => remove.mutate(profile),
              })
            }
          >
            <Trash2 className="size-4" /> Remove
          </Button>
        </CardFooter>
      ) : null}
      {dialog}
    </Card>
  )
}
