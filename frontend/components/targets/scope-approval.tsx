"use client"

import * as React from "react"
import {
  BadgeCheck,
  CalendarRange,
  FileCheck,
  Hourglass,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react"

import { FormAlert, SubmitButton } from "@/components/forms/fields"
import { EditProjectDialog } from "@/components/projects/project-forms"
import { EnvironmentBadge } from "@/components/shared/badges"
import { FormDialog } from "@/components/shared/form-dialog"
import { ScopeMap } from "@/components/targets/scope-map"
import { useTargetRights } from "@/components/targets/use-target-actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { errorMessage, isApiError } from "@/lib/api/errors"
import type { Project, Target } from "@/lib/api/models"
import { keys } from "@/lib/api/query"
import { useApproveScope } from "@/lib/api/targets"
import { useSession } from "@/lib/auth/session"
import { readAddress } from "@/lib/target-scope"
import { cn, formatDate, formatDateTime } from "@/lib/utils"
import { useQueryClient } from "@tanstack/react-query"

interface Requirement {
  icon: LucideIcon
  label: string
  value: string
  met: boolean
}

/** What the project has to say before anyone may approve a scope. */
function requirementsOf(project: Project): Requirement[] {
  const {
    authorizationReference: reference,
    engagementStartsAt: start,
    engagementEndsAt: end,
    engagementStatus,
  } = project
  const over = engagementStatus === "CLOSED"
  return [
    {
      icon: FileCheck,
      label: "Authorization",
      value: reference ?? "No contract, order or letter on the project",
      met: !!reference,
    },
    {
      icon: CalendarRange,
      label: "Testing period",
      value:
        start && end
          ? `${formatDate(start)} – ${formatDate(end)}${over ? ", over" : ""}`
          : "No dates on the project",
      met: !!start && !!end && !over,
    },
  ]
}

/** Whether the scope on screen is approved, and what is left before it is. */
export function ScopeApproval({
  project,
  target,
}: {
  project: Project
  target: Target
}) {
  const { canApprove } = useTargetRights(project)
  const canEditProject = useSession().can("project:manage")
  const [dialog, setDialog] = React.useState<"approve" | "project">()
  const close = () => setDialog(undefined)

  if (target.scopeStatus === "APPROVED") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-green-600 dark:text-green-500" />
            Scope approved
          </CardTitle>
          <CardDescription>
            {target.scopeApprovedBy
              ? `By ${target.scopeApprovedBy.name}`
              : "By a deleted account"}
            {target.scopeApprovedAt
              ? `, ${formatDateTime(target.scopeApprovedAt)}`
              : null}
            . Changing the address, the environment or the scope asks for a new
            approval.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const requirements = requirementsOf(project)
  const ready = requirements.every(({ met }) => met)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Hourglass className="size-4 text-yellow-600 dark:text-yellow-500" />
          Scope waiting for approval
        </CardTitle>
        <CardDescription>
          {canApprove
            ? "Read the scope, then approve it. No test runs before."
            : "The project's owner or an administrator approves it. No test runs before."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ItemGroup className="gap-2">
          {requirements.map(({ icon: Icon, label, value, met }) => (
            <Item
              key={label}
              size="xs"
              variant={met ? "muted" : "outline"}
              role="listitem"
              className={cn(!met && "border-dashed border-yellow-600/50")}
            >
              <ItemMedia variant="icon">
                <Icon className="text-muted-foreground" />
              </ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle>{label}</ItemTitle>
                <ItemDescription className="text-xs wrap-anywhere">
                  {value}
                </ItemDescription>
              </ItemContent>
              <Badge variant={met ? "secondary" : "outline"}>
                {met ? "Ready" : "Missing"}
              </Badge>
            </Item>
          ))}
        </ItemGroup>
        {ready ? (
          canApprove ? (
            <Button className="w-full" onClick={() => setDialog("approve")}>
              <BadgeCheck className="size-4" /> Review and approve
            </Button>
          ) : null
        ) : canEditProject ? (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => setDialog("project")}
          >
            <Pencil className="size-4" /> Complete the project
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            Ask an administrator to complete the project.
          </p>
        )}
      </CardContent>
      {dialog === "approve" ? (
        <ApproveDialog project={project} target={target} onClose={close} />
      ) : null}
      {dialog === "project" ? (
        <EditProjectDialog id={project.id} onClose={close} />
      ) : null}
    </Card>
  )
}

/** Approves the revision that is on screen, and only that one. */
function ApproveDialog({
  project,
  target,
  onClose,
}: {
  project: Project
  target: Target
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const approve = useApproveScope()
  const { projectId, id, scopeRevision, environment, baseUrl, scope } = target

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      await approve.mutateAsync({ projectId, id, scopeRevision })
      onClose()
    } catch (error) {
      // Someone changed the target or the project: show what it is now.
      if (isApiError(error) && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: keys.targets })
        void queryClient.invalidateQueries({ queryKey: keys.projects })
      }
    }
  }

  return (
    <FormDialog
      title={`Approve the scope of ${target.name}`}
      description={`Covered by ${project.authorizationReference ?? "the project's authorization"}. The whole team is told, and the audit log keeps your name.`}
      className="sm:max-w-xl"
      onSubmit={(event) => void submit(event)}
      onCancel={onClose}
      submit={
        <SubmitButton pending={approve.isPending}>Approve scope</SubmitButton>
      }
    >
      <FormAlert key={approve.failureCount}>
        {isApiError(approve.error, "TARGET_SCOPE_CHANGED")
          ? "The scope changed while you were reading it. This is the new one: review it again."
          : approve.error
            ? errorMessage(approve.error)
            : null}
      </FormAlert>
      <div className="flex flex-wrap items-center gap-2">
        <EnvironmentBadge value={environment} />
        <Badge variant="secondary">Revision {scopeRevision}</Badge>
      </div>
      {environment === "PRODUCTION" ? (
        <Alert className="border-red-500/40 bg-red-500/10">
          <ShieldAlert />
          <AlertTitle>This is a production environment</AlertTitle>
          <AlertDescription>
            Tests can slow it down or change its data. Check what is left out.
          </AlertDescription>
        </Alert>
      ) : null}
      <ScopeMap scope={scope} baseOrigin={readAddress(baseUrl)?.origin ?? baseUrl} />
    </FormDialog>
  )
}
