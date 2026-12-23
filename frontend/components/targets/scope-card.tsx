"use client"

import * as React from "react"
import { RotateCcw } from "lucide-react"

import { FormAlert, SubmitButton } from "@/components/forms/fields"
import { ScopeProbe } from "@/components/targets/scope-probe"
import { ScopeRules } from "@/components/targets/scope-rules"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { errorMessage } from "@/lib/api/errors"
import type { Target, TargetScope } from "@/lib/api/models"
import { useUpdateTarget } from "@/lib/api/targets"
import {
  judge,
  readAddress,
  SCOPE_LISTS,
  scopeProblem,
  scopeProblemText,
} from "@/lib/target-scope"

/** How many rules `to` has that `from` has not. */
const countNew = (from: TargetScope, to: TargetScope) =>
  SCOPE_LISTS.flatMap((list) =>
    to[list].filter((value) => !from[list].includes(value)),
  ).length

/**
 * The scope of a target, changed in place. The changes are saved together: each
 * save is a new revision, which has to be approved.
 */
export function ScopeCard({
  target,
  canEdit,
}: {
  target: Target
  canEdit: boolean
}) {
  const update = useUpdateTarget()
  const [draft, setDraft] = React.useState<{
    revision: number
    scope: TargetScope
  }>()
  const [tried, setTried] = React.useState("")
  const [typed, setTyped] = React.useState("")
  /** A refused rule was left in the field: saving without it could open too much. */
  const [unfinished, setUnfinished] = React.useState(false)

  const scope = draft?.scope ?? target.scope
  const address = readAddress(target.baseUrl)
  const baseOrigin = address?.origin ?? target.baseUrl
  const verdict = tried.trim() ? judge(scope, baseOrigin, tried) : undefined

  const added = countNew(target.scope, scope)
  const removed = countNew(scope, target.scope)
  const changed = added + removed > 0
  // Saving would undo what someone else saved in the meantime.
  const outdated =
    !!draft && draft.revision !== target.scopeRevision && !update.isPending
  const problem = address ? scopeProblem(scope, address.path) : undefined

  const discard = () => {
    setUnfinished(false)
    setDraft(undefined)
    update.reset()
  }
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setUnfinished(!!typed.trim())
    if (typed.trim()) return
    try {
      await update.mutateAsync({
        projectId: target.projectId,
        id: target.id,
        body: { scope },
      })
      setDraft(undefined)
    } catch {
      // Shown under the rules.
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Scope
          <Badge variant="secondary">Revision {target.scopeRevision}</Badge>
        </CardTitle>
        <CardDescription>
          Tests stay inside these rules. An exclusion wins over what is included.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ScopeRules
          scope={scope}
          saved={target.scope}
          baseOrigin={baseOrigin}
          verdict={verdict}
          onTyping={setTyped}
          onChange={
            canEdit
              ? (next) =>
                  setDraft({
                    revision: draft?.revision ?? target.scopeRevision,
                    scope: next,
                  })
              : undefined
          }
        />
        <ScopeProbe value={tried} onChange={setTried} verdict={verdict} />
      </CardContent>
      {changed ? (
        <CardFooter className="sticky bottom-0 z-10 border-t bg-card">
          <form
            onSubmit={(event) => void save(event)}
            className="flex w-full flex-col gap-3"
          >
            <FormAlert key={update.failureCount}>
              {outdated
                ? "Someone else changed this scope. Discard your changes to see the new one."
                : problem
                  ? scopeProblemText(problem, address?.path ?? "/")
                  : unfinished && typed.trim()
                  ? `Correct or clear “${typed.trim()}” in the rules first.`
                  : update.error
                    ? errorMessage(update.error)
                    : null}
            </FormAlert>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <p className="mr-auto text-sm" role="status">
                <span className="font-medium">
                  {[added && `${added} added`, removed && `${removed} removed`]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {target.scopeStatus === "APPROVED"
                    ? "Saving withdraws the approval and asks for a new one."
                    : "Not saved yet."}
                </span>
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={update.isPending}
                onClick={discard}
              >
                <RotateCcw className="size-4" /> Discard
              </Button>
              <SubmitButton
                pending={update.isPending}
                disabled={!!problem || outdated}
              >
                Save scope
              </SubmitButton>
            </div>
          </form>
        </CardFooter>
      ) : null}
    </Card>
  )
}
