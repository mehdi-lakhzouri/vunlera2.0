import {
  Check,
  CircleCheck,
  Loader2,
  TriangleAlert,
  X,
} from "lucide-react"

import {
  describeTest,
  STATUSES,
  STEPS,
} from "@/components/auth-profiles/auth-meta"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useCancelAuthTest } from "@/lib/api/auth-profiles"
import type {
  AuthProfile,
  AuthTest,
  AuthTestStep,
} from "@/lib/api/models"
import { cn } from "@/lib/utils"

const STEP_VALUES = Object.keys(STEPS) as AuthTestStep[]

/** A test that is waiting or running, step by step. */
export function TestProgress({
  profile,
  test,
  canCancel,
}: {
  profile: AuthProfile
  test: AuthTest
  canCancel: boolean
}) {
  const cancel = useCancelAuthTest()
  const stopping = !!test.cancelRequestedAt || cancel.isPending
  const current = test.step ? STEP_VALUES.indexOf(test.step) : -1
  const now = stopping
    ? "Stopping after this step…"
    : test.step
      ? `${STEPS[test.step]}…`
      : "Waiting for a worker…"

  return (
    <div className="space-y-4">
      <p role="status" className="text-sm font-medium">
        {now}
      </p>
      <ol className="space-y-2.5" aria-label="Steps of the test">
        {STEP_VALUES.map((step, index) => {
          const done = index < current
          const active = index === current
          return (
            <li
              key={step}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex items-center gap-2.5 text-sm",
                !done && !active && "text-muted-foreground",
              )}
            >
              <span className="flex size-5 shrink-0 items-center justify-center [&_svg]:size-4">
                {done ? (
                  <CircleCheck className="text-green-600 dark:text-green-400" />
                ) : active ? (
                  <Loader2 className="animate-spin text-primary motion-reduce:animate-none" />
                ) : (
                  <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                )}
              </span>
              {STEPS[step]}
              {done ? <span className="sr-only">, done</span> : null}
            </li>
          )
        })}
      </ol>
      {canCancel ? (
        <Button
          variant="outline"
          size="sm"
          disabled={stopping}
          onClick={() => cancel.mutate({ ...profile, testId: test.id })}
        >
          <X className="size-4" /> {stopping ? "Cancelling…" : "Cancel the test"}
        </Button>
      ) : null}
    </div>
  )
}

/** What a finished test found, and what to do next. */
export function TestResult({
  test,
  titled = true,
}: {
  test: AuthTest
  /** False where the title is already above. */
  titled?: boolean
}) {
  const { tone, title, advice } = describeTest(test)
  const { icon: Icon, color } = STATUSES[tone]
  if (!titled) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">{advice}</p>
        <Evidence test={test} />
      </div>
    )
  }
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5">
        <Icon className={cn("mt-0.5 size-4 shrink-0", color)} aria-hidden="true" />
        <div className="min-w-0 text-sm">
          <p className="font-medium">{title}</p>
          <p className="text-muted-foreground">{advice}</p>
        </div>
      </div>
      <Evidence test={test} />
    </div>
  )
}

/** Booleans and status codes: the pages themselves are never kept. */
function Evidence({ test: { observations, status } }: { test: AuthTest }) {
  if (!observations) return null
  const { anonymous, authenticated, outOfScopeOrigins, sessionClosed } =
    observations
  const pages = [anonymous, authenticated]
  const texts = (
    [
      ["loggedInText", "Text of a signed-in page"],
      ["loggedOutText", "Text of a signed-out page"],
      ["identityText", "Name of the account"],
    ] as const
  ).filter(([name]) =>
    // Null: the profile does not look for this text.
    pages.some((page) => typeof page?.[name] === "boolean"),
  )
  const warnings = [
    outOfScopeOrigins.length > 0 &&
      `Reached outside the scope: ${outOfScopeOrigins.join(", ")}.`,
    sessionClosed === false &&
      "The logout address did not close the session of the application.",
    sessionClosed === null &&
      authenticated?.loggedInText &&
      "No logout address: the application may keep the session until it expires.",
    !observations.zapCleaned &&
      "ZAP could not be cleaned completely. The next test does it first.",
  ].filter((warning) => typeof warning === "string")

  return (
    <>
      {anonymous || authenticated ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>On the proof page</TableHead>
              <TableHead>Before sign-in</TableHead>
              <TableHead>After</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="whitespace-normal">
                HTTP status, not a proof
              </TableCell>
              {pages.map((page, index) => (
                <TableCell key={index} className="font-mono text-xs">
                  {page?.status ?? "—"}
                </TableCell>
              ))}
            </TableRow>
            {texts.map(([name, label]) => (
              <TableRow key={name}>
                <TableCell className="whitespace-normal">{label}</TableCell>
                {pages.map((page, index) => (
                  <TableCell key={index}>
                    <Seen value={page?.[name]} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      {warnings.length > 0 ? (
        <ul className="space-y-1.5 text-xs">
          {warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-2">
              <TriangleAlert
                className="mt-0.5 size-3.5 shrink-0 text-orange-600 dark:text-orange-400"
                aria-hidden="true"
              />
              <span className="wrap-anywhere">{warning}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {observations.usedAi && status !== "CANCELLED" ? (
        <p className="text-xs text-muted-foreground">
          This test called the model of ZAP, outside the budgets of Vunlera.
        </p>
      ) : null}
    </>
  )
}

function Seen({ value }: { value: boolean | null | undefined }) {
  if (typeof value !== "boolean") return "—"
  const Icon = value ? Check : X
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
      {value ? "Seen" : "Not seen"}
    </span>
  )
}
