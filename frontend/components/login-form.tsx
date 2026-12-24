"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { KeyRound } from "lucide-react"
import { z } from "zod"

import { useCaptcha } from "@/components/auth/captcha"
import {
  CheckboxField,
  CodeField,
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { Button } from "@/components/ui/button"
import {
  FieldDescription,
  FieldGroup,
  FieldSeparator,
} from "@/components/ui/field"
import { errorMessage, isApiError } from "@/lib/api/errors"
import { signIn } from "@/lib/auth/auth-client"
import { destination, useSession } from "@/lib/auth/session"

/**
 * Password, then a code when the account has an authenticator app; or a passkey
 * alone. The redirection follows the session, not the form.
 */
export function LoginForm({ className }: { className?: string }) {
  const router = useRouter()
  const { user, refresh } = useSession()
  const [step, setStep] = React.useState<"password" | "code">("password")
  const [notice, setNotice] = React.useState<string>()

  React.useEffect(() => {
    if (user) router.replace(destination(user))
  }, [user, router])

  const onSignedIn = () => refresh({ throwOnError: true })

  return (
    <div className={className}>
      {step === "password" ? (
        <PasswordStep
          notice={notice}
          onCodeNeeded={() => setStep("code")}
          onSignedIn={onSignedIn}
        />
      ) : (
        <CodeStep
          onSignedIn={onSignedIn}
          onRestart={(reason) => {
            setNotice(reason)
            setStep("password")
          }}
        />
      )}
    </div>
  )
}

const passwordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Password is required."),
  rememberMe: z.boolean(),
})

function PasswordStep({
  notice,
  onCodeNeeded,
  onSignedIn,
}: {
  notice?: string
  onCodeNeeded: () => void
  onSignedIn: () => Promise<unknown>
}) {
  const captcha = useCaptcha()
  const [passkeyPending, setPasskeyPending] = React.useState(false)
  const {
    control,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { email: "", password: "", rememberMe: false },
  })

  const submit = handleSubmit(async (credentials) => {
    try {
      const codeNeeded = await captcha.solve((token) =>
        signIn.password(credentials, token),
      )
      if (codeNeeded) onCodeNeeded()
      else await onSignedIn()
    } catch (error) {
      showErrors(error, setError)
    }
  })

  async function usePasskey() {
    clearErrors()
    setPasskeyPending(true)
    try {
      await signIn.passkey()
      await onSignedIn()
    } catch (error) {
      showErrors(error, setError)
    } finally {
      setPasskeyPending(false)
    }
  }

  const busy = isSubmitting || passkeyPending

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup className="gap-5">
        <FormAlert key={submitCount}>{errors.root?.message ?? notice}</FormAlert>

        <TextField
          control={control}
          name="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="username webauthn"
          autoFocus
          placeholder="you@company.com"
          className="h-11 rounded-xl px-3.5"
        />
        <PasswordField
          control={control}
          name="password"
          label="Password"
          autoComplete="current-password"
          className="h-11 rounded-xl px-3.5"
          action={
            <Link
              href="/forgot-password"
              className="text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline focus-visible:outline-none"
            >
              Forgot password?
            </Link>
          }
        />

        <CheckboxField
          control={control}
          name="rememberMe"
          label="Remember me"
          description="Stay signed in after closing the browser. Not on a shared computer."
        />

        {captcha.widget}

        <SubmitButton
          pending={isSubmitting}
          disabled={busy}
          className="h-11 w-full rounded-xl font-semibold shadow-sm"
        >
          Sign in
        </SubmitButton>

        <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
          or
        </FieldSeparator>

        <Button
          type="button"
          variant="outline"
          disabled={busy}
          aria-busy={passkeyPending}
          onClick={usePasskey}
          className="h-11 w-full rounded-xl"
        >
          <KeyRound className="size-4" /> Sign in with a passkey
        </Button>

        <FieldDescription className="text-center text-xs leading-relaxed">
          Accounts are created by invitation. Contact an administrator if you
          need access.
        </FieldDescription>
      </FieldGroup>
    </form>
  )
}

const codeSchema = z.object({
  code: z.string().trim().min(1, "Enter a code."),
  trustDevice: z.boolean(),
})

/** After these, the API no longer accepts a code: the password comes first. */
const RESTART_CODES = [
  "TOTP_CODE_ALREADY_USED",
  "INVALID_TWO_FACTOR_COOKIE",
  "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE",
  "ACCOUNT_TEMPORARILY_LOCKED",
]

function CodeStep({
  onSignedIn,
  onRestart,
}: {
  onSignedIn: () => Promise<unknown>
  onRestart: (reason?: string) => void
}) {
  const [method, setMethod] = React.useState<"totp" | "recoveryCode">("totp")
  const {
    control,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    clearErrors,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: "", trustDevice: false },
  })

  const submit = handleSubmit(async (values) => {
    try {
      await signIn[method](values)
      await onSignedIn()
    } catch (error) {
      if (RESTART_CODES.some((code) => isApiError(error, code))) {
        onRestart(errorMessage(error))
        return
      }
      resetField("code")
      showErrors(error, setError)
      setFocus("code")
    }
  })

  const isTotp = method === "totp"

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup className="gap-5">
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>

        {isTotp ? (
          <CodeField
            key="totp"
            control={control}
            name="code"
            label="Authenticator code"
            description="Enter the 6 digits shown by your authenticator app."
            autoFocus
            onComplete={() => void submit()}
          />
        ) : (
          <TextField
            key="recovery"
            control={control}
            name="code"
            label="Recovery code"
            description="Each recovery code works only once."
            autoComplete="off"
            autoFocus
            spellCheck={false}
            className="h-11 rounded-xl px-3.5 font-mono"
          />
        )}

        <CheckboxField
          control={control}
          name="trustDevice"
          label="Trust this device for 7 days"
          description="No code will be asked here. Not on a shared computer."
        />

        <SubmitButton
          pending={isSubmitting}
          className="h-11 w-full rounded-xl font-semibold shadow-sm"
        >
          Verify
        </SubmitButton>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="link"
            className="h-auto px-0 text-muted-foreground"
            onClick={() => onRestart()}
          >
            Back
          </Button>
          <Button
            type="button"
            variant="link"
            className="h-auto px-0"
            onClick={() => {
              clearErrors()
              resetField("code")
              setMethod(isTotp ? "recoveryCode" : "totp")
            }}
          >
            {isTotp ? "Use a recovery code" : "Use your authenticator app"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
