import { FileText, ListChecks } from "lucide-react"

import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import { ListCard } from "@/components/shared/list-card"
import { describePolicy } from "@/components/zap/policies/policy-details"
import { RuleCoverage, SOURCES } from "@/components/zap/policies/policy-meta"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ZapPolicyItem } from "@/lib/api/models"

export function PolicyCard({
  policy,
  actions,
  onOpen,
}: {
  policy: ZapPolicyItem
  actions: Action[]
  onOpen: () => void
}) {
  const { name, status, source, sourceName } = policy
  return (
    <ListCard
      icon={ListChecks}
      muted={status === "UNAVAILABLE"}
      title={name}
      subtitle={sourceName ?? "Active scan policy"}
      menu={<ActionsMenu label={`Actions for ${name}`} actions={actions} />}
      badges={
        <>
          <ZapPolicyStatusBadge value={status} />
          <Badge variant="outline">{SOURCES[source].label}</Badge>
        </>
      }
      note={`ZAP ${policy.zapVersion}`}
      updatedAt={policy.updatedAt}
      footer={
        <Button
          size="sm"
          className="w-full"
          aria-label={`View details of ${name}`}
          onClick={onOpen}
        >
          <FileText className="size-4" /> View details
        </Button>
      }
    >
      <p className="line-clamp-2 text-sm text-muted-foreground">
        {describePolicy(policy)}
      </p>
      <RuleCoverage policy={policy} />
    </ListCard>
  )
}
