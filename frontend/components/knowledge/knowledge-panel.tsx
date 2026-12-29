"use client"

import { AlertTriangle, LibraryBig, RefreshCw } from "lucide-react"
import { toast } from "sonner"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { DetailField } from "@/components/shared/detail-sheet"
import { InfoTip } from "@/components/shared/info-tip"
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
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { ExternalLink } from "@/components/zap/rules/rule-details"
import { useAiProfiles } from "@/lib/api/ai"
import { useKnowledge, useUpdateKnowledge } from "@/lib/api/knowledge"
import type { Knowledge, KnowledgeSource } from "@/lib/api/models"
import { AI_PAGE, openTab } from "@/lib/navigation"
import { formatDateTime } from "@/lib/utils"

const number = (value: number) => value.toLocaleString("en-US")

export function KnowledgePanel() {
  const { data, error, refetch } = useKnowledge()
  if (error && !data) {
    return <AiLoadError error={error} onRetry={() => void refetch()} />
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-40 rounded-3xl" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <State knowledge={data} />
      <div className="grid gap-4 md:grid-cols-2">
        {data.sources.map((source) => (
          <Source key={source.source} source={source} />
        ))}
      </div>
    </div>
  )
}

function State({ knowledge }: { knowledge: Knowledge }) {
  const { builtAt, rebuildNeeded, waiting, running, done, total, error } = knowledge
  const update = useUpdateKnowledge()
  const profiles = useAiProfiles()
  const busy = running || update.isPending
  const noModel = profiles.data?.every(
    ({ name, enabled }) => name !== "EMBEDDING" || !enabled,
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <LibraryBig aria-hidden className="size-4 text-muted-foreground" />
          Knowledge base
          {rebuildNeeded ? <Badge variant="destructive">Rebuild needed</Badge> : null}
          <InfoTip label="What the knowledge base is for">
            The page of a finding quotes it under Guidance, and the agents can search it. It holds
            public documents only, and nothing of your projects.
          </InfoTip>
        </CardTitle>
        <CardDescription>
          {builtAt
            ? `Public documents of OWASP and MITRE, read on ${formatDateTime(builtAt)}.`
            : "Public documents of OWASP and MITRE. Nothing was read yet."}
        </CardDescription>
        <CardAction>
          <Button
            size="sm"
            disabled={busy || noModel}
            onClick={() =>
              update.mutate(undefined, {
                onSuccess: () =>
                  toast.success("Update started.", {
                    description: "You can leave this page: it runs in the background.",
                  }),
              })
            }
          >
            {busy ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCw data-icon="inline-start" />
            )}
            {busy ? "Updating…" : "Update knowledge"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 empty:hidden">
        {noModel ? (
          <Alert>
            <AlertTriangle />
            <AlertTitle>No embedding model is chosen</AlertTitle>
            <AlertDescription>
              Add one in Models, such as bge-m3 of Ollama, then choose it in the Embedding profile.
              <Button
                variant="link"
                size="sm"
                className="h-auto px-1 py-0"
                onClick={() => openTab(AI_PAGE, "profiles")}
              >
                Open the profiles
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {rebuildNeeded && !running && !waiting ? (
          <Alert>
            <AlertTriangle />
            <AlertTitle>The embedding model has changed</AlertTitle>
            <AlertDescription>
              Two models cannot be compared, so the questions of the agents are searched by their
              words only. Update the knowledge to search by meaning again.
            </AlertDescription>
          </Alert>
        ) : null}
        {error && !running && !waiting ? (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertTitle>The last update failed</AlertTitle>
            <AlertDescription>
              {error} {builtAt ? "The previous version is still in use." : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {waiting ? (
          <p role="status" className="text-sm text-muted-foreground">
            Waiting for a worker. A scan that runs may keep it busy.
          </p>
        ) : null}
        {running ? (
          <div role="status" className="flex flex-col gap-2 text-sm">
            <Progress
              value={total ? (100 * done) / total : 0}
              aria-label="Progress of the update"
            />
            <span className="text-muted-foreground">
              {total
                ? `${number(done)} of ${number(total)} passages read by the model`
                : "Downloading the documents…"}
              {builtAt ? ". The previous version is used until the end." : null}
            </span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

const Source = ({ source }: { source: KnowledgeSource }) => (
  <Card>
    <CardHeader>
      <CardTitle className="text-base">{source.name}</CardTitle>
      <CardDescription>{source.notice}</CardDescription>
    </CardHeader>
    <CardContent className="mt-auto flex flex-col gap-3">
      <dl className="grid gap-3 sm:grid-cols-2">
        <DetailField label="Version" mono>
          {/* A commit is long, and its start is enough. */}
          {source.version?.slice(0, 12)}
        </DetailField>
        <DetailField label="Passages">
          {source.version ? number(source.passages) : null}
          {source.added || source.removed ? (
            <span className="block text-xs font-normal text-muted-foreground">
              {number(source.added)} added, {number(source.removed)} removed
            </span>
          ) : null}
        </DetailField>
      </dl>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <ExternalLink href={source.homeUrl}>Official site</ExternalLink>
        <ExternalLink href={source.licenseUrl}>{source.license}</ExternalLink>
      </div>
    </CardContent>
  </Card>
)
