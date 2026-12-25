import { Badge } from "@/components/ui/badge"
import { useAllZapRules, type ZapRuleFilters } from "@/lib/api/zap-rules"

/** The rules with levels of their own, by the name that the catalog gives them. */
export function OwnRules({
  type,
  rules,
}: {
  type: ZapRuleFilters["type"]
  rules: readonly { pluginId: number; levels: string }[]
}) {
  const { data } = useAllZapRules({ type })
  const names = new Map(data?.map(({ pluginId, name }) => [pluginId, name]))
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Rules with levels of their own">
      {rules.map(({ pluginId, levels }) => (
        <li key={pluginId} className="min-w-0">
          <Badge variant="outline" className="max-w-full" title={`Rule ${pluginId}`}>
            <span className="truncate">
              {names.get(pluginId) ?? `Rule ${pluginId}`}
            </span>
            <span className="font-normal text-muted-foreground">{levels}</span>
          </Badge>
        </li>
      ))}
    </ul>
  )
}
