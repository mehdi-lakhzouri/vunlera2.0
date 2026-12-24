import {
  AppWindow,
  Braces,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleOff,
  CircleX,
  Cookie,
  History,
  Loader,
  RectangleEllipsis,
  ServerCog,
  Sparkles,
  type LucideIcon,
} from "lucide-react"

import type {
  AuthBlocker,
  AuthMethod,
  AuthProfileStatus,
  AuthTest,
  AuthTestReason,
  AuthTestStep,
} from "@/lib/api/models"
import { cn } from "@/lib/utils"

export const METHODS: Record<
  AuthMethod,
  { label: string; icon: LucideIcon; hint: string }
> = {
  BROWSER: {
    label: "Browser",
    icon: AppWindow,
    hint: "ZAP opens the login page in Firefox and fills it in. Start here.",
  },
  FORM: {
    label: "HTML form",
    icon: RectangleEllipsis,
    hint: "Sends the login form without a browser. The session is a cookie.",
  },
  JSON: {
    label: "JSON API",
    icon: Braces,
    hint: "Sends a JSON request. The session is a cookie or a token.",
  },
  HTTP: {
    label: "HTTP",
    icon: ServerCog,
    hint: "Basic, Digest or NTLM: the pop-up that the browser itself shows.",
  },
  MANUAL: {
    label: "Manual session",
    icon: Cookie,
    hint: "You sign in yourself, then paste the cookies of your session.",
  },
  AI_ASSISTED: {
    label: "AI assisted",
    icon: Sparkles,
    hint: "A model finds the fields once. You approve its script for the next times.",
  },
}

/** What each status says about the configuration, and what to do about it. */
export const STATUSES: Record<
  AuthProfileStatus,
  { icon: LucideIcon; color: string; text: string }
> = {
  NOT_TESTED: {
    icon: CircleDashed,
    color: "text-muted-foreground",
    text: "Nothing proves yet that it signs in. Run a test.",
  },
  TESTING: {
    icon: Loader,
    color: "text-blue-600 dark:text-blue-400",
    text: "ZAP is signing in.",
  },
  VERIFIED: {
    icon: CircleCheck,
    color: "text-green-600 dark:text-green-400",
    text: "The last complete test signed in and found the proof. ZAP keeps no open session.",
  },
  FAILED: {
    icon: CircleX,
    color: "text-red-600 dark:text-red-400",
    text: "The last complete test did not sign in as expected.",
  },
  INCONCLUSIVE: {
    icon: CircleHelp,
    color: "text-orange-600 dark:text-orange-400",
    text: "The last complete test could not tell. The proof has to be more precise.",
  },
  STALE: {
    icon: History,
    color: "text-yellow-600 dark:text-yellow-400",
    text: "It worked, but the profile, the scope or ZAP changed since, or the test is over 30 days old. Test it again.",
  },
  DISABLED: {
    icon: CircleOff,
    color: "text-muted-foreground",
    text: "Nobody can use or test it until it is enabled.",
  },
}

/** In the order of a test. */
export const STEPS: Record<AuthTestStep, string> = {
  PREPARING: "Preparing ZAP",
  CHECKING_ANONYMOUS: "Opening the proof page without signing in",
  SIGNING_IN: "Signing in, once",
  VERIFYING: "Looking for the proof",
}

