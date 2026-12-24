import { ListChecks, MapPin } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Kbd } from "@/components/ui/kbd"
import type { AuthMethod } from "@/lib/api/models"
import {
  hasBrowser,
  hasLoginUrl,
  type AuthProfileValues,
} from "@/lib/auth-profile-values"

/** What to do outside of Vunlera to know what to type. */
function Guide({
  title,
  steps,
}: {
  title: string
  steps: readonly React.ReactNode[]
}) {
  return (
    <Alert role="note" className="bg-muted/50">
      <MapPin aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <ol className="flex list-decimal flex-col gap-1 pl-4">
          {steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </AlertDescription>
    </Alert>
  )
}

const RECORD = [
  <>
    Open the login page in your browser, press <Kbd>F12</Kbd>, then open the
    Network tab and tick “Preserve log”.
  </>,
  "Sign in with the test account.",
]

const SIGN_IN: Record<
  Exclude<AuthMethod, "HTTP" | "MANUAL">,
  readonly React.ReactNode[]
> = {
  BROWSER: [
    "Open the application in your browser, signed out.",
    "Go to the page with the user name and password fields.",
    "Copy its address from the address bar.",
  ],
  AI_ASSISTED: [
    "Open the application in your browser, signed out.",
    "Go to the page where the sign-in starts.",
    "Copy its address from the address bar.",
  ],
  FORM: [
    ...RECORD,
    "Select the POST request of the sign-in. Its Headers tab gives the address, and “view source” in its Payload tab what the form sends.",
    "Below, put the two placeholders where your user name and password are.",
  ],
  JSON: [
    ...RECORD,
    "Select the POST request of the sign-in. Its Headers tab gives the address, and “view source” in its Payload tab the JSON.",
    "Below, put the two placeholders where your user name and password are.",
    "Its Response tab may hold a long token: then the session is in the answer.",
  ],
}

export function SignInGuide({
  method,
}: {
  method: Exclude<AuthMethod, "HTTP" | "MANUAL">
}) {
  return <Guide title="Where to find it" steps={SIGN_IN[method]} />
}

export function ProofGuide() {
  return (
    <Guide
      title="How to choose the proof"
      steps={[
        "Signed in, open a page that belongs to the account, such as its profile or its orders. A request of the Network tab works too.",
        "Copy its address, and a text of it that will not change.",
        "Open the same address in a private window: that text must not be there.",
      ]}
    />
  )
}

const SENDS: Record<AuthMethod, string> = {
  BROWSER: "ZAP opens the login page in Firefox, fills it in and signs in once.",
  AI_ASSISTED:
    "The model of ZAP finds the fields of the login page, and ZAP signs in once.",
  FORM: "ZAP sends the form with the test account, once.",
  JSON: "ZAP sends the JSON with the test account, once.",
  HTTP: "ZAP answers the pop-up of the application with the test account, once.",
  MANUAL: "ZAP uses the cookies that you pasted.",
}

/** The whole profile in three sentences, before it is saved. */
export function TestSummary({
  method,
  loginUrl,
  proofUrl,
  loggedInText,
  identityText,
}: Pick<
  AuthProfileValues,
  "method" | "loginUrl" | "proofUrl" | "loggedInText" | "identityText"
>) {
  const page = <code className="wrap-anywhere text-foreground">{proofUrl}</code>
  const proof = <code className="wrap-anywhere text-foreground">{loggedInText}</code>
  return (
    <Alert role="note" className="bg-muted/50">
      <ListChecks aria-hidden="true" />
      <AlertTitle>What a test will do</AlertTitle>
      <AlertDescription>
        <ol className="flex list-decimal flex-col gap-1 pl-4">
          <li>
            Open {page} without signing in. {proof} must not be there.
          </li>
          <li>
            {SENDS[method]}
            {hasLoginUrl(method) ? (
              <>
                {" "}
                {hasBrowser(method) ? "The page is " : "It goes to "}
                <code className="wrap-anywhere text-foreground">{loginUrl}</code>.
              </>
            ) : null}
          </li>
          <li>
            Open {page} again. {proof} must be there
            {identityText ? (
              <>
                , with <code className="wrap-anywhere text-foreground">{identityText}</code>
              </>
            ) : null}
            .
          </li>
        </ol>
      </AlertDescription>
    </Alert>
  )
}
