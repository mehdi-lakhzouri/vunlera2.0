"use client"

import * as React from "react"
import {
  KeyRound,
  MoreHorizontal,
  Pencil,
  PlugZap,
  Power,
  PowerOff,
  Radar,
} from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { EmptyState } from "@/components/shared/empty-state"
import { CallbacksCard } from "@/components/zap/callbacks-card"
import { ConnectionCard } from "@/components/zap/connection-card"
import { ConnectionDialog, ReplaceKeyDialog } from "@/components/zap/zap-dialogs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useCheckZap,
  useSetZapEnabled,
  useZapSettings,
  useZapStatus,
} from "@/lib/api/zap"

/** The whole life of the connection. Only for administrators. */
export function ZapAdmin() {
  const settings = useZapSettings()
  const status = useZapStatus()
  const check = useCheckZap()
  const setEnabled = useSetZapEnabled()
  const [dialog, setDialog] = React.useState<"connection" | "key">()
  const [confirmation, confirm] = useConfirm()
  const close = () => setDialog(undefined)
  const runCheck = () => check.mutate()

  const error = settings.error ?? status.error
  if (!settings.data || !status.data) {
    return error ? (
      <AiLoadError
        error={error}
        onRetry={() => {
          void settings.refetch()
          void status.refetch()
        }}
      />
    ) : (
      <Skeleton className="h-80 rounded-3xl" aria-busy="true" />
    )
  }

  const { configured, enabled } = settings.data
  const refused = status.data.status === "AUTHENTICATION_FAILED"
  const connected = status.data.status === "CONNECTED"

  const enable = () => setEnabled.mutate(true, { onSuccess: runCheck })
  const actions: Action[] = [
    {
      label: "Edit connection",
      icon: Pencil,
      shortcut: "E",
      onSelect: () => setDialog("connection"),
    },
    {
      label: "Replace key",
      icon: KeyRound,
      shortcut: "K",
      onSelect: () => setDialog("key"),
    },
    enabled
      ? {
          label: "Turn off",
          icon: PowerOff,
          shortcut: "T",
          onSelect: () =>
            confirm({
              icon: PowerOff,
              title: "Turn ZAP off?",
              description:
                "Vunlera stops calling it, and nobody can count on it for a test. Its address and key are kept.",
              confirmLabel: "Turn off",
              onConfirm: () => setEnabled.mutate(false),
            }),
        }
      : { label: "Turn on", icon: Power, shortcut: "T", onSelect: enable },
  ]

  return (
    <>
      {configured ? (
        <>
          <ConnectionCard
            settings={settings.data}
            status={status.data}
            checking={check.isPending}
            menu={
              <ActionsMenu label="Actions for ZAP" actions={actions}>
                <Button variant="outline" size="sm">
                  <MoreHorizontal data-icon="inline-start" /> Manage
                </Button>
              </ActionsMenu>
            }
          >
            {enabled ? (
              <>
                <Button
                  size="sm"
                  variant={refused || connected ? "outline" : "default"}
                  disabled={check.isPending}
                  aria-busy={check.isPending}
                  onClick={runCheck}
                >
                  <PlugZap className="size-4" /> Check connection
                </Button>
                {refused ? (
                  <Button size="sm" onClick={() => setDialog("key")}>
                    <KeyRound className="size-4" /> Replace key
                  </Button>
                ) : null}
              </>
            ) : (
              <Button
                size="sm"
                disabled={setEnabled.isPending || check.isPending}
                onClick={enable}
              >
                <Power className="size-4" /> Turn on
              </Button>
            )}
          </ConnectionCard>
          <CallbacksCard />
        </>
      ) : (
        <EmptyState
          icon={Radar}
          title="Connect your ZAP"
          description="Vunlera explores and tests applications with OWASP ZAP. You need the address where it listens, and its API key."
        >
          <Button size="sm" onClick={() => setDialog("connection")}>
            <PlugZap className="size-4" /> Connect ZAP
          </Button>
        </EmptyState>
      )}

      {dialog === "connection" ? (
        <ConnectionDialog
          settings={settings.data}
          onSaved={() => {
            // A disabled ZAP is not called.
            if (enabled || !configured) runCheck()
          }}
          onClose={close}
        />
      ) : null}
      {dialog === "key" ? (
        <ReplaceKeyDialog
          onSaved={() => {
            if (enabled) runCheck()
          }}
          onClose={close}
        />
      ) : null}
      {confirmation}
    </>
  )
}
