"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Eye, EyeOff, Info, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"
import { ApiError } from "@/lib/api/client"
import { useAuth } from "@/lib/auth/auth-context"
import { onboardingPath } from "@/lib/auth/onboarding"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

const loginSchema = z.object({
  email: z
    .string()
    .min(1, "Email is required.")
    .email("Enter a valid email address."),
  password: z
    .string()
    .min(1, "Password is required.")
    .min(8, "Password must be at least 8 characters."),
  remember: z.boolean(),
})

type LoginValues = z.infer<typeof loginSchema>

const ERROR_MESSAGES: Record<string, string> = {
  AUTH_INVALID_CREDENTIALS: "Invalid email or password.",
  AUTH_ACCOUNT_LOCKED:
    "Your account is temporarily locked. Please try again later.",
  AUTH_ACCOUNT_SUSPENDED: "This account is not allowed to sign in.",
  AUTH_TEMP_PASSWORD_EXPIRED:
    "Your temporary password has expired. Ask an administrator for a new invitation.",
  RATE_LIMIT_EXCEEDED: "Too many attempts. Please wait a moment and retry.",
}

export function LoginForm({
  className,
  /** The split sign-in layout renders its own animated heading. */
  showHeading = true,
  ...props
}: React.ComponentProps<"form"> & { showHeading?: boolean }) {
  const router = useRouter()
  const { login } = useAuth()
  const [showPassword, setShowPassword] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)

  const {
    register,
    handleSubmit,
    control,
    setFocus,
    clearErrors,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    mode: "onSubmit",
    defaultValues: { email: "", password: "", remember: false },
  })

  // Move focus to the email field as soon as the form is ready.
  React.useEffect(() => {
    setFocus("email")
  }, [setFocus])

  async function onSubmit(values: LoginValues) {
    setServerError(null)
    try {
      const user = await login(values.email, values.password)
      toast.success("Signed in successfully.")
      router.replace(onboardingPath(user))
    } catch (error) {
      const message =
        error instanceof ApiError
          ? (ERROR_MESSAGES[error.code] ?? error.message)
          : "Something went wrong. Please try again."
      setServerError(message)
    }
  }

  // Escape clears any visible validation + server errors.
  function handleKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") {
      clearErrors()
      setServerError(null)
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSubmit)}
      onKeyDown={handleKeyDown}
      className={cn("flex flex-col", className)}
      {...props}
    >
      <FieldGroup className="gap-5">
        {showHeading ? (
          <div className="flex flex-col items-center gap-1 text-center">
            <h1 className="text-2xl font-bold tracking-tight">Welcome back</h1>
            <p className="text-sm text-balance text-muted-foreground">
              Sign in to your secure workspace to continue.
            </p>
          </div>
        ) : null}

        {serverError ? (
          <div
            role="alert"
            key={`server-error-${submitCount}`}
            className="animate-shake rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {serverError}
          </div>
        ) : null}

        {/* Email */}
        <Field className="gap-2">
          <div className="flex items-center gap-1.5">
            <FieldLabel
              htmlFor="email"
              key={`email-label-${submitCount}`}
              className={cn(errors.email && "animate-shake text-destructive")}
            >
              Email
            </FieldLabel>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Email help"
                  className="rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  <Info className="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                Use the email linked to your account.
              </TooltipContent>
            </Tooltip>
          </div>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            className="h-11 rounded-xl px-3.5 text-sm"
            aria-invalid={!!errors.email}
            aria-describedby={cn(
              "email-description",
              errors.email && "email-error"
            )}
            {...register("email")}
          />
          <FieldDescription id="email-description" className="sr-only">
            Use the email linked to your account.
          </FieldDescription>
          <FieldError id="email-error">{errors.email?.message}</FieldError>
        </Field>

        {/* Password */}
        <Field className="gap-2">
          <div className="flex items-center gap-1.5">
            <FieldLabel
              htmlFor="password"
              key={`password-label-${submitCount}`}
              className={cn(errors.password && "animate-shake text-destructive")}
            >
              Password
            </FieldLabel>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Password help"
                  className="rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  <Info className="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                Minimum 8 characters. Use a strong password.
              </TooltipContent>
            </Tooltip>
            <Link
              href="/forgot-password"
              className="ml-auto text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:text-foreground focus-visible:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              className="h-11 rounded-xl pr-11 text-sm"
              aria-invalid={!!errors.password}
              aria-describedby={cn(
                "password-description",
                errors.password && "password-error"
              )}
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              aria-controls="password"
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              {showPassword ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
            </button>
          </div>
          <FieldDescription id="password-description" className="sr-only">
            Minimum 8 characters. Use a strong password.
          </FieldDescription>
          <FieldError id="password-error">
            {errors.password?.message}
          </FieldError>
        </Field>

        {/* Remember this device */}
        <Field className="gap-2">
          <div className="flex items-center gap-2">
            <Controller
              control={control}
              name="remember"
              render={({ field }) => (
                <Checkbox
                  id="remember"
                  checked={field.value}
                  onCheckedChange={(checked) =>
                    field.onChange(checked === true)
                  }
                  onBlur={field.onBlur}
                />
              )}
            />
            <FieldLabel
              htmlFor="remember"
              className="font-normal text-muted-foreground"
            >
              Remember this device
            </FieldLabel>
          </div>
        </Field>

        {/* Submit */}
        <Field className="gap-2">
          <Button
            type="submit"
            disabled={isSubmitting}
            className="h-11 w-full rounded-xl text-sm font-semibold shadow-sm"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </Field>

        <FieldDescription className="text-center text-xs leading-relaxed">
          Accounts are created by invitation. Contact an administrator if you
          need access.
        </FieldDescription>
      </FieldGroup>
    </form>
  )
}
