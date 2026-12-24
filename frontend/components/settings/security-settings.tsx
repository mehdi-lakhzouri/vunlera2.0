"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  KeyRound,
  LifeBuoy,
  Pencil,
  Plus,
  ShieldAlert,
  Smartphone,
  Trash2,
} from "lucide-react"
import { z } from "zod"

import { PasskeyForm } from "@/components/auth/passkey-form"
import { RecoveryCodes } from "@/components/auth/recovery-codes"
import { TotpSetup } from "@/components/auth/totp-setup"
import { MfaPolicy } from "@/components/settings/mfa-policy"
import {
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { LoadError } from "@/components/shared/load-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useAccountSecurity,
  useDeletePasskey,
  useDisableTotp,
  useRegenerateRecoveryCodes,
} from "@/lib/api/account"
import type { AccountSecurity } from "@/lib/api/models"
import { useSession } from "@/lib/auth/session"
import { formatDate } from "@/lib/utils"

type Passkey = AccountSecurity["passkeys"][number]

type Action =
  | { kind: "totp-setup" }
  | { kind: "totp-disable" }
  | { kind: "recovery-codes" }
  | { kind: "passkey"; passkey?: Passkey }

const LOW_ON_CODES = 3

export function SecuritySettings() {
  const { data: security, error, refetch } = useAccountSecurity()
  const { can, refresh } = useSession()
  const deletePasskey = useDeletePasskey()
  const [action, setAction] = React.useState<Action>()
  const [dialog, confirm] = useConfirm()
  const close = () => setAction(undefined)

  if (error && !security) {
    return <LoadError error={error} onRetry={() => void refetch()} />
  }
  if (!security) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-40 rounded-3xl" />
        <Skeleton className="h-40 rounded-3xl" />
      </div>
    )
  }

  const { totpEnabled, passkeys, recoveryCodesLeft, mfaRequired } = security
  const protectedAccount = totpEnabled || passkeys.length > 0

  return (
    <>
      {protectedAccount ? null : (
        <Alert>
          <ShieldAlert />
          <AlertTitle>Your password is your only protection</AlertTitle>
          <AlertDescription>
            Add an authenticator app or a passkey: a stolen password is then not
            enough to sign in.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Smartphone className="size-4" /> Authenticator app
            <Badge variant={totpEnabled ? "default" : "outline"}>
              {totpEnabled ? "On" : "Off"}
            </Badge>
          </CardTitle>
          <CardDescription>
            A 6-digit code is asked after your password.
            {mfaRequired ? " Your role needs at least one second factor." : null}
          </CardDescription>
          <CardAction>
            {totpEnabled ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setAction({ kind: "totp-disable" })}
              >
                Remove
              </Button>
            ) : (
              <Button size="sm" onClick={() => setAction({ kind: "totp-setup" })}>
                Set up
              </Button>
            )}
          </CardAction>
        </CardHeader>
        {recoveryCodesLeft === null ? null : (
          <CardContent>
            <Item variant="outline" size="sm">
              <ItemMedia variant="icon">
                <LifeBuoy />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>
                  Recovery codes
                  <Badge
                    variant={
                      recoveryCodesLeft <= LOW_ON_CODES
                        ? "destructive"
                        : "secondary"
                    }
                  >
                    {recoveryCodesLeft} left
                  </Badge>
                </ItemTitle>
                <ItemDescription>
                  Each one replaces your authenticator app once.
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAction({ kind: "recovery-codes" })}
                >
                  Generate new codes
                </Button>
              </ItemActions>
            </Item>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4" /> Passkeys
          </CardTitle>
          <CardDescription>
            Sign in with a fingerprint, a face, a PIN or a security key, without
            a password. A passkey counts as two factors.
          </CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => setAction({ kind: "passkey" })}>
              <Plus className="size-4" /> Add
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {passkeys.length === 0 ? (
            <p className="rounded-2xl border border-dashed py-8 text-center text-sm text-muted-foreground">
              No passkey yet.
            </p>
          ) : (
            <ItemGroup className="gap-2">
              {passkeys.map((passkey) => {
                const name = passkey.name ?? "Unnamed passkey"
                return (
                  <Item
                    key={passkey.id}
                    role="listitem"
                    variant="outline"
                    size="sm"
                  >
                    <ItemMedia variant="icon">
                      <KeyRound />
                    </ItemMedia>
                    <ItemContent className="min-w-0">
                      <ItemTitle className="truncate">{name}</ItemTitle>
                      {passkey.createdAt ? (
                        <ItemDescription>
                          Added on {formatDate(passkey.createdAt)}
                        </ItemDescription>
                      ) : null}
                    </ItemContent>
                    <ItemActions>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Rename ${name}`}
                        onClick={() => setAction({ kind: "passkey", passkey })}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${name}`}
                        className="text-destructive hover:text-destructive"
                        disabled={deletePasskey.isPending}
                        onClick={() =>
                          confirm({
                            icon: Trash2,
                            title: `Remove “${name}”?`,
                            description:
                              "It will no longer sign in to your account. Delete it from your device as well.",
                            confirmLabel: "Remove",
                            destructive: true,
                            onConfirm: () => deletePasskey.mutate(passkey.id),
                          })
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </ItemActions>
                  </Item>
                )
              })}
            </ItemGroup>
          )}
        </CardContent>
      </Card>

      {can("security-policy:manage") ? <MfaPolicy /> : null}

      <ActionDialog
        action={action}
        onClose={close}
        onTotpReady={() => {
          close()
          void refetch()
          void refresh()
        }}
      />
      {dialog}
    </>
  )
}

