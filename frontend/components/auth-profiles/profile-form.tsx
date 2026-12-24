"use client"

import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Braces,
  Fingerprint,
  Hourglass,
  Link2,
  LogOut,
  MessageSquareText,
  PenLine,
  ScanSearch,
  Tag,
  TextSearch,
  TriangleAlert,
  UserRound,
} from "lucide-react"

import { METHODS } from "@/components/auth-profiles/auth-meta"
import { CredentialFields } from "@/components/auth-profiles/credentials"
import { unavailability } from "@/components/auth-profiles/readiness"
import {
  FormAlert,
  FormField,
  SelectField,
  showErrors,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import type { AuthCapabilities, AuthProfile, Target } from "@/lib/api/models"
import {
  authProfileSchema,
  hasBrowser,
  hasLoginUrl,
  METHOD_VALUES,
  toAuthProfileBody,
  toAuthProfileValues,
  type AuthProfileValues,
} from "@/lib/auth-profile-values"
import { useSession } from "@/lib/auth/session"
import { readAddress } from "@/lib/target-scope"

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
} as const

/** What the AI script was written for: another value makes it useless. */
const SCRIPT_FIELDS = ["method", "loginUrl", "hint"] as const

const SESSIONS = [
  { value: "COOKIES", label: "In a cookie" },
  { value: "TOKEN", label: "In a token of the answer" },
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
    defaultValues: toAuthProfileValues(profile),
  })
  const { control, formState } = form
  const { errors, dirtyFields } = formState
  const [method, session] = useWatch({ control, name: ["method", "session"] })
  const origin = readAddress(target.baseUrl)?.origin ?? target.baseUrl

  const chosen = capabilities?.methods.find((each) => each.method === method)
  const losesCredentials =
    profile?.hasCredentials &&
    (method === "MANUAL") !== (profile.method === "MANUAL")
  const losesScript =
    profile?.script && SCRIPT_FIELDS.some((field) => dirtyFields[field])

  const submit = form.handleSubmit(async (values) => {
    try {
      await onSubmit(toAuthProfileBody(values, !profile))
      onClose()
    } catch (error) {
      showErrors(error, form.setError, ["name", "role", "testIdentity"], {
        ...FIELD_OF_API,
        "configuration.requestBody": method === "JSON" ? "jsonBody" : "formBody",
      })
    }
  })

  const address = {
    control,
    inputMode: "url",
    spellCheck: false,
    autoComplete: "off",
    className: "font-mono text-sm",
  } as const

  return (
    <FormDialog
      title={profile ? `Edit ${profile.name}` : "New authentication profile"}
      description={`How ZAP signs in to ${target.name}, and how to be sure that it did.`}
      className="sm:max-w-2xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton
          pending={formState.isSubmitting}
          disabled={!!profile && !formState.isDirty}
        >
          {profile ? "Save changes" : "Create profile"}
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>{errors.root?.message}</FormAlert>

      <FieldSet>
        <FieldLegend>Who signs in</FieldLegend>
        <FieldGroup className="gap-5">
          <TextField
            control={control}
            name="name"
            icon={PenLine}
            label="Name"
            placeholder="Customer"
            maxLength={120}
            autoComplete="off"
            autoFocus
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              control={control}
              name="role"
              icon={Tag}
              label="Role in the application"
              placeholder="customer"
              maxLength={80}
              autoComplete="off"
            />
            <TextField
              control={control}
              name="testIdentity"
              icon={UserRound}
              label="Test account"
              description="Whose account it is. Not its password."
              placeholder="Alice, test account"
              maxLength={160}
              autoComplete="off"
            />
          </div>
        </FieldGroup>
      </FieldSet>

      <FieldSeparator />

      <FieldSet>
        <FieldLegend>How it signs in</FieldLegend>
        <FieldGroup className="gap-5">
          <FormField control={control} name="method" label="Method">
            {({ value, onChange, ...field }) => (
              <RadioGroup
                {...field}
                aria-label="Method"
                value={value as string}
                onValueChange={onChange}
                className="gap-2 sm:grid-cols-2"
              >
                {METHOD_VALUES.map((option) => {
                  const { icon: Icon, label, hint } = METHODS[option]
                  const id = `${field.id}-${option}`
                  return (
                    <FieldLabel key={option} htmlFor={id}>
                      <Field orientation="horizontal" className="p-3!">
                        <FieldContent>
                          <FieldTitle id={`${id}-title`}>
                            <Icon
                              className="size-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                            {label}
                          </FieldTitle>
                          <FieldDescription id={`${id}-hint`} className="text-xs">
                            {hint}
                          </FieldDescription>
                        </FieldContent>
                        <RadioGroupItem
                          id={id}
                          value={option}
                          aria-labelledby={`${id}-title`}
                          aria-describedby={`${id}-hint`}
                        />
                      </Field>
                    </FieldLabel>
                  )
                })}
              </RadioGroup>
            )}
          </FormField>

          {chosen && !chosen.available ? (
            <Alert className="border-yellow-500/40 bg-yellow-500/10">
              <TriangleAlert />
              <AlertTitle>It can be saved, but not tested yet</AlertTitle>
              <AlertDescription>
                {unavailability(chosen, isAdmin)}
              </AlertDescription>
            </Alert>
          ) : null}

          {hasLoginUrl(method) ? (
            <TextField
              {...address}
              name="loginUrl"
              icon={Link2}
              label={hasBrowser(method) ? "Login page" : "Login address"}
              description={
                hasBrowser(method)
                  ? "The page that shows the user name and password fields."
                  : "Where the form or the application sends the credentials."
              }
              placeholder={`${origin}/login`}
            />
          ) : null}

          {hasBrowser(method) ? (
            <TextField
              control={control}
              name="waitSeconds"
              icon={Hourglass}
              label="Seconds to wait for the page"
              description="Raise it if the application is slow to show its fields."
              type="number"
              min={1}
              max={20}
              className="w-24"
            />
          ) : null}

          {method === "AI_ASSISTED" ? (
            <>
              <TextareaField
                control={control}
                name="hint"
                icon={MessageSquareText}
                label="Hint for the model (optional)"
                description="Sent to the model. Never write a credential here."
                placeholder="Open the menu at the top right to see the form"
                maxLength={300}
              />
              <Alert>
                <Braces />
                <AlertTitle>What the model receives</AlertTitle>
                <AlertDescription>
                  The address, the title and part of the login page, with your
                  hint. Never the credentials. ZAP calls its own model: the
                  budgets and limits of AI Settings do not apply.
                </AlertDescription>
              </Alert>
            </>
          ) : null}

          {method === "HTTP" ? (
            <TextField
              control={control}
              name="realm"
              icon={Tag}
              label="Realm (optional)"
              description="The name that the pop-up shows. Empty: any."
              maxLength={120}
              autoComplete="off"
            />
          ) : null}

          {method === "FORM" ? (
            <TextareaField
              control={control}
              name="formBody"
              icon={Braces}
              label="What the form sends"
              description="Use the names of its fields. ZAP replaces {%username%} and {%password%}."
              spellCheck={false}
              className="font-mono text-xs"
            />
          ) : null}

          {method === "JSON" ? (
            <>
              <TextareaField
                control={control}
                name="jsonBody"
                icon={Braces}
                label="JSON to send"
                description="ZAP replaces {%username%} and {%password%}."
                spellCheck={false}
                className="font-mono text-xs"
              />
              <SelectField
                control={control}
                name="session"
                icon={Fingerprint}
                label="Where the session is"
                options={SESSIONS}
              />
              {session === "TOKEN" ? (
                <div className="grid gap-5 sm:grid-cols-3">
                  <TextField
                    control={control}
                    name="tokenPath"
                    label="Path of the token"
                    placeholder="data.token"
                    spellCheck={false}
                    autoComplete="off"
                    className="font-mono text-sm"
                  />
                  <TextField
                    control={control}
                    name="tokenHeader"
                    label="Sent in the header"
                    spellCheck={false}
                    autoComplete="off"
                    className="font-mono text-sm"
                  />
                  <TextField
                    control={control}
                    name="tokenPrefix"
                    label="After the prefix"
                    spellCheck={false}
                    autoComplete="off"
                    className="font-mono text-sm"
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </FieldGroup>
      </FieldSet>

      <FieldSeparator />

      <FieldSet>
        <FieldLegend className="flex items-center gap-1.5">
          How to prove it
          <InfoTip label="About the proof">
            An application can answer “200 OK” to anyone. Vunlera opens this page
            before and after signing in, and compares.
          </InfoTip>
        </FieldLegend>
        <FieldGroup className="gap-5">
          <TextField
            {...address}
            name="proofUrl"
            icon={ScanSearch}
            label="A page that needs an account"
            placeholder={`${origin}/account`}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              control={control}
              name="loggedInText"
              icon={TextSearch}
              label="Text seen only when signed in"
              placeholder="My orders"
              maxLength={200}
              autoComplete="off"
            />
            <TextField
              control={control}
              name="loggedOutText"
              icon={TextSearch}
              label="Text seen when signed out (optional)"
              placeholder="Sign in"
              maxLength={200}
              autoComplete="off"
            />
          </div>
          <TextField
            control={control}
            name="identityText"
            icon={Fingerprint}
            label="Text that names the account (optional)"
            description="Proves that it is this account and not another one."
            placeholder="alice@example.com"
            maxLength={200}
            autoComplete="off"
          />
          <TextField
            {...address}
            name="logoutUrl"
            icon={LogOut}
            label="Logout address (recommended)"
            description="Opened at the end of a test, to close the session in the application. It may be excluded from the scope, but not on another host."
            placeholder={`${origin}/logout`}
          />
        </FieldGroup>
      </FieldSet>

      {profile ? null : (
        <>
          <FieldSeparator />
          <FieldSet>
            <FieldLegend>Credentials</FieldLegend>
            <FieldDescription>
              Encrypted, and never shown again. You can leave this empty and add
              them later: only a test needs them.
            </FieldDescription>
            <FieldGroup className="gap-5">
              <CredentialFields control={control} method={method} />
            </FieldGroup>
          </FieldSet>
        </>
      )}

      {losesCredentials || losesScript ? (
        <Alert className="border-yellow-500/40 bg-yellow-500/10">
          <TriangleAlert />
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
      ) : null}
    </FormDialog>
  )
}
