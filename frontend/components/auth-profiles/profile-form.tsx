"use client"

import { useForm, useWatch, type Path } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Braces,
  Cookie,
  Fingerprint,
  Hourglass,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  MessageSquareText,
  PenLine,
  Route,
  ScanSearch,
  ShieldCheck,
  Tag,
  TextSearch,
  TriangleAlert,
  UserRound,
  Workflow,
} from "lucide-react"

import { BLOCKERS, METHODS } from "@/components/auth-profiles/auth-meta"
import { CredentialFields } from "@/components/auth-profiles/credentials"
import {
  ProofGuide,
  SignInGuide,
  TestSummary,
} from "@/components/auth-profiles/profile-guides"
import {
  AddressField,
  TemplateField,
} from "@/components/auth-profiles/profile-inputs"
import { methodIn, unavailability } from "@/components/auth-profiles/readiness"
import { ChoiceField, type Choice } from "@/components/forms/choice-field"
import {
  showErrors,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { StepsDialog } from "@/components/forms/steps-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { MoreOptions } from "@/components/shared/more-options"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { FieldDescription, FieldSeparator } from "@/components/ui/field"
import type { AuthCapabilities, AuthProfile, Target } from "@/lib/api/models"
import {
  authProfileSchema,
  hasBrowser,
  METHOD_VALUES,
  originOf,
  toAuthProfileBody,
  toAuthProfileValues,
  type AuthProfileValues,
} from "@/lib/auth-profile-values"
import { useSession } from "@/lib/auth/session"

/** The names of the API's fields in this form. */
const FIELD_OF_API = {
  "configuration.loginUrl": "loginUrl",
  "configuration.waitSeconds": "waitSeconds",
  "configuration.realm": "realm",
  "configuration.tokenPath": "tokenPath",
  "configuration.tokenHeader": "tokenHeader",
  "configuration.tokenPrefix": "tokenPrefix",
  "configuration.hint": "hint",
  "verification.proofUrl": "proofUrl",
  "verification.loggedInText": "loggedInText",
  "verification.loggedOutText": "loggedOutText",
  "verification.identityText": "identityText",
  "verification.logoutUrl": "logoutUrl",
  "credentials.username": "username",
  "credentials.password": "password",
  "credentials.cookies": "cookies",
  "credentials.dedicatedAccount": "dedicatedAccount",
} as const

/** What the AI script was written for: another value makes it useless. */
const SCRIPT_FIELDS = ["method", "loginUrl", "hint"] as const

const SIGN_IN_FIELDS = [
  "loginUrl",
  "waitSeconds",
  "hint",
  "realm",
  "formBody",
  "jsonBody",
  "session",
  "tokenPath",
  "tokenHeader",
  "tokenPrefix",
] as const satisfies readonly Path<AuthProfileValues>[]

const SESSIONS: readonly Choice[] = [
  {
    value: "COOKIES",
    label: "In a cookie",
    icon: Cookie,
    hint: "The application sets it. Nothing else to fill in.",
  },
  {
    value: "TOKEN",
    label: "In the answer",
    icon: Braces,
    hint: "The answer holds a token, sent again with each request.",
  },
]

/** Writes how to sign in. Nothing is sent to the application. */
export function AuthProfileForm({
  target,
  profile,
  capabilities,
  onSubmit,
  onClose,
}: {
  target: Target
  profile?: AuthProfile
  capabilities: AuthCapabilities | undefined
  onSubmit: (body: ReturnType<typeof toAuthProfileBody>) => Promise<unknown>
  onClose: () => void
}) {
  const isAdmin = useSession().can("zap:manage")
  const form = useForm<AuthProfileValues>({
    resolver: zodResolver(authProfileSchema(target)),
    defaultValues: toAuthProfileValues(target, profile),
  })
  const { control, formState } = form
  const { errors, dirtyFields } = formState
  const values = useWatch({ control }) as AuthProfileValues
  const { method } = values
  const origin = originOf(target)

  const lacks = (name: AuthProfileValues["method"]) => {
    const found = methodIn(capabilities, name)
    return found && found.blockers.length > 0
  }
  const blockers = capabilities?.blockers ?? []
  const losesCredentials =
    profile?.hasCredentials &&
    (method === "MANUAL") !== (profile.method === "MANUAL")
  const losesScript =
    profile?.script && SCRIPT_FIELDS.some((field) => dirtyFields[field])

  return (
    <StepsDialog
      form={form}
      isNew={!profile}
      title={profile ? `Edit ${profile.name}` : "New authentication profile"}
      description={`How ZAP signs in to ${target.name}, and how to be sure that it did.`}
      submitLabel={profile ? "Save changes" : "Create profile"}
      className="sm:max-w-2xl"
      marksRequired
      onSubmit={(values) => onSubmit(toAuthProfileBody(target, values, !profile))}
      onRefused={(error) =>
        showErrors(error, form.setError, ["name", "role", "testIdentity"], {
          ...FIELD_OF_API,
          "configuration.requestBody": method === "JSON" ? "jsonBody" : "formBody",
        })
      }
      onClose={onClose}
      notice={
        losesCredentials || losesScript ? (
          <Alert role="status">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Saving also removes something</AlertTitle>
            <AlertDescription>
              {losesCredentials
                ? "The saved credentials do not fit this method: you will enter new ones. "
                : null}
              {losesScript
                ? "The script of the AI was written for the former settings: it will be deleted."
                : null}
            </AlertDescription>
          </Alert>
        ) : null
      }
      steps={[
        {
          title: "Method",
          icon: Workflow,
          question: "How do people sign in to the application?",
          fields: ["method"],
          content: (
            <>
              <ChoiceField
                control={control}
                name="method"
                label="Method"
                need="required"
                info={
                  <InfoTip label="About the method">
                    How ZAP gives the account to the application. If you hesitate,
                    sign in yourself with the Network tab of your browser open, and
                    look at what is sent.
                  </InfoTip>
                }
                // The mistakes of a method say nothing about another one.
                onChoose={() => form.clearErrors(SIGN_IN_FIELDS)}
                choices={METHOD_VALUES.map((value) => ({
                  ...METHODS[value],
                  value,
                  mark: lacks(value) ? (
                    <Badge variant="outline">Needs setup</Badge>
                  ) : value === "BROWSER" ? (
                    <Badge variant="secondary">Start here</Badge>
                  ) : null,
                }))}
              />
              {lacks(method) ? (
                <Alert role="status">
                  <TriangleAlert aria-hidden="true" />
                  <AlertTitle>
                    {METHODS[method].label} cannot be tested yet
                  </AlertTitle>
                  <AlertDescription>
                    {unavailability(capabilities, method, isAdmin)} You can save
                    the profile, or choose another method.
                  </AlertDescription>
                </Alert>
              ) : blockers.length > 0 ? (
                <Alert role="status">
                  <ShieldCheck aria-hidden="true" />
                  <AlertTitle>You can save the profile now, and test it later</AlertTitle>
                  <AlertDescription>
                    Tests wait for the setup of Vunlera, whatever the method:
                    <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
                      {blockers.map((blocker) => (
                        <li key={blocker}>{BLOCKERS[blocker].title}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              ) : null}
            </>
          ),
        },
        {
          title: "Sign-in",
          icon: LogIn,
          question: "What does ZAP need to sign in?",
          fields: SIGN_IN_FIELDS,
          content: (
            <>
              {method === "MANUAL" ? (
                <FieldDescription>
                  Nothing here. You will paste the cookies of your own session in
                  the last step.
                </FieldDescription>
              ) : method === "HTTP" ? (
                <>
                  <FieldDescription>
                    Nothing is required: ZAP waits for the application to ask,
                    then answers with the test account.
                  </FieldDescription>
                  <TextField
                    control={control}
                    name="realm"
                    icon={Tag}
                    label="Realm"
                    need="optional"
                    info={
                      <InfoTip label="About the realm">
                        The name of the protected area, shown by the pop-up of the
                        browser. Leave it empty to accept any.
                      </InfoTip>
                    }
                    maxLength={120}
                    autoComplete="off"
                  />
                </>
              ) : (
                <>
                  <SignInGuide method={method} />
                  <AddressField
                    control={control}
                    name="loginUrl"
                    origin={origin}
                    icon={Link2}
                    label={hasBrowser(method) ? "Login page" : "Login address"}
                    need="required"
                    info={
                      <InfoTip label="About the login address">
                        For a browser, the page that a person sees. For a form or
                        JSON, the address that receives the account, often a
                        different one: /login shows the page, and /api/login
                        receives it.
                      </InfoTip>
                    }
                    description={
                      hasBrowser(method)
                        ? "The page that shows the fields. You can paste the whole address."
                        : "Where the application receives the account. You can paste the whole address."
                    }
                    placeholder="Example: /login"
                  />
                </>
              )}

              {method === "AI_ASSISTED" ? (
                <>
                  <TextareaField
                    control={control}
                    name="hint"
                    icon={MessageSquareText}
                    label="Hint for the model"
                    need="optional"
                    info={
                      <InfoTip label="About the hint">
                        Helps the model when the fields are hidden behind a menu or
                        a button.
                      </InfoTip>
                    }
                    description="Sent to the model. Never write a user name or a password here."
                    placeholder="Example: open the menu at the top right to see the form"
                    maxLength={300}
                  />
                  <Alert role="note">
                    <Braces aria-hidden="true" />
                    <AlertTitle>What the model receives</AlertTitle>
                    <AlertDescription>
                      The address, the title and part of the login page, with your
                      hint. Never the credentials. ZAP calls its own model: the
                      budgets and limits of AI Settings do not apply.
                    </AlertDescription>
                  </Alert>
                </>
              ) : null}

              {hasBrowser(method) ? (
                <MoreOptions
                  defaultOpen={values.waitSeconds !== "5"}
                  hasMistake={!!errors.waitSeconds}
                >
                  <TextField
                    control={control}
                    name="waitSeconds"
                    icon={Hourglass}
                    label="Seconds to wait for the page"
                    need="required"
                    info={
                      <InfoTip label="About the wait">
                        How long Firefox waits for the login page before it looks
                        for the fields.
                      </InfoTip>
                    }
                    description="Raise it if the application is slow to show its fields."
                    type="number"
                    min={1}
                    max={20}
                    className="w-24"
                  />
                </MoreOptions>
              ) : null}

              {method === "FORM" ? (
                <TemplateField
                  control={control}
                  name="formBody"
                  icon={Braces}
                  label="What the form sends"
                  need="required"
                  info={
                    <InfoTip label="About what the form sends">
                      The names on the left of each equal sign belong to the
                      application: copy them exactly. The two placeholders receive
                      the test account.
                    </InfoTip>
                  }
                  description="Change the names of the fields to those of the application."
                />
              ) : null}

              {method === "JSON" ? (
                <>
                  <TemplateField
                    control={control}
                    name="jsonBody"
                    icon={Braces}
                    label="JSON to send"
                    need="required"
                    info={
                      <InfoTip label="About the JSON">
                        The names on the left belong to the application: copy them
                        exactly. Some expect “email” and not “username”. The two
                        placeholders receive the test account.
                      </InfoTip>
                    }
                    description="Change the names of the fields to those of the application."
                  />
                  <ChoiceField
                    control={control}
                    name="session"
                    icon={Fingerprint}
                    label="Where the session is"
                    need="required"
                    info={
                      <InfoTip label="About the session">
                        After the sign-in, the application recognizes you by a
                        cookie, or by a token that each request repeats in a header.
                      </InfoTip>
                    }
                    choices={SESSIONS}
                    onChoose={() =>
                      form.clearErrors(["tokenPath", "tokenHeader", "tokenPrefix"])
                    }
                  />
                  {values.session === "TOKEN" ? (
                    <>
                      <TextField
                        control={control}
                        name="tokenPath"
                        icon={Route}
                        label="Path of the token"
                        need="required"
                        info={
                          <InfoTip label="About the path of the token">
                            Look at the Response tab of the sign-in request. From
                            the outside to the inside, write each name that leads to
                            the token.
                          </InfoTip>
                        }
                        description={
                          'The names that lead to it, separated by dots. In {"data": {"token": "…"}}, it is data.token.'
                        }
                        placeholder="Example: data.token"
                        spellCheck={false}
                        autoComplete="off"
                        className="font-mono text-sm"
                      />
                      <MoreOptions
                        label="How the token is sent"
                        defaultOpen={
                          values.tokenHeader !== "Authorization" ||
                          values.tokenPrefix !== "Bearer "
                        }
                        hasMistake={!!errors.tokenHeader || !!errors.tokenPrefix}
                      >
                        <div className="grid gap-5 sm:grid-cols-2">
                          <TextField
                            control={control}
                            name="tokenHeader"
                            label="Header"
                            need="required"
                            info={
                              <InfoTip label="About the header">
                                The header that carries the token in the next
                                requests.
                              </InfoTip>
                            }
                            description="Authorization, almost always."
                            spellCheck={false}
                            autoComplete="off"
                            className="font-mono text-sm"
                          />
                          <TextField
                            control={control}
                            name="tokenPrefix"
                            label="Written before the token"
                            need="optional"
                            info={
                              <InfoTip label="About what precedes the token">
                                Compare with the Authorization header of a request
                                made once signed in.
                              </InfoTip>
                            }
                            description="“Bearer” and a space, almost always."
                            spellCheck={false}
                            autoComplete="off"
                            className="font-mono text-sm"
                          />
                        </div>
                      </MoreOptions>
                    </>
                  ) : null}
                </>
              ) : null}
            </>
          ),
        },
        {
          title: "Proof",
          icon: ScanSearch,
          question: "How will Vunlera know that it worked?",
          fields: [
            "proofUrl",
            "loggedInText",
            "identityText",
            "loggedOutText",
            "logoutUrl",
          ],
          content: (
            <>
              <ProofGuide />
              <AddressField
                control={control}
                name="proofUrl"
                origin={origin}
                icon={ScanSearch}
                label="A page that needs an account"
                need="required"
                info={
                  <InfoTip label="About this page">
                    ZAP opens it twice, before and after signing in. It must answer
                    without the text the first time, and with it the second.
                  </InfoTip>
                }
                placeholder="Example: /account"
              />
              <TextField
                control={control}
                name="loggedInText"
                icon={TextSearch}
                label="Text seen only when signed in"
                need="required"
                info={
                  <InfoTip label="About this text">
                    Copy it from the page itself, in the same case. Avoid a date, a
                    counter or the name of the menu, which may change.
                  </InfoTip>
                }
                placeholder="Example: My orders"
                maxLength={200}
                autoComplete="off"
              />
              <MoreOptions
                label="Stronger proof and logout (optional)"
                defaultOpen={
                  !!(values.identityText || values.loggedOutText || values.logoutUrl)
                }
                hasMistake={
                  !!(errors.identityText || errors.loggedOutText || errors.logoutUrl)
                }
              >
                <TextField
                  control={control}
                  name="identityText"
                  icon={Fingerprint}
                  label="Text that names the account"
                  need="optional"
                  info={
                    <InfoTip label="About the name of the account">
                      The e-mail address or the ID of the test account, as this page
                      writes it.
                    </InfoTip>
                  }
                  description="On the same page. Proves that it is this account and not another one."
                  placeholder="Example: alice@example.com"
                  maxLength={200}
                  autoComplete="off"
                />
                <TextField
                  control={control}
                  name="loggedOutText"
                  icon={TextSearch}
                  label="Text seen when signed out"
                  need="optional"
                  info={
                    <InfoTip label="About the text for visitors">
                      If ZAP still sees it after signing in, the test fails.
                    </InfoTip>
                  }
                  description="On the same page, such as an invitation to sign in."
                  placeholder="Example: Sign in"
                  maxLength={200}
                  autoComplete="off"
                />
                <AddressField
                  control={control}
                  name="logoutUrl"
                  origin={origin}
                  icon={LogOut}
                  label="Logout address"
                  need="optional"
                  info={
                    <InfoTip label="About the logout address">
                      Without it, the application may keep the session of a test,
                      and make the next one uncertain.
                    </InfoTip>
                  }
                  description="Recommended if there is one: each test then closes its session. The scope may exclude it."
                  placeholder="Example: /logout"
                />
              </MoreOptions>
            </>
          ),
        },
        {
          title: "Account",
          icon: UserRound,
          question: "Which test account signs in?",
          fields: [
            "name",
            "role",
            "testIdentity",
            "username",
            "password",
            "cookies",
            "dedicatedAccount",
          ],
          content: (
            <>
              <TextField
                control={control}
                name="name"
                icon={PenLine}
                label="Name of the profile"
                need="required"
                info={
                  <InfoTip label="About the name">
                    How this profile appears in Vunlera. Unique for this target.
                  </InfoTip>
                }
                placeholder="Example: Shop, customer"
                maxLength={120}
                autoComplete="off"
              />
              <div className="grid items-start gap-5 sm:grid-cols-2">
                <TextField
                  control={control}
                  name="role"
                  icon={Tag}
                  label="Its role in the application"
                  need="required"
                  info={
                    <InfoTip label="About the role">
                      What this account may do there: customer, administrator… Two
                      roles need two profiles.
                    </InfoTip>
                  }
                  placeholder="Example: customer"
                  maxLength={80}
                  autoComplete="off"
                />
                <TextField
                  control={control}
                  name="testIdentity"
                  icon={UserRound}
                  label="Whose account it is"
                  need="required"
                  info={
                    <InfoTip label="About the owner">
                      Helps your team to recognize the account. Not its password.
                    </InfoTip>
                  }
                  placeholder="Example: Alice, test account"
                  maxLength={160}
                  autoComplete="off"
                />
              </div>
              {profile ? null : (
                <>
                  <FieldSeparator />
                  <FieldDescription className="flex gap-2">
                    <KeyRound
                      className="mt-0.5 size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    All or nothing: fill in this part now, or leave it empty and
                    add it before the first test.
                  </FieldDescription>
                  <CredentialFields control={control} method={method} />
                </>
              )}
              <TestSummary {...values} />
            </>
          ),
        },
      ]}
    />
  )
}
