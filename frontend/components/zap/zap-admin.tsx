"use client"

import * as React from "react"
import {
  Blocks,
  KeyRound,
  MoreHorizontal,
  Pencil,
  PlugZap,
  Power,
  PowerOff,
  Puzzle,
  Radar,
  RefreshCw,
} from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { EmptyState } from "@/components/shared/empty-state"
import { AddOnsTable } from "@/components/zap/add-ons-table"
import { CapabilityList } from "@/components/zap/capability-list"
import { ConnectionCard } from "@/components/zap/connection-card"
import { ConnectionDialog, ReplaceKeyDialog } from "@/components/zap/zap-dialogs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  useCheckZap,
  useRefreshZapAddOns,
  useSetZapEnabled,
  useZapAddOns,
  useZapCapabilities,
  useZapSettings,
  useZapStatus,
} from "@/lib/api/zap"
import { cn, formatRelativeTime } from "@/lib/utils"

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
          <Contents enabled={enabled} />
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

/** What ZAP is made of: read during a check, and kept since. */
function Contents({ enabled }: { enabled: boolean }) {
  const capabilities = useZapCapabilities()
  const addOns = useZapAddOns()
  const refresh = useRefreshZapAddOns()

  const error = capabilities.error ?? addOns.error
  if (!capabilities.data || !addOns.data) {
    return error ? (
      <AiLoadError
        error={error}
        onRetry={() => {
          void capabilities.refetch()
          void addOns.refetch()
        }}
      />
    ) : (
      <Skeleton className="h-64 rounded-3xl" aria-busy="true" />
    )
  }

  const { retrievedAt, stale } = addOns.data
  if (!retrievedAt) return null
  const list = capabilities.data.capabilities
  const usable = list.filter(({ available }) => available).length

  return (
    <Tabs defaultValue="capabilities" className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList>
          <TabsTrigger value="capabilities" className="px-3">
            <Blocks className="size-3.5" /> Capabilities
            <Count>
              {usable}/{list.length}
            </Count>
          </TabsTrigger>
          <TabsTrigger value="add-ons" className="px-3">
            <Puzzle className="size-3.5" /> Add-ons
            <Count>{addOns.data.addOns.length}</Count>
          </TabsTrigger>
        </TabsList>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {stale ? "Last known, read " : "Read "}
            {formatRelativeTime(retrievedAt)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={!enabled || refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            <RefreshCw
              className={cn("size-3.5", refresh.isPending && "animate-spin")}
            />
            Read again
          </Button>
        </div>
      </div>
      <TabsContent value="capabilities">
        <CapabilityList capabilities={list} />
      </TabsContent>
      <TabsContent value="add-ons">
        <AddOnsTable addOns={addOns.data.addOns} />
      </TabsContent>
    </Tabs>
  )
}

const Count = ({ children }: { children: React.ReactNode }) => (
  <Badge variant="secondary" className="h-4.5 px-1.5 tabular-nums">
    {children}
  </Badge>
)
