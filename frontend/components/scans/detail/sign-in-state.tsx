import { ShieldCheck, ShieldX } from "lucide-react"

import { REASONS } from "@/components/auth-profiles/auth-meta"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import type { ScanSummary } from "@/lib/api/models"
import { cn, formatDateTime } from "@/lib/utils"

/**
 * Whether ZAP is signed in, as the proof page last said: the account was read on it,
 * and a page that only answers proves nothing.
 */
export function SignInState({
  signIn: { signedIn, reason, checkedAt, signIns },
  profile,
  live,
}: {
  signIn: NonNullable<ScanSummary["signIn"]>
  /** Its name when the scan was validated. */
  profile: string | undefined
  live: boolean
}) {
  const Icon = signedIn ? ShieldCheck : ShieldX
  const when = `Last checked on ${formatDateTime(checkedAt)}`
  const problem = reason && REASONS[reason]
  return (
    <Item variant={signedIn ? "muted" : "outline"} size="sm">
      <ItemMedia variant="icon">
        <Icon
          aria-hidden="true"
          className={cn(
            signedIn
              ? "text-green-600 dark:text-green-500"
              : "text-red-600 dark:text-red-500",
          )}
        />
      </ItemMedia>
      <ItemContent>
        <ItemTitle aria-live={live ? "polite" : undefined}>
          {signedIn
            ? `${live ? "Signed in" : "Stayed signed in"}${profile ? ` with ${profile}` : ""}`
            : (problem?.title ?? "Not signed in")}
        </ItemTitle>
        <ItemDescription className="line-clamp-none text-xs">
          {signedIn
            ? "The expected account was read on the proof page. "
            : problem
              ? `${problem.advice} `
              : null}
          {when}
          {signIns > 1
            ? `. ZAP ${signedIn ? "signed" : "tried to sign"} in ${signIns} times.`
            : "."}
        </ItemDescription>
      </ItemContent>
    </Item>
  )
}
