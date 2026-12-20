"use client"

import Link from "next/link"
import {
  ArrowRight,
  Bell,
  FolderOpen,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react"

import { SeverityIcon } from "@/components/notifications/severity-icon"
import { placeIn } from "@/components/projects/project-cards"
import { ProjectStatusBadge } from "@/components/shared/badges"
import { EmptyState } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { useAccountSecurity } from "@/lib/api/account"
import { useInvitations } from "@/lib/api/invitations"
import { useNotifications, useUnreadCount } from "@/lib/api/notifications"
import { useProjects } from "@/lib/api/projects"
import { useUsers } from "@/lib/api/users"
import { useSession } from "@/lib/auth/session"
import { cn, formatRelativeTime } from "@/lib/utils"

export default function DashboardPage() {
  const { user, can } = useSession()
  const projects = useProjects({
    limit: 5,
    sortBy: "updatedAt",
    sortOrder: "desc",
  })
  const unread = useUnreadCount()
  const firstName = user?.name.split(" ")[0]

  return (
    <div className="dashboard-enter space-y-6">
      <PageHeader
        title={firstName ? `Welcome, ${firstName}` : "Overview"}
        description="Your projects, your alerts and the security of your account."
      />

      <div className="stagger-pop grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          href="/projects"
          icon={FolderOpen}
          label="Projects"
          value={projects.data?.meta.pagination?.total}
          failed={!!projects.error}
        />
        <Stat
          href="/notifications"
          icon={Bell}
          label="Unread notifications"
          value={unread.data}
          failed={!!unread.error}
        />
        {can("user:manage") ? <UserStat /> : null}
        {can("invitation:manage") ? <InvitationStat /> : null}
      </div>

      <AccountSecurity />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Recent projects" href="/projects" query={projects}>
          {projects.data?.data.length === 0 ? (
            <EmptyState
              icon={FolderOpen}
              title="No projects yet"
              description={
                can("project:manage")
                  ? "Create the first one from the Projects page."
                  : "An administrator adds you to the projects you work on."
              }
            />
          ) : (
            <ItemGroup>
              {projects.data?.data.map((project) => (
                <Item key={project.id} size="sm" role="listitem">
                  <ItemContent className="min-w-0">
                    <ItemTitle className="max-w-full">
                      <Link
                        href={`/projects/${project.id}`}
                        className="truncate hover:underline"
                      >
                        {project.name}
                      </Link>
                    </ItemTitle>
                    <ItemDescription>
                      {placeIn(project) ?? "Not a member"} · updated{" "}
                      {formatRelativeTime(project.updatedAt)}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <ProjectStatusBadge value={project.status} />
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )}
        </Panel>
        <RecentNotifications />
      </div>
    </div>
  )
}

function Stat({
  href,
  icon: Icon,
  label,
  value,
  failed,
}: {
  href: string
  icon: LucideIcon
  label: string
  value: number | undefined
  failed: boolean
}) {
  return (
    <Link
      href={href}
      className="rounded-3xl outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
    >
      <Card className="h-full transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5">
        <CardContent className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            {value === undefined && !failed ? (
              <Skeleton className="mt-2 h-7 w-12" />
            ) : (
              <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {value ?? "—"}
              </p>
            )}
          </div>
          <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Icon className="size-4.5" />
          </span>
        </CardContent>
      </Card>
    </Link>
  )
}

/* The API has no statistics: a page of one row carries the total. */

function UserStat() {
  const { data, error } = useUsers({ status: "ACTIVE", limit: 1 })
  return (
    <Stat
      href="/admin/users"
      icon={Users}
      label="Active users"
      value={data?.meta.pagination?.total}
      failed={!!error}
    />
  )
}

function InvitationStat() {
  const { data, error } = useInvitations({ status: "PENDING", limit: 1 })
  return (
    <Stat
      href="/admin/invitations"
      icon={UserPlus}
      label="Pending invitations"
      value={data?.meta.pagination?.total}
      failed={!!error}
    />
  )
}

function AccountSecurity() {
  const { data } = useAccountSecurity()
  if (!data) return null
  const { totpEnabled, passkeys, recoveryCodesLeft } = data
  const isProtected = totpEnabled || passkeys.length > 0
  const factors = [
    totpEnabled && "an authenticator app",
    passkeys.length > 0 &&
      `${passkeys.length} passkey${passkeys.length > 1 ? "s" : ""}`,
  ].filter(Boolean)
  const Icon = isProtected ? ShieldCheck : ShieldAlert

  return (
    <Card className={cn("enter-up", !isProtected && "ring-orange-500/40")}>
      <CardContent className="flex flex-wrap items-center gap-4">
        <Icon
          aria-hidden
          className={cn(
            "size-8 shrink-0",
            isProtected ? "text-green-600" : "text-orange-500",
          )}
        />
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-sm font-semibold">
            {isProtected
              ? `Your account is protected by ${factors.join(" and ")}`
              : "Your password is your only protection"}
          </p>
          <p className="text-sm text-muted-foreground">
            {!isProtected
              ? "Add a second factor: a stolen password is then not enough to sign in."
              : recoveryCodesLeft === 0
                ? "You have no recovery code left. Generate new ones."
                : "Review your factors and your signed-in devices at any time."}
          </p>
        </div>
        <Button variant={isProtected ? "outline" : "default"} size="sm" asChild>
          <Link href="/settings?tab=security">
            {isProtected ? "Review" : "Add a factor"}
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

function RecentNotifications() {
  const query = useNotifications({ limit: 5 })
  return (
    <Panel title="Recent notifications" href="/notifications" query={query}>
      {query.data?.data.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Nothing new"
          description="News about your projects and your account appears here."
        />
      ) : (
        <ItemGroup>
          {query.data?.data.map(
            ({ id, severity, title, message, createdAt }) => (
              <Item key={id} size="sm" role="listitem" className="items-start">
                <SeverityIcon
                  severity={severity}
                  className="size-8 rounded-xl"
                />
                <ItemContent className="min-w-0">
                  <ItemTitle>{title}</ItemTitle>
                  <ItemDescription>
                    {message} · {formatRelativeTime(createdAt)}
                  </ItemDescription>
                </ItemContent>
              </Item>
            ),
          )}
        </ItemGroup>
      )}
    </Panel>
  )
}

function Panel({
  title,
  href,
  query,
  children,
}: {
  title: string
  href: string
  query: { data?: unknown; error: unknown; refetch: () => unknown }
  children: React.ReactNode
}) {
  return (
    <Card className="enter-up">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href={href} aria-label={`${title}: view all`}>
              View all <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {query.data ? (
          children
        ) : query.error ? (
          <LoadError error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <div className="space-y-2" aria-busy="true">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-12 rounded-xl" />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
