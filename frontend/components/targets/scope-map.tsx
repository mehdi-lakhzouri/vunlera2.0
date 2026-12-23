import { Ban, CircleCheck, Globe, type LucideIcon } from "lucide-react"

import { HATCHED } from "@/components/targets/scope-rules"
import { Badge } from "@/components/ui/badge"
import type { TargetScope } from "@/lib/api/models"
import { groupPaths } from "@/lib/target-scope"
import { cn } from "@/lib/utils"

/**
 * What tests may reach: the addresses, then the paths, with the exclusions cut
 * out of the zone they belong to.
 */
export function ScopeMap({
  scope,
  baseOrigin,
}: {
  scope: TargetScope
  /** The target's own, among the allowed ones. */
  baseOrigin: string
}) {
  const { zones, apart } = groupPaths(scope)

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <Heading count={scope.allowedOrigins.length}>Addresses</Heading>
        <ul className="flex flex-wrap gap-2">
          {[...scope.allowedOrigins]
            .sort((a, b) => Number(b === baseOrigin) - Number(a === baseOrigin))
            .map((origin) => (
              <li key={origin} className="max-w-full">
                <Badge variant="outline" className="h-8 max-w-full gap-1.5 px-3">
                  <Globe className="text-muted-foreground" />
                  <span className="truncate font-mono">{origin}</span>
                </Badge>
              </li>
            ))}
        </ul>
      </section>

      <section className="space-y-2">
        <Heading
          count={scope.includePaths.length + scope.excludePaths.length}
          hint={
            scope.allowedOrigins.length > 1 ? "The same on every address." : null
          }
        >
          Paths
        </Heading>
        <ul className="space-y-3">
          {zones.map(({ path, excluded }) => (
            <li
              key={path}
              className="overflow-hidden rounded-2xl border border-l-4 border-l-green-600 dark:border-l-green-500"
            >
              <PathRow
                icon={CircleCheck}
                iconClassName="text-green-600 dark:text-green-500"
                path={path}
                note={path === "/" ? "Everything" : "and everything below"}
              />
              {excluded.length > 0 ? (
                <ul>
                  {excluded.map((exclusion) => (
                    <ExcludedRow key={exclusion} path={exclusion} />
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
          {apart.length > 0 ? (
            <li className="overflow-hidden rounded-2xl border">
              <ul className="[&>li:first-child]:border-t-0">
                {apart.map((path) => (
                  <ExcludedRow key={path} path={path} />
                ))}
              </ul>
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  )
}

function Heading({
  count,
  hint,
  children,
}: {
  count: number
  hint?: string | null
  children: React.ReactNode
}) {
  return (
    <div className="flex items-baseline gap-2">
      <h3 className="text-sm font-medium">{children}</h3>
      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      {hint ? (
        <span className="ml-auto text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </div>
  )
}

function PathRow({
  icon: Icon,
  iconClassName,
  path,
  note,
}: {
  icon: LucideIcon
  iconClassName: string
  path: string
  note: string
}) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2.5">
      <Icon className={cn("size-4 shrink-0", iconClassName)} aria-hidden="true" />
      <code className="min-w-0 font-mono text-sm font-medium break-all">{path}</code>
      <span className="ml-auto shrink-0 text-xs text-muted-foreground">{note}</span>
    </div>
  )
}

function ExcludedRow({ path }: { path: string }) {
  return (
    <li className={cn("border-t border-dashed pl-6", HATCHED)}>
      <PathRow
        icon={Ban}
        iconClassName="text-destructive"
        path={path}
        note="Never tested"
      />
    </li>
  )
}
