"use client"

import * as React from "react"
import { LifeBuoy, Settings2, Star } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import {
  PROFILE_NAMES,
  PROFILES,
  ProviderMark,
  THINKING,
} from "@/components/ai/ai-meta"
import { TypeBadge } from "@/components/ai/model-dialog"
import { ProfileDialog } from "@/components/ai/profile-dialog"
import { Badge } from "@/components/ui/badge"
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
import { useAiModels, useAiProfiles, useAiProviders } from "@/lib/api/ai"
import type {
  AiModel,
  AiProfile,
  AiProfileName,
  AiProvider,
} from "@/lib/api/models"
import { formatDateTime } from "@/lib/utils"

export function ProfilesPanel() {
  const profiles = useAiProfiles()
  const models = useAiModels()
  const providers = useAiProviders()
  const [editing, setEditing] = React.useState<AiProfileName>()

  const error = profiles.error ?? models.error ?? providers.error
  const ready = profiles.data && models.data && providers.data
  if (error && !ready) {
    return (
      <AiLoadError
        error={error}
        onRetry={() => {
          void profiles.refetch()
          void models.refetch()
          void providers.refetch()
        }}
      />
    )
  }
  if (!profiles.data || !models.data || !providers.data) {
    return (
      <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
        {PROFILE_NAMES.map((name) => (
          <Skeleton key={name} className="h-56 rounded-3xl" />
        ))}
      </div>
    )
  }

  const modelById = new Map(models.data.map((model) => [model.id, model]))
  const providerById = new Map(providers.data.map((p) => [p.id, p]))

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Each task of the engine asks for a profile, never for a model: change the
        model here and every task follows.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {PROFILE_NAMES.map((name) => (
          <ProfileCard
            key={name}
            name={name}
            profile={profiles.data.find((profile) => profile.name === name)}
            modelById={modelById}
            providerById={providerById}
            onConfigure={() => setEditing(name)}
          />
        ))}
      </div>
      {editing ? (
        <ProfileDialog
          name={editing}
          profile={profiles.data.find(({ name }) => name === editing)}
          models={models.data}
          providers={providers.data}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </>
  )
}

function ProfileCard({
  name,
  profile,
  modelById,
  providerById,
  onConfigure,
}: {
  name: AiProfileName
  profile?: AiProfile
  modelById: Map<string, AiModel>
  providerById: Map<string, AiProvider>
  onConfigure: () => void
}) {
  const { label, modelType, description } = PROFILES[name]
  const primary = profile && modelById.get(profile.primaryModelId)
  const fallback = profile?.fallbackModelId
    ? modelById.get(profile.fallbackModelId)
    : undefined

  return (
    <Card className={profile && !profile.enabled ? "opacity-75" : ""}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {label}
          <TypeBadge type={modelType} />
          {!profile ? (
            <Badge variant="outline" className="text-muted-foreground">
              Not configured
            </Badge>
          ) : profile.enabled ? null : (
            <Badge variant="outline">Disabled</Badge>
          )}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          <Button
            size="sm"
            variant={profile ? "outline" : "default"}
            onClick={onConfigure}
          >
            <Settings2 className="size-4" />
            {profile ? "Edit" : "Configure"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1 space-y-2">
        {profile ? (
          <>
            <ModelLine
              icon={Star}
              role="Primary"
              model={primary}
              provider={primary && providerById.get(primary.providerId)}
            />
            {modelType === "CHAT" ? (
              <ModelLine
                icon={LifeBuoy}
                role="Fallback"
                model={fallback}
                provider={fallback && providerById.get(fallback.providerId)}
              />
            ) : null}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {modelType === "CHAT" ? (
                <>
                  <Badge variant="secondary" className="font-normal">
                    Temperature{" "}
                    {profile.temperature === null
                      ? "default"
                      : profile.temperature.toFixed(1)}
                  </Badge>
                  <Badge variant="secondary" className="font-normal">
                    {profile.maxOutputTokens?.toLocaleString("en-US")} tokens max
                  </Badge>
                  <Badge variant="secondary" className="font-normal">
                    Thinking {THINKING[profile.thinkingMode].label.toLowerCase()}
                  </Badge>
                </>
              ) : null}
              <Badge variant="secondary" className="font-normal">
                {profile.timeoutSeconds} s timeout
              </Badge>
              <Badge variant="secondary" className="font-normal">
                {profile.maxRetries} retr{profile.maxRetries === 1 ? "y" : "ies"}
              </Badge>
            </div>
          </>
        ) : (
          <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">
            Tasks that need it fail until it has a model.
          </p>
        )}
      </CardContent>
      {profile ? (
        <CardFooter className="border-t pt-4 text-xs text-muted-foreground">
          Version {profile.version} · changed {formatDateTime(profile.updatedAt)}
        </CardFooter>
      ) : null}
    </Card>
  )
}

function ModelLine({
  icon: Icon,
  role,
  model,
  provider,
}: {
  icon: React.ComponentType<{ className?: string }>
  role: string
  model?: AiModel
  provider?: AiProvider
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border px-3 py-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="w-16 shrink-0 text-xs text-muted-foreground">{role}</span>
      {model ? (
        <>
          {provider ? (
            <ProviderMark
              type={provider.providerType}
              className="size-6 rounded-lg text-[8px]"
            />
          ) : null}
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {model.displayName}
          </span>
          {model.enabled && provider?.enabled !== false ? null : (
            <Badge variant="destructive">Disabled</Badge>
          )}
        </>
      ) : (
        <span className="text-sm text-muted-foreground">None</span>
      )}
    </div>
  )
}
