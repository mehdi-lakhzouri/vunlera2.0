"use client"

import * as React from "react"
import {
  Ban,
  CircleCheck,
  Globe,
  KeyRound,
  Pencil,
  PlugZap,
  Plus,
  Power,
  Server,
} from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import {
  PROVIDERS,
  ProviderMark,
  ProviderStatusBadge,
} from "@/components/ai/ai-meta"
import { ModelDialog } from "@/components/ai/model-dialog"
import { EditOllamaDialog } from "@/components/ai/ollama-edit-dialog"
import {
  AddProviderDialog,
  EditProviderDialog,
  ProviderAddedDialog,
  TestProviderDialog,
} from "@/components/ai/provider-dialogs"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { EmptyState } from "@/components/shared/empty-state"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useAiModels,
  useAiProviders,
  useSetAiProviderEnabled,
} from "@/lib/api/ai"
import type { AiProvider } from "@/lib/api/models"
import { formatRelativeTime, humanize } from "@/lib/utils"

type Dialog =
  | { kind: "add" }
  | { kind: "added"; provider: AiProvider }
  | { kind: "model"; provider: AiProvider }
  | { kind: "edit"; provider: AiProvider }
  | { kind: "key"; provider: AiProvider }
  | { kind: "test"; provider: AiProvider }

export function ProvidersPanel() {
  const providers = useAiProviders()
  const models = useAiModels()
  const setEnabled = useSetAiProviderEnabled()
  const [dialog, setDialog] = React.useState<Dialog>()
  const [confirmation, confirm] = useConfirm()
  const close = () => setDialog(undefined)

  if (providers.error && !providers.data) {
    return (
      <AiLoadError
        error={providers.error}
        onRetry={() => void providers.refetch()}
      />
    )
  }
  if (!providers.data) {
    return (
      <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
        <Skeleton className="h-52 rounded-3xl" />
        <Skeleton className="h-52 rounded-3xl" />
      </div>
    )
  }

  const toggle = (provider: AiProvider) => {
    const enabled = !provider.enabled
    const send = () => setEnabled.mutate({ id: provider.id, enabled })
    if (enabled) return send()
    confirm({
      icon: Ban,
      title: `Disable ${provider.name}?`,
      description:
        "Its models stop answering at once. Profiles that use them switch to their fallback, or fail. You can enable it again at any time.",
      confirmLabel: "Disable",
      onConfirm: send,
    })
  }

  const actionsFor = (provider: AiProvider): Action[] => [
    {
      label: "Test connection",
      icon: PlugZap,
      shortcut: "T",
      onSelect: () => setDialog({ kind: "test", provider }),
    },
    {
      label: "Edit",
      icon: Pencil,
      shortcut: "E",
      onSelect: () => setDialog({ kind: "edit", provider }),
    },
    ...(provider.providerType === "OLLAMA"
      ? []
      : [{
          label: "Replace key",
          icon: KeyRound,
          shortcut: "K",
          onSelect: () => setDialog({ kind: "key", provider }),
        }]),
    {
      label: provider.enabled ? "Disable" : "Enable",
      icon: Power,
      shortcut: "D",
      onSelect: () => toggle(provider),
    },
  ]

  const list = providers.data
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {list.length === 0
            ? "No provider yet."
            : `${list.length} provider${list.length > 1 ? "s" : ""}. Cloud keys are encrypted by the AI engine and never returned.`}
        </p>
        {list.length > 0 ? (
          <Button size="sm" onClick={() => setDialog({ kind: "add" })}>
            <Plus className="size-4" /> Add provider
          </Button>
        ) : null}
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={Server}
          title="Connect your first LLM provider"
          description="Connect a cloud provider with an API key or use a local model with Ollama."
        >
          <Button size="sm" onClick={() => setDialog({ kind: "add" })}>
            <Plus className="size-4" /> Add provider
          </Button>
        </EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((provider) => {
            const own = models.data?.filter(
              ({ providerId }) => providerId === provider.id,
            )
            return (
              <Card key={provider.id} className={provider.enabled ? "" : "opacity-75"}>
                <CardHeader>
                  <div className="flex items-start gap-3">
                    <ProviderMark type={provider.providerType} />
                    <div className="min-w-0 space-y-1">
                      <CardTitle className="truncate text-base">
                        {provider.name}
                      </CardTitle>
                      <CardDescription className="flex flex-wrap items-center gap-2">
                        {PROVIDERS[provider.providerType].label}
                        <ProviderStatusBadge provider={provider} />
                      </CardDescription>
                    </div>
                  </div>
                  <CardAction>
                    <ActionsMenu
                      label={`Actions for ${provider.name}`}
                      actions={actionsFor(provider)}
                    />
                  </CardAction>
                </CardHeader>
                <CardContent className="flex-1">
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                    <dt className="text-muted-foreground">Address</dt>
                    <dd className="flex min-w-0 items-center justify-end gap-1.5 text-right">
                      <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">
                        {provider.baseUrl ?? "Vendor's own"}
                      </span>
                    </dd>
                    <dt className="text-muted-foreground">Models</dt>
                    <dd className="text-right">
                      {own === undefined
                        ? "…"
                        : own.length === 0
                          ? "None yet"
                          : `${own.filter(({ enabled }) => enabled).length} enabled of ${own.length}`}
                    </dd>
                    <dt className="text-muted-foreground">Last test</dt>
                    <dd className="text-right">
                      {provider.lastTestedAt
                        ? formatRelativeTime(provider.lastTestedAt)
                        : "Never"}
                    </dd>
                  </dl>
                  {provider.status === "FAILED" && provider.lastError ? (
                    <p className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
                      Last test failed: {humanize(provider.lastError)}
                    </p>
                  ) : null}
                </CardContent>
                <CardFooter className="gap-2 border-t pt-4">
                  <Button
                    size="sm"
                    variant={provider.status === "CONNECTED" ? "outline" : "default"}
                    onClick={() => setDialog({ kind: "test", provider })}
                  >
                    {provider.status === "CONNECTED" ? (
                      <CircleCheck className="size-4" />
                    ) : (
                      <PlugZap className="size-4" />
                    )}
                    Test connection
                  </Button>
                  {own?.length === 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setDialog({ kind: "model", provider })}
                    >
                      <Plus className="size-4" /> Add a model
                    </Button>
                  ) : null}
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      {dialog?.kind === "add" ? (
        <AddProviderDialog
          onClose={close}
          onAdded={(provider) => setDialog({ kind: "added", provider })}
        />
      ) : null}
      {dialog?.kind === "added" ? (
        <ProviderAddedDialog
          provider={dialog.provider}
          onClose={close}
          onAddModel={() => setDialog({ kind: "model", provider: dialog.provider })}
        />
      ) : null}
      {dialog?.kind === "model" ? (
        <ModelDialog
          providers={list}
          providerId={dialog.provider.id}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "edit" && dialog.provider.providerType === "OLLAMA" ? (
        <EditOllamaDialog provider={dialog.provider} onClose={close} />
      ) : dialog?.kind === "edit" || dialog?.kind === "key" ? (
        <EditProviderDialog
          provider={dialog.provider}
          replaceKey={dialog.kind === "key"}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "test" ? (
        <TestProviderDialog
          provider={dialog.provider}
          models={(models.data ?? []).filter(
            ({ providerId }) => providerId === dialog.provider.id,
          )}
          onClose={close}
        />
      ) : null}
      {confirmation}
    </>
  )
}