const TITLES: Record<Action["kind"], { title: string; description: string }> = {
  "totp-setup": {
    title: "Set up an authenticator app",
    description: "Confirm your password, then scan the code with your app.",
  },
  "totp-disable": {
    title: "Remove the authenticator app?",
    description:
      "Sign-ins will no longer ask for a code, and your recovery codes will stop working.",
  },
  "recovery-codes": {
    title: "Generate new recovery codes",
    description: "The previous codes stop working immediately.",
  },
  passkey: {
    title: "Passkey",
    description: "Your browser will ask you to unlock your device.",
  },
}

function ActionDialog({
  action,
  onClose,
  onTotpReady,
}: {
  action?: Action
  onClose: () => void
  onTotpReady: () => void
}) {
  const disable = useDisableTotp()
  const regenerate = useRegenerateRecoveryCodes()
  const renaming = action?.kind === "passkey" && !!action.passkey
  const text = action && TITLES[action.kind]

  return (
    <Dialog
      open={!!action}
      onOpenChange={(open) => {
        if (open) return
        regenerate.reset()
        onClose()
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {renaming
              ? "Rename passkey"
              : action?.kind === "passkey"
                ? "Add a passkey"
                : text?.title}
          </DialogTitle>
          <DialogDescription>
            {renaming ? "Only you see this name." : text?.description}
          </DialogDescription>
        </DialogHeader>

        {action?.kind === "totp-setup" ? (
          <TotpSetup onDone={onTotpReady} />
        ) : action?.kind === "totp-disable" ? (
          <PasswordForm
            label="Remove"
            destructive
            onSubmit={async (password) => {
              await disable.mutateAsync(password)
              onClose()
            }}
          />
        ) : action?.kind === "recovery-codes" ? (
          regenerate.data ? (
            <RecoveryCodes
              codes={regenerate.data.backupCodes}
              onSaved={() => {
                regenerate.reset()
                onClose()
              }}
            />
          ) : (
            <PasswordForm
              label="Generate"
              onSubmit={(password) => regenerate.mutateAsync(password)}
            />
          )
        ) : action?.kind === "passkey" ? (
          <PasskeyForm passkey={action.passkey} onDone={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

const passwordSchema = z.object({
  password: z.string().min(1, "Enter your password."),
})

function PasswordForm({
  label,
  destructive,
  onSubmit,
}: {
  label: string
  destructive?: boolean
  onSubmit: (password: string) => Promise<unknown>
}) {
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "" },
  })

  const submit = handleSubmit(async ({ password }) => {
    try {
      await onSubmit(password)
    } catch (error) {
      showErrors(error, setError)
    }
  })

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup>
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
        <PasswordField
          control={control}
          name="password"
          label="Current password"
          autoComplete="current-password"
          autoFocus
        />
        <SubmitButton
          pending={isSubmitting}
          variant={destructive ? "destructive" : "default"}
          className="h-10 w-full"
        >
          {label}
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
