"use client"

import * as React from "react"
import { toast } from "sonner"
import { Boxes, Pencil, Plus, Trash2 } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import {
  CapabilityBadges,
  PROFILES,
  ProviderMark,
  ProviderStatusBadge,
  formatPrice,
  formatTokens,
} from "@/components/ai/ai-meta"
import { ModelDialog, TypeBadge } from "@/components/ai/model-dialog"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { EmptyState } from "@/components/shared/empty-state"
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
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  useAiModels,
  useAiProfiles,
  useAiProviders,
  useDeleteAiModel,
  useSetAiModelEnabled,
} from "@/lib/api/ai"
import type { AiModel, AiProvider } from "@/lib/api/models"

type Dialog = { model?: AiModel; providerId?: string }

export function ModelsPanel() {
  const providers = useAiProviders()
  const models = useAiModels()
  const profiles = useAiProfiles()
  const setEnabled = useSetAiModelEnabled()
  const remove = useDeleteAiModel()
  const [dialog, setDialog] = React.useState<Dialog>()
  const [confirmation, confirm] = useConfirm()

  const error = providers.error ?? models.error
  if (error && !(providers.data && models.data)) {
    return (
      <AiLoadError
        error={error}
        onRetry={() => {
          void providers.refetch()
          void models.refetch()
        }}
      />
    )
  }
  if (!providers.data || !models.data) {
    return <Skeleton className="h-72 rounded-3xl" aria-busy="true" />
  }

  if (providers.data.length === 0) {
    return (
      <EmptyState
        icon={Boxes}
        title="Models belong to a provider"
        description="Connect a provider in the Providers tab, then register the models you want to use."
      />
    )
  }

  /** Which profiles a model serves: what disabling it would affect. */
  const usedBy = (model: AiModel) =>
    (profiles.data ?? [])
      .filter(
        ({ primaryModelId, fallbackModelId }) =>
          primaryModelId === model.id || fallbackModelId === model.id,
      )
      .map(({ name }) => PROFILES[name].label)

  const askToDelete = (model: AiModel) => {
    const profiles = usedBy(model)
    if (profiles.length > 0) {
      toast.error(
        `${model.displayName} is used by: ${profiles.join(", ")}. Choose another model in Profiles first.`,
      )
      return
    }
    confirm({
      icon: Trash2,
      title: `Delete ${model.displayName}?`,
      description:
        "It can no longer be chosen or tested. What it already cost stays in the budget, and you can add it again later.",
      confirmLabel: "Delete model",
      destructive: true,
      onConfirm: () => remove.mutate(model.id),
    })
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Limits and prices come from LiteLLM&apos;s catalogue unless you set
          them. Prices drive the budget.
        </p>
        <Button size="sm" onClick={() => setDialog({})}>
          <Plus className="size-4" /> Add model
        </Button>
      </div>

      {providers.data.map((provider) => (
        <ProviderModels
          key={provider.id}
          provider={provider}
          models={models.data.filter(({ providerId }) => providerId === provider.id)}
          usedBy={usedBy}
          onAdd={() => setDialog({ providerId: provider.id })}
          onEdit={(model) => setDialog({ model })}
          onToggle={(model) =>
            setEnabled.mutate({ id: model.id, enabled: !model.enabled })
          }
          onDelete={askToDelete}
        />
      ))}

      {dialog ? (
        <ModelDialog
          model={dialog.model}
          providerId={dialog.providerId}
          providers={providers.data}
          onClose={() => setDialog(undefined)}
        />
      ) : null}
      {confirmation}
    </>
  )
}

function ProviderModels({
  provider,
  models,
  usedBy,
  onAdd,
  onEdit,
  onToggle,
  onDelete,
}: {
  provider: AiProvider
  models: AiModel[]
  usedBy: (model: AiModel) => string[]
  onAdd: () => void
  onEdit: (model: AiModel) => void
  onToggle: (model: AiModel) => void
  onDelete: (model: AiModel) => void
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <ProviderMark type={provider.providerType} className="size-9" />
          <div className="min-w-0 space-y-1">
            <CardTitle className="truncate text-base">{provider.name}</CardTitle>
            <CardDescription className="flex items-center gap-2">
              {models.length} model{models.length === 1 ? "" : "s"}
              <ProviderStatusBadge provider={provider} />
            </CardDescription>
          </div>
        </div>
        <CardAction>
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus className="size-4" /> Add
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {models.length === 0 ? (
          <p className="rounded-2xl border border-dashed py-8 text-center text-sm text-muted-foreground">
            No model of this provider yet.
          </p>
        ) : (
          <ItemGroup className="gap-2">
            {models.map((model) => {
              const profiles = usedBy(model)
              return (
                <Item
                  key={model.id}
                  variant="outline"
                  className={model.enabled ? "" : "opacity-70"}
                >
                  <ItemContent className="min-w-0">
                    <ItemTitle className="flex-wrap">
                      {model.displayName}
                      <TypeBadge type={model.modelType} />
                    </ItemTitle>
                    {model.displayName === model.modelIdentifier ? null : (
                      <ItemDescription className="font-mono text-xs">
                        {model.modelIdentifier}
                      </ItemDescription>
                    )}
                  </ItemContent>
                  <ItemActions>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Edit ${model.displayName}`}
                      onClick={() => onEdit(model)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Delete ${model.displayName}`}
                      onClick={() => onDelete(model)}
                    >
                      <Trash2 />
                    </Button>
                    <Switch
                      checked={model.enabled}
                      onCheckedChange={() => onToggle(model)}
                      aria-label={`${model.displayName} enabled`}
                    />
                  </ItemActions>
                  <ItemFooter className="flex-wrap justify-start gap-x-5 gap-y-2 text-xs text-muted-foreground">
                    <Spec label="Context" value={formatTokens(model.contextWindow)} />
                    {model.maxOutputTokens ? (
                      <Spec label="Output" value={formatTokens(model.maxOutputTokens)} />
                    ) : null}
                    <Spec
                      label="Price / M"
                      value={
                        model.modelType === "EMBEDDING"
                          ? formatPrice(model.inputCostPerMillion)
                          : `${formatPrice(model.inputCostPerMillion)} in · ${formatPrice(model.outputCostPerMillion)} out`
                      }
                    />
                    {profiles.length > 0 ? (
                      <Spec label="Profiles" value={profiles.join(", ")} />
                    ) : null}
                    <CapabilityBadges model={model} />
                  </ItemFooter>
                </Item>
              )
            })}
          </ItemGroup>
        )}
      </CardContent>
    </Card>
  )
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <span>
      {label} <span className="font-medium text-foreground tabular-nums">{value}</span>
    </span>
  )
}
