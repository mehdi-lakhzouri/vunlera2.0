"use client"

import Link from "next/link"
import {
  AlertTriangle,
  Database,
  MemoryStick,
  Radar,
  RefreshCw,
  Server,
  Sparkles,
  type LucideIcon,
} from "lucide-react"

import { LoadError } from "@/components/shared/load-error"
import { PageHeader } from "@/components/shared/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ZapStatusBadge } from "@/components/zap/zap-meta"
import { useSystemHealth, type Dependency } from "@/lib/api/administration"
import { useAiStatus } from "@/lib/api/ai"
import { useSession } from "@/lib/auth/session"
import { cn, formatRelativeTime } from "@/lib/utils"

const DEPENDENCIES: {
  id: Dependency
  name: string
  icon: LucideIcon
  role: string
}[] = [
  {
    id: "database",
    name: "PostgreSQL",
    icon: Database,
    role: "Accounts, projects and the audit log",
  },
  {
    id: "redis",
    name: "Redis",
    icon: MemoryStick,
    role: "Sessions and request limits",
  },
]

export default function SystemHealthPage() {
  const { data, error, isFetching, dataUpdatedAt, refetch } = useSystemHealth()
  // Asked through the AI settings permission, which only its holders have.
  const ai = useAiStatus(useSession().can("ai-settings:manage"))
  const isUp = (id: Dependency) => data?.dependencies[id]?.status === "up"
  const down = data ? DEPENDENCIES.filter(({ id }) => !isUp(id)) : []
  const aiDown = ai.data?.up === false

  return (
    <div className="dashboard-enter space-y-6">
      <PageHeader
        title="System health"
        description="The API and what it depends on, checked when you open this page."
      >
        <Button
          variant="outline"
          size="sm"
          disabled={isFetching}
          onClick={() => {
            void refetch()
            void ai.refetch()
          }}
        >
          <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
          Check again
        </Button>
      </PageHeader>

      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className="grid gap-4 md:grid-cols-3" aria-busy="true">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-28 rounded-3xl" />
          ))}
        </div>
      ) : (
        <>
          {down.length > 0 || aiDown ? (
            <Alert variant="destructive" className="border-destructive/40">
              <AlertTriangle />
              <AlertTitle>Service issue</AlertTitle>
              <AlertDescription>
                The API cannot reach{" "}
                {[...down.map(({ name }) => name), ...(aiDown ? ["the AI engine"] : [])].join(
                  " and ",
                )}
                .
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="grid gap-4 md:grid-cols-3">
            <ServiceCard
              icon={Server}
              name="API"
              description={`Answered in ${data.responseMs} ms`}
              up
            />
            {DEPENDENCIES.map(({ id, name, icon, role }) => (
              <ServiceCard
                key={id}
                icon={icon}
                name={name}
                description={role}
                up={isUp(id)}
              />
            ))}
            {ai.data ? (
              <ServiceCard
                icon={Sparkles}
                name="AI engine"
                description="Python service: LLM calls and AI settings"
                up={!aiDown}
              />
            ) : null}
            {ai.data?.zap ? (
              <ServiceCard
                icon={Radar}
                name={
                  <Link href="/zap" className="hover:underline">
                    OWASP ZAP
                  </Link>
                }
                description={
                  ai.data.zap.lastCheckedAt
                    ? `Checked ${formatRelativeTime(ai.data.zap.lastCheckedAt)}`
                    : "The scanner that tests the targets"
                }
                badge={<ZapStatusBadge status={ai.data.zap.status} />}
                up
              />
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground" role="status">
            Last checked at{" "}
            {new Date(dataUpdatedAt).toLocaleTimeString("en-GB")}
          </p>
        </>
      )}
    </div>
  )
}

function ServiceCard({
  icon: Icon,
  name,
  description,
  up,
  badge,
}: {
  icon: LucideIcon
  name: React.ReactNode
  description: string
  up: boolean
  /** For a service with more than two states. */
  badge?: React.ReactNode
}) {
  return (
    <Card className={cn(!up && "ring-destructive/40")}>
      <CardContent className="flex items-start gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{name}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {badge ?? (
          <Badge variant={up ? "secondary" : "destructive"}>
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                up ? "bg-green-500" : "bg-destructive",
              )}
            />
            {up ? "Up" : "Down"}
          </Badge>
        )}
      </CardContent>
    </Card>
  )
}