const REASONS: Record<AuthTestReason, { title: string; advice: string }> = {
  LOGIN_FAILED: {
    title: "The proof was not found after signing in",
    advice:
      "Check the credentials first, then the login address and the text to find.",
  },
  IDENTITY_MISMATCH: {
    title: "Signed in, but not as the expected account",
    advice: "Check whose credentials these are, and the text that names the account.",
  },
  CHALLENGE: {
    title: "The application asks for a second factor or a CAPTCHA",
    advice:
      "Vunlera never bypasses them. Use a test account without them, in the laboratory only.",
  },
  OUT_OF_SCOPE: {
    title: "ZAP reached an address outside the scope",
    advice:
      "The result is not kept as a proof. Check the firewall of ZAP before any other test.",
  },
  PROOF_IS_PUBLIC: {
    title: "The proof is visible without signing in",
    advice: "Choose a page, or a text, that only a signed-in user can see.",
  },
  PREVIOUS_SESSION_ACTIVE: {
    title: "A former session was still open",
    advice:
      "Add a logout address to the profile, so that each test closes its session. Otherwise, restart ZAP.",
  },
  NOT_ALLOWED: {
    title: "The test was no longer allowed",
    advice: "The profile, the scope or the settings changed meanwhile. Start again.",
  },
  AUTHORIZATION_EXPIRED: {
    title: "The test waited too long to start",
    advice: "Nothing was sent. Check that a worker runs, then start again.",
  },
  CREDENTIALS_UNREADABLE: {
    title: "The stored credentials cannot be read",
    advice: "Replace them, then test again.",
  },
  ZAP_BUSY: {
    title: "ZAP was busy with another test",
    advice: "One test runs at a time. Try again in a minute.",
  },
  ZAP_IN_USE: {
    title: "Someone is working in ZAP",
    advice: "Its session holds other work, which a test would erase. Start a new session in ZAP.",
  },
  ZAP_ERROR: {
    title: "ZAP did not answer as expected",
    advice: "Check its connection on the OWASP ZAP page, then try again.",
  },
  TARGET_UNREACHABLE: {
    title: "ZAP cannot reach the application",
    advice: "Check that it runs, and that the firewall of ZAP lets it through.",
  },
  AI_UNAVAILABLE: {
    title: "The model of ZAP wrote no script",
    advice: "Check the provider and the model configured in ZAP, or add a hint.",
  },
  SCRIPT_REFUSED: {
    title: "The script of the AI was refused",
    advice: "It does more than open the page and fill it in. Test again, or change the hint.",
  },
  WORKER_LOST: {
    title: "The test was interrupted",
    advice: "The worker stopped. Start it again, then run a new test.",
  },
  TIMED_OUT: {
    title: "The test took too long",
    advice: "Try again. A browser needs a login page that answers quickly.",
  },
  INTERNAL_ERROR: {
    title: "The test ended in an unexpected way",
    advice: "Try again. If it happens again, an administrator can read the logs.",
  },
}

/** How a finished test ended, in words. */
export function describeTest({ status, verdict, reason }: AuthTest): {
  tone: AuthProfileStatus
  title: string
  advice: string
} {
  if (verdict === "VERIFIED") {
    return {
      tone: "VERIFIED",
      title: "Signed in, with proof",
      advice: "The text only appears once signed in. ZAP keeps no open session.",
    }
  }
  if (status === "CANCELLED") {
    return {
      tone: "NOT_TESTED",
      title: "Cancelled",
      advice: "It proves nothing, and changes nothing to the profile.",
    }
  }
  // Without a verdict the test did not run to its end: the profile is not to blame.
  const tone = verdict ?? "INCONCLUSIVE"
  return { tone, ...REASONS[reason ?? "INTERNAL_ERROR"] }
}

/** `fix` is for an administrator: it names settings of the installation. */
export const BLOCKERS: Record<AuthBlocker, { title: string; fix: string }> = {
  ZAP_NOT_READY: {
    title: "ZAP is not connected",
    fix: "Connect it on the OWASP ZAP page.",
  },
  ZAP_NOT_SECURE: {
    title: "The link to ZAP is not encrypted",
    fix: "Use its https address, and give its certificate with ZAP_CA_FILE.",
  },
  NETWORK_NOT_RESTRICTED: {
    title: "The network of ZAP is not limited",
    fix: "Put a firewall around ZAP, then declare it with ZAP_EGRESS_RESTRICTED.",
  },
  NO_LABORATORY: {
    title: "No laboratory application is declared",
    fix: "List their addresses in AUTH_TEST_ALLOWED_ORIGINS.",
  },
  MISSING_ADD_ONS: {
    title: "ZAP lacks an add-on",
    fix: "Install it from the ZAP Marketplace.",
  },
  SCRIPT_TRANSFER_DISABLED: {
    title: "Vunlera may not read scripts from ZAP",
    fix: "Allow file transfer in ZAP, then set ZAP_SCRIPT_TRANSFER_ENABLED.",
  },
}

export function MethodIcon({
  method,
  className,
}: {
  method: AuthMethod
  className?: string
}) {
  const { icon: Icon } = METHODS[method]
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary [&_svg]:size-4",
        className,
      )}
    >
      <Icon aria-hidden="true" />
    </span>
  )
}
