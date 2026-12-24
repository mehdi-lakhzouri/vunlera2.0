"use client"

import * as React from "react"
import { KeyRound, MoreHorizontal, Play } from "lucide-react"

import {
  describeTest,
  MethodIcon,
  METHODS,
  STATUSES,
} from "@/components/auth-profiles/auth-meta"
import { ScriptReview } from "@/components/auth-profiles/script-review"
import { TestProgress, TestResult } from "@/components/auth-profiles/test-result"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { AuthProfileStatusBadge } from "@/components/shared/badges"
import { DetailField, DetailSection, DetailSheet } from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { isActive, useAuthProfile, useAuthTests } from "@/lib/api/auth-profiles"
import type { AuthProfile } from "@/lib/api/models"
import { cn, formatDateTime } from "@/lib/utils"

/** One profile: whether it works, why, and how it is set. */
export function ProfileSheet({
  profile: row,
  open,
  onOpenChange,
  onCloseAutoFocus,
  canEdit,
  reasonAgainst,
  onTest,
  onCredentials,
  actionsFor,
}: {
  profile: AuthProfile
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
  canEdit: boolean
  reasonAgainst: (profile: AuthProfile) => string | undefined
  onTest: (profile: AuthProfile) => void
  onCredentials: (profile: AuthProfile) => void
  actionsFor: (profile: AuthProfile) => Action[]
}) {
  // The row was already loaded: a refresh that fails does not empty the panel.
  const profile = useAuthProfile(row, open).data ?? row
  const { lastTest, script, status } = profile
  const testing = isActive(lastTest)
  const reason = reasonAgainst(profile)
  const { icon: StatusIcon, color, text } = STATUSES[status]
  // Otherwise the result of the last test says the same, with more details.
  const saysMore =
    !testing && !(lastTest && describeTest(lastTest).tone === status)

  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      media={
        <MethodIcon
          method={profile.method}
          className="size-14 rounded-2xl ring-1 ring-border [&_svg]:size-6"
        />
      }
      title={profile.name}
      description={`${METHODS[profile.method].label} sign-in as ${profile.testIdentity}`}
      badges={
        <>
          <AuthProfileStatusBadge value={status} />
          <Badge variant="secondary">{profile.role}</Badge>
        </>
      }
      footer={
        canEdit ? (
          <>
            {!profile.hasCredentials && !profile.archivedAt ? (
              <Button size="sm" onClick={() => onCredentials(profile)}>
                <KeyRound className="size-4" /> Add credentials
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={testing || !!reason}
                aria-describedby={reason ? "auth-test-reason" : undefined}
                onClick={() => onTest(profile)}
              >
                <Play className="size-4" />
                {testing ? "Testing…" : "Test sign-in"}
              </Button>
            )}
            <ActionsMenu
              label={`Actions for ${profile.name}`}
              actions={actionsFor(profile)}
            >
              <Button variant="outline" size="sm">
                <MoreHorizontal className="size-4" /> Manage
              </Button>
            </ActionsMenu>
            {reason && !testing ? (
              <p
                id="auth-test-reason"
                className="w-full text-xs text-muted-foreground"
              >
                {reason}
              </p>
            ) : null}
          </>
        ) : undefined
      }
    >
      <Tabs defaultValue="overview" className="gap-4">
        <TabsList className="w-full">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="tests">Tests</TabsTrigger>
          {profile.method === "AI_ASSISTED" ? (
            <TabsTrigger value="script">
              Script
              {script?.status === "PENDING_APPROVAL" ? (
                <>
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-yellow-500"
                  />
                  <span className="sr-only">, to approve</span>
                </>
              ) : null}
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{testing ? "Test in progress" : "Does it work?"}</CardTitle>
              {saysMore ? (
                <CardDescription className="flex items-start gap-2">
                  <StatusIcon
                    className={cn("mt-0.5 size-4 shrink-0", color)}
                    aria-hidden="true"
                  />
                  {text}
                </CardDescription>
              ) : null}
            </CardHeader>
            {testing && lastTest ? (
              <CardContent>
                <TestProgress
                  profile={profile}
                  test={lastTest}
                  canCancel={canEdit}
                />
              </CardContent>
            ) : lastTest ? (
              <CardContent className="border-t pt-4">
                <p className="mb-3 text-xs text-muted-foreground">
                  Last test, {formatDateTime(lastTest.createdAt)}
                </p>
                <TestResult test={lastTest} />
              </CardContent>
            ) : null}
          </Card>
          <Settings profile={profile} />
        </TabsContent>

        <TabsContent value="tests">
          <History profile={profile} />
        </TabsContent>

        <TabsContent value="script">
          {script ? (
            <ScriptReview
              key={script.hash}
              profile={profile}
              script={script}
              canEdit={canEdit && !profile.archivedAt}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>No script yet</CardTitle>
                <CardDescription>
                  The first test that signs in keeps the script that the model
                  wrote. It waits here for your approval.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </DetailSheet>
  )
}

function Settings({ profile }: { profile: AuthProfile }) {
  const { configuration, verification } = profile
  return (
    <>
      <DetailSection title="Sign-in">
        <DetailField label="Credentials">
          {profile.hasCredentials ? "Saved, encrypted" : "None yet"}
        </DetailField>
        <DetailField label="Credentials changed">
          {profile.credentialsUpdatedAt
            ? formatDateTime(profile.credentialsUpdatedAt)
            : null}
        </DetailField>
        {"loginUrl" in configuration ? (
          <DetailField label="Login address" mono wide>
            {configuration.loginUrl}
          </DetailField>
        ) : null}
        {"waitSeconds" in configuration ? (
          <DetailField label="Waits for the page">
            {`${configuration.waitSeconds} s`}
          </DetailField>
        ) : null}
        {"hint" in configuration && configuration.hint ? (
          <DetailField label="Hint for the model" wide>
            {configuration.hint}
          </DetailField>
        ) : null}
        {"realm" in configuration ? (
          <DetailField label="Realm">{configuration.realm || "Any"}</DetailField>
        ) : null}
        {"requestBody" in configuration ? (
          <DetailField label="Sends" mono wide>
            {configuration.requestBody}
          </DetailField>
        ) : null}
        {configuration.method === "JSON" ? (
          <DetailField label="Session" wide>
            {configuration.tokenPath
              ? `Token in ${configuration.tokenPath}, sent as ${configuration.tokenHeader}: ${configuration.tokenPrefix}…`
              : "In a cookie"}
          </DetailField>
        ) : null}
      </DetailSection>

      <DetailSection title="Proof">
        <DetailField label="Page that needs an account" mono wide>
          {verification.proofUrl}
        </DetailField>
        <DetailField label="Seen when signed in">
          {verification.loggedInText}
        </DetailField>
        <DetailField label="Seen when signed out">
          {verification.loggedOutText}
        </DetailField>
        <DetailField label="Names the account">
          {verification.identityText}
        </DetailField>
        <DetailField label="Last verified">
          {profile.verifiedAt ? formatDateTime(profile.verifiedAt) : "Never"}
        </DetailField>
        <DetailField label="Logout address" mono wide>
          {verification.logoutUrl}
        </DetailField>
      </DetailSection>

      <DetailSection title="Record">
        <DetailField label="Revision">{profile.revision}</DetailField>
        <DetailField label="Last change">
          {formatDateTime(profile.updatedAt)}
        </DetailField>
      </DetailSection>
    </>
  )
}

const PAGE = 10
/** The most that the API gives at once. */
const MAX = 100

function History({ profile }: { profile: AuthProfile }) {
  const [limit, setLimit] = React.useState(PAGE)
  const { data, error, refetch, isPlaceholderData } = useAuthTests(
    profile,
    profile.lastTest,
    limit,
  )
  if (error && !data) {
    return <LoadError error={error} onRetry={() => void refetch()} />
  }
  if (!data) return <Skeleton className="h-48 rounded-3xl" aria-busy="true" />

  const tests = data.data
  const total = data.meta.pagination?.total ?? tests.length
  if (total === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No test yet</CardTitle>
          <CardDescription>
            Each test stays here with what it saw, never the page itself.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }
  return (
    <div className="space-y-3">
      <Accordion type="single" collapsible>
        {tests.map((test) => {
          const active = isActive(test)
          const outcome = active ? null : describeTest(test)
          const { icon: Icon, color } = STATUSES[outcome?.tone ?? "TESTING"]
          return (
            <AccordionItem key={test.id} value={test.id}>
              <AccordionTrigger disabled={active}>
                <span className="flex min-w-0 items-start gap-2.5">
                  <Icon
                    className={cn("mt-0.5 size-4 shrink-0", color)}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    {outcome?.title ?? "In progress"}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {formatDateTime(test.createdAt)}, revision{" "}
                      {test.profileRevision}
                      {test.profileRevision === profile.revision
                        ? null
                        : ", before the last change"}
                    </span>
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <TestResult test={test} titled={false} />
              </AccordionContent>
            </AccordionItem>
          )
        })}
      </Accordion>
      {tests.length < total && limit < MAX ? (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          disabled={isPlaceholderData}
          onClick={() => setLimit(limit === PAGE ? 50 : MAX)}
        >
          Show more
        </Button>
      ) : null}
    </div>
  )
}
